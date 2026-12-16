import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { LANGUAGE_MODEL } from '../../src/agent/application/ports/language-model.port.js';
import {
  ScriptedLanguageModel,
  type ScriptInput,
  type ScriptResponse,
} from '../../src/agent/infrastructure/model/scripted-language-model.js';
import { CHANNEL } from '../../src/conversations/application/ports/channel.port.js';
import { RecordingChannel } from '../../src/conversations/testing/recording-channel.js';
import { messagesOf, resetChats, simulatorInbound } from '../conversations/chat-api.js';
import { call, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { drainAll } from '../support/work.js';

const PHONE = '+59171234567';
const FIXED = 'Te atiende una persona del equipo en unos minutos';
const KEYS = ['ENVIOS', 'PAGOS', 'CAMBIOS', 'TALLAS', 'HORARIOS', 'DIRECCION'];

// Una app con el agente en el modo pedido; devuelve también el canal que anota lo enviado.
async function agentApp(
  env: Record<string, string>,
  extra: { token: symbol; useValue: unknown }[] = []
) {
  const channel = new RecordingChannel();
  const app = await startApp({
    env,
    overrides: [{ token: CHANNEL, useValue: channel }, ...extra],
  });
  const tokens = await seedTokens(app);
  return { app, channel, tokens };
}

async function say(app: INestApplication<App>, tokens: StaffTokens, body: string) {
  await resetChats(app);
  // Lo que recibió la clienta en un caso anterior no cuenta en este.
  (app.get(CHANNEL) as RecordingChannel).reset();
  const res = await simulatorInbound(app, tokens.gerente, { body, phone: PHONE }).expect(201);
  await drainAll(app);
  return res.body.conversationId as string;
}

function routeCases(get: () => Awaited<ReturnType<typeof agentApp>>): void {
  it('GET /agent/status: Gerente y Atención leen; Despacho recibe 403', async () => {
    const { app, tokens } = get();

    const res = await call(app, 'get', '/agent/status', tokens.atencion).expect(200);
    expect(res.body).toMatchObject({ model: 'scripted', mode: 'autonomous', cut: false });
    expect(Object.keys(res.body).sort()).toEqual(
      ['alert', 'cut', 'mode', 'model', 'monthBudgetUsd', 'monthSpentUsd'].sort()
    );
    await call(app, 'get', '/agent/status', tokens.gerente).expect(200);
    await call(app, 'get', '/agent/status', tokens.despacho).expect(403);
    await call(app, 'get', '/agent/status').expect(401);
  });

  it('GET /agent/texts: seis textos en orden, con la forma del panel', async () => {
    const { app, tokens } = get();

    const res = await call(app, 'get', '/agent/texts', tokens.gerente).expect(200);
    expect(Object.keys(res.body)).toEqual(['items']);
    expect(res.body.items.map((item: { key: string }) => item.key)).toEqual(KEYS);
    expect(res.body.items[0]).toEqual({
      ...{ key: 'ENVIOS', isDefault: true, updatedAt: null },
      body: expect.any(String),
    });
    await call(app, 'get', '/agent/texts', tokens.despacho).expect(403);
  });
}

function autonomousCases(get: () => Awaited<ReturnType<typeof agentApp>>): void {
  it('con el modelo guionado, un saludo se responde solo y sale por el canal', async () => {
    const { app, channel, tokens } = get();

    const id = await say(app, tokens, 'Hola');

    expect(
      (await channel.received(PHONE)).map((d) => d.body.includes('en qué te puedo ayudar'))
    ).toEqual([true]);
    const messages = await messagesOf(app, tokens.atencion, id);
    expect(messages.find((m) => m.author === 'AGENT')?.status).toBe('SENT');
  });

  it('un mensaje fuera de las reglas pasa a una persona sin responder', async () => {
    const { app, channel, tokens } = get();

    const id = await say(app, tokens, 'Quiero que me regalen unas botas');

    expect((await channel.received(PHONE)).map((d) => d.body)).toEqual([FIXED]);
    const list = await call(app, 'get', '/conversations', tokens.atencion).expect(200);
    const mine = list.body.items.find((item: { id: string }) => item.id === id);
    expect(mine).toMatchObject({ state: 'WAITING_PERSON' });
  });
}

describe('API del agente: modo autónomo con el modelo guionado', () => {
  let world: Awaited<ReturnType<typeof agentApp>>;
  beforeAll(async () => {
    world = await agentApp({ AGENT_MODEL: 'scripted', AGENT_MODE: 'autonomous' });
  });
  afterAll(async () => {
    await world.app.close();
  });

  routeCases(() => world);
  autonomousCases(() => world);
});

describe('API del agente: modo copiloto', () => {
  let world: Awaited<ReturnType<typeof agentApp>>;
  beforeAll(async () => {
    world = await agentApp({ AGENT_MODEL: 'scripted', AGENT_MODE: 'copilot' });
  });
  afterAll(async () => {
    await world.app.close();
  });

  it('la respuesta queda como borrador y no sale por el canal', async () => {
    const { app, channel, tokens } = world;

    const id = await say(app, tokens, 'Hola');

    expect(await channel.received(PHONE)).toEqual([]);
    const messages = await messagesOf(app, tokens.atencion, id);
    expect(messages.find((m) => m.author === 'AGENT')?.status).toBe('DRAFT');
  });
});

describe('API del agente: apagado por defecto', () => {
  let world: Awaited<ReturnType<typeof agentApp>>;
  beforeAll(async () => {
    world = await agentApp({ AGENT_MODEL: 'off' });
  });
  afterAll(async () => {
    await world.app.close();
  });

  it('con el modelo apagado todo mensaje pasa a una persona y el estado lo dice', async () => {
    const { app, channel, tokens } = world;

    await say(app, tokens, 'Hola');

    expect((await channel.received(PHONE)).map((d) => d.body)).toEqual([FIXED]);
    const res = await call(app, 'get', '/agent/status', tokens.gerente).expect(200);
    expect(res.body.model).toBe('off');
  });
});

// Un modelo guionado que anota las instrucciones de cada llamada.
function recordingModel(seen: string[]): ScriptedLanguageModel {
  const response = ({ request }: ScriptInput): ScriptResponse => {
    seen.push(request.system);
    return { text: 'Hola, con gusto te ayudo' };
  };
  return new ScriptedLanguageModel({ steps: [{ when: /.*/, response }] });
}

const TEXT = 'Pagamos solo por QR del banco';

function editCases(get: () => Awaited<ReturnType<typeof agentApp>>, seen: string[]): void {
  const put = (token: string, key: string, body: unknown) =>
    call(get().app, 'put', `/agent/texts/${key}`, token, { body } as object);

  // AT «Save the payment text»
  it('guardar el texto de pagos: 200 sin ser genérico y la llamada siguiente al modelo lo lleva', async () => {
    const { app, tokens } = get();

    const res = await put(tokens.gerente, 'PAGOS', TEXT).expect(200);
    await say(app, tokens, 'Hola');

    expect(res.body).toMatchObject({ key: 'PAGOS', body: TEXT, isDefault: false });
    expect(typeof res.body.updatedAt).toBe('string');
    expect(seen.at(-1)).toContain(TEXT);
  });

  // AT «Back to generic»
  it('volver al genérico: 200 con isDefault y el modelo ya no lleva el texto', async () => {
    const { app, tokens } = get();
    await put(tokens.gerente, 'PAGOS', TEXT).expect(200);

    const res = await call(app, 'delete', '/agent/texts/PAGOS', tokens.gerente).expect(200);
    await say(app, tokens, 'Hola');

    expect(res.body).toMatchObject({ key: 'PAGOS', isDefault: true, updatedAt: null });
    expect(seen.at(-1)).not.toContain(TEXT);
  });
}

function refuseCases(get: () => Awaited<ReturnType<typeof agentApp>>): void {
  // AT «Attention cannot edit»
  it('Atención y Despacho reciben 403 al guardar y al borrar', async () => {
    const { app, tokens } = get();

    for (const token of [tokens.atencion, tokens.despacho]) {
      await call(app, 'put', '/agent/texts/PAGOS', token, { body: TEXT }).expect(403);
      await call(app, 'delete', '/agent/texts/PAGOS', token).expect(403);
    }
    await call(app, 'put', '/agent/texts/PAGOS', undefined, { body: TEXT }).expect(401);
  });
}

function invalidCases(get: () => Awaited<ReturnType<typeof agentApp>>): void {
  // AT «Text too long»
  it.each(['', 'x'.repeat(4001)])(
    'un texto de %#: 422 con el campo body y no se guarda',
    async (body) => {
      const { app, tokens } = get();

      const res = await call(app, 'put', '/agent/texts/PAGOS', tokens.gerente, { body }).expect(
        422
      );

      expect(res.body.issues).toEqual([expect.objectContaining({ field: 'body' })]);
      const list = await call(app, 'get', '/agent/texts', tokens.gerente).expect(200);
      expect(list.body.items.find((t: { key: string }) => t.key === 'PAGOS').body).not.toBe(body);
    }
  );

  it('una clave desconocida da 404 al guardar y al borrar', async () => {
    const { app, tokens } = get();

    await call(app, 'put', '/agent/texts/OTRA', tokens.gerente, { body: TEXT }).expect(404);
    await call(app, 'delete', '/agent/texts/OTRA', tokens.gerente).expect(404);
  });
}

describe('API del agente: editar los textos del negocio', () => {
  const seen: string[] = [];
  let world: Awaited<ReturnType<typeof agentApp>>;
  beforeAll(async () => {
    world = await agentApp({ AGENT_MODEL: 'scripted', AGENT_MODE: 'autonomous' }, [
      { token: LANGUAGE_MODEL, useValue: recordingModel(seen) },
    ]);
  });
  afterAll(async () => {
    await world.app.get(DataSource).query('DELETE FROM agent_texts');
    await world.app.close();
  });

  editCases(() => world, seen);
  refuseCases(() => world);
  invalidCases(() => world);
});
