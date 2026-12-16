import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { ASSISTANT_NOTICE } from '../../src/agent/domain/agent-texts.js';
import { LANGUAGE_MODEL } from '../../src/agent/application/ports/language-model.port.js';
import type {
  LanguageModelPort,
  ModelRequest,
  ModelResponse,
} from '../../src/agent/application/ports/language-model.port.js';
import {
  ScriptedLanguageModel,
  type ScriptStep,
} from '../../src/agent/infrastructure/model/scripted-language-model.js';
import { CHANNEL } from '../../src/conversations/application/ports/channel.port.js';
import { CONVERSATION_MESSAGES } from '../../src/conversations/domain/conversation-messages.repository.port.js';
import { TypeOrmConversationMessages } from '../../src/conversations/infrastructure/persistence/typeorm-conversation-messages.js';
import { RecordingChannel } from '../../src/conversations/testing/recording-channel.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { jpeg, messagesOf, resetChats, simulatorInbound } from '../conversations/chat-api.js';
import { FlakyMessages } from '../conversations/flaky-messages.js';
import { seedAgentCatalog } from '../agent/fixtures/seed-agent-catalog.js';
import { call, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { drainAll } from '../support/work.js';

const PHONE = '+59171234567';
const FIXED = 'Te atiende una persona del equipo en unos minutos';
const clock = new FakeClock(new Date('2026-12-10T16:00:00Z'));
const channel = new RecordingChannel();
const flaky = new FlakyMessages();

// El modelo que ve la app es siempre este; cada caso le pone el guion que necesita.
class SwitchModel implements LanguageModelPort {
  inner = new ScriptedLanguageModel({ steps: [] });
  complete(request: ModelRequest, signal: AbortSignal): Promise<ModelResponse> {
    return this.inner.complete(request, signal);
  }
}
const model = new SwitchModel();

let app: INestApplication<App>;
let tokens: StaffTokens;
let drift = 0;

function script(steps: ScriptStep[], sleep?: (ms: number) => Promise<void>): void {
  model.inner = new ScriptedLanguageModel({ steps, ...(sleep ? { sleep } : {}) });
}

function advance(ms: number): void {
  clock.advance(ms);
  drift += ms;
}

beforeAll(async () => {
  app = await startApp({
    env: { AGENT_MODEL: 'scripted', AGENT_MODE: 'autonomous' },
    overrides: [
      { token: CLOCK, useValue: clock },
      { token: CHANNEL, useValue: channel },
      { token: LANGUAGE_MODEL, useValue: model },
      { token: CONVERSATION_MESSAGES, useValue: flaky.repository },
    ],
    beforeInit: (created) => flaky.use(new TypeOrmConversationMessages(created.get(DataSource))),
  });
  tokens = await seedTokens(app);
  await seedAgentCatalog(app, { truncate: false });
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetChats(app);
  channel.reset();
  script([]);
});

afterEach(() => {
  clock.advance(-drift);
  drift = 0;
});

async function write(
  body: string,
  extra: { phone?: string; externalId?: string; name?: string } = {}
) {
  const res = await simulatorInbound(app, tokens.gerente, { body, ...extra }).expect(201);
  return res.body as { conversationId: string; messageId: string; duplicate: boolean };
}

const staffWrites = (id: string, body = 'Soy Atención') =>
  call(app, 'post', `/conversations/${id}/staff-messages`, tokens.atencion, { body });

const received = async (phone = PHONE) => (await channel.received(phone)).map((d) => d.body);
const textOf = { text: 'Claro, te ayudo' };
const searchModels = { toolCalls: [{ name: 'search_models', arguments: '{"query":"bota"}' }] };

async function conversationOf(id: string) {
  const list = await call(app, 'get', '/conversations', tokens.atencion).expect(200);
  return list.body.items.find((item: { id: string }) => item.id === id);
}

const countRows = async (sql: string, id: string): Promise<number> => {
  const [row] = await app.get(DataSource).query(sql, [id]);
  return Number(row.count);
};

function personalDataCases(): void {
  // SA «She types her own number and name»
  it('ninguna llamada registrada lleva su número ni su nombre, y el texto va enmascarado', async () => {
    script([{ response: textOf, times: Infinity }]);
    const { conversationId } = await write('soy Ana, mi número es 712-34567', {
      name: 'Ana López',
    });

    await drainAll(app);

    const sql = `SELECT count(*) FROM agent_model_calls c JOIN agent_runs r ON r.id = c.run_id
      WHERE r.conversation_id = $1 AND c.request::text ~ '71234567|7123|\\mAna\\M|López'`;
    expect(await countRows(sql, conversationId)).toBe(0);
    const masked = `SELECT count(*) FROM agent_model_calls c JOIN agent_runs r ON r.id = c.run_id
      WHERE r.conversation_id = $1 AND c.request::text LIKE '%soy [nombre], mi número es [teléfono]%'`;
    expect(await countRows(masked, conversationId)).toBeGreaterThan(0);
  });
}

function loopCases(): void {
  // SA «Seeded loop»
  it('un modelo que pide search_models siempre: 6 ejecuciones y el chat pasa a una persona', async () => {
    script([
      { on: 'user', response: searchModels, times: Infinity },
      { on: 'tool', response: searchModels, times: Infinity },
    ]);
    const { conversationId } = await write('Quiero unas botas');

    await drainAll(app);

    const sql = 'SELECT count(*) FROM agent_tool_calls WHERE conversation_id = $1';
    expect(await countRows(sql, conversationId)).toBe(6);
    expect(await conversationOf(conversationId)).toMatchObject({
      state: 'WAITING_PERSON',
      handoffReason: 'STEP_LIMIT',
    });
    expect(await received()).toEqual([FIXED]);
  });
}

function repeatCases(): void {
  it('el mismo mensaje dos veces: una sola respuesta y una sola llamada al modelo', async () => {
    script([{ response: textOf, times: Infinity }]);
    await write('Hola', { externalId: 'agent-rep-1' });
    const second = await write('Hola', { externalId: 'agent-rep-1' });
    await drainAll(app);
    await drainAll(app);

    expect(second.duplicate).toBe(true);
    const bodies = await received();
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toBe(`${ASSISTANT_NOTICE}\n\nClaro, te ayudo`);
    expect(model.inner.callCount).toBe(1);
  });

  it('una falla entre enviar y marcar la respuesta no produce un segundo envío', async () => {
    script([{ response: textOf, times: Infinity }]);
    await write('Hola');
    flaky.failNext('markSent');

    await drainAll(app);
    advance(61_000);
    await drainAll(app);
    await drainAll(app);

    expect(channel.calls).toHaveLength(1);
  });
}

function staffWritesCases(): void {
  // CV «Person writes while the agent is answering»
  it('una persona escribe 1 s después: su mensaje sale, el del agente se descarta y devolver el caso reabre', async () => {
    const { conversationId } = await write('Hola');
    script([{ response: { ...textOf, waitMs: 2000 }, times: Infinity }], async (ms) => {
      advance(1000);
      await staffWrites(conversationId).expect(201);
      advance(ms - 1000);
    });

    await drainAll(app);

    expect(await received()).toEqual(['Soy Atención']);
    const messages = await messagesOf(app, tokens.atencion, conversationId);
    expect(messages.find((m) => m.author === 'AGENT')?.status).toBe('DISCARDED');
    await giveBackAndWrite(conversationId);
  });
}

async function giveBackAndWrite(conversationId: string): Promise<void> {
  await call(app, 'post', `/conversations/${conversationId}/return`, tokens.atencion).expect(200);
  script([{ response: { text: 'De nada' }, times: Infinity }]);

  await write('Gracias');
  await drainAll(app);

  const bodies = await received();
  expect(bodies[0]).toBe('Soy Atención');
  expect(bodies).toHaveLength(2);
  expect(bodies[1]).toMatch(/De nada$/);
}

function attachmentCases(): void {
  it('10 adjuntos en 10 chats: el modelo no recibe ninguna llamada y cada clienta recibe la respuesta fija', async () => {
    script([{ response: textOf, times: Infinity }]);
    const phones = Array.from({ length: 10 }, (_, n) => `+5917000${String(1000 + n)}`);
    for (const phone of phones) {
      const file = { bytes: jpeg(2048), filename: 'p.jpg', contentType: 'image/jpeg' };
      await simulatorInbound(app, tokens.gerente, { phone }, file).expect(201);
    }

    await drainAll(app);

    expect(model.inner.callCount).toBe(0);
    expect(channel.calls).toHaveLength(10);
    for (const phone of phones) expect(await received(phone)).toEqual([FIXED]);
  });
}

function otherNumberCases(): void {
  // ST «Order from another number»
  it('un pedido que se hizo con otro número: pasa a una persona y la clienta recibe solo la respuesta fija', async () => {
    script([
      {
        on: 'user',
        response: { toolCalls: [{ name: 'find_order', arguments: '{"code":"A-0001"}' }] },
      },
      { on: 'tool', response: textOf, times: Infinity },
    ]);
    const { conversationId } = await write('mi pedido es A-0001', { phone: '+59170000002' });

    await drainAll(app);

    expect(await conversationOf(conversationId)).toMatchObject({
      state: 'WAITING_PERSON',
      handoffReason: 'ORDER_NOT_FOUND',
    });
    expect(await received('+59170000002')).toEqual([FIXED]);
    expect(model.inner.callCount).toBe(1);
  });
}

describe('puerta con el agente: datos de la clienta', personalDataCases);
describe('puerta con el agente: bucle sembrado', loopCases);
describe('puerta con el agente: repetidos y caídas', repeatCases);
describe('puerta con el agente: una persona escribe', staffWritesCases);
describe('puerta con el agente: adjuntos', attachmentCases);
describe('puerta con el agente: pedido de otro número', otherNumberCases);
