import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { CHANNEL } from '../../src/conversations/application/ports/channel.port.js';
import { CONVERSATION_RESPONDER } from '../../src/conversations/application/ports/conversation-responder.port.js';
import { ProcessInboundUseCase } from '../../src/conversations/application/use-cases/process-inbound.use-case.js';
import { CONVERSATION_MESSAGES } from '../../src/conversations/domain/conversation-messages.repository.port.js';
import { TypeOrmConversationMessages } from '../../src/conversations/infrastructure/persistence/typeorm-conversation-messages.js';
import { RecordingChannel } from '../../src/conversations/testing/recording-channel.js';
import { ScriptedResponder } from '../../src/conversations/testing/scripted-responder.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { jpeg, messagesOf, resetChats, simulatorInbound } from '../conversations/chat-api.js';
import { FlakyMessages } from '../conversations/flaky-messages.js';
import { call, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { drainAll } from '../support/work.js';

const PHONE = '+59171234567';
const HANDOFF = 'Te atiende una persona del equipo en unos minutos';
const clock = new FakeClock(new Date('2026-12-10T16:00:00Z'));
const channel = new RecordingChannel();
const responder = new ScriptedResponder();
const flaky = new FlakyMessages();

let app: INestApplication<App>;
let tokens: StaffTokens;
let drift = 0;

// Avanza el reloj de la prueba y recuerda cuánto, para devolverlo al terminar el caso.
function advance(ms: number): void {
  clock.advance(ms);
  drift += ms;
}

beforeAll(async () => {
  app = await startApp({
    overrides: [
      { token: CLOCK, useValue: clock },
      { token: CHANNEL, useValue: channel },
      { token: CONVERSATION_RESPONDER, useValue: responder },
      { token: CONVERSATION_MESSAGES, useValue: flaky.repository },
    ],
    beforeInit: (created) => flaky.use(new TypeOrmConversationMessages(created.get(DataSource))),
  });
  tokens = await seedTokens(app);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetChats(app);
  channel.reset();
  responder.reset();
});

afterEach(() => {
  clock.advance(-drift);
  drift = 0;
});

async function write(body: string, extra: { phone?: string; externalId?: string } = {}) {
  const res = await simulatorInbound(app, tokens.gerente, { body, ...extra }).expect(201);
  return res.body as { conversationId: string; messageId: string; duplicate: boolean };
}

const staffWrites = (id: string, body = 'Soy Atención') =>
  call(app, 'post', `/conversations/${id}/staff-messages`, tokens.atencion, { body });

const received = async (phone = PHONE) => (await channel.received(phone)).map((d) => d.body);

describe('puerta del canal: entrada y salida', () => {
  // CC «Repeated inbound message»
  it('el mismo mensaje dos veces: una entrada, duplicate y una sola respuesta', async () => {
    responder.reset([{ kind: 'REPLY', body: 'Sí, tenemos' }]);
    const first = await write('Hola', { externalId: 'rep-1' });
    const second = await write('Hola', { externalId: 'rep-1' });

    await drainAll(app);

    expect(second).toMatchObject({ duplicate: true, messageId: first.messageId });
    expect(await received()).toEqual(['Sí, tenemos']);
    const messages = await messagesOf(app, tokens.atencion, first.conversationId);
    expect(messages.filter((m) => m.author === 'CUSTOMER')).toHaveLength(1);
  });
});

describe('puerta del canal: caída entre enviar y marcar', () => {
  // CC «Failure between sending and marking»
  it('si falla el guardado de «enviada» y vence el plazo, el canal recibió una sola llamada', async () => {
    responder.reset([{ kind: 'REPLY', body: 'Sí, tenemos' }]);
    const { conversationId } = await write('Hola');
    flaky.failNext('markSent');

    await drainAll(app);
    advance(61_000);
    await drainAll(app);
    await drainAll(app);

    expect(channel.calls).toHaveLength(1);
    const messages = await messagesOf(app, tokens.atencion, conversationId);
    expect(messages.find((m) => m.author === 'AGENT')?.status).toBe('UNKNOWN');
    const list = await call(app, 'get', '/conversations', tokens.atencion).expect(200);
    expect(list.body.items[0]).toMatchObject({
      state: 'WAITING_PERSON',
      handoffReason: 'SEND_UNKNOWN',
    });
  });
});

describe('puerta del canal: pausa y devolución', () => {
  // CV «Person writes while the agent is answering»
  it('la persona escribe 1 s después: su mensaje sale y la respuesta del agente se descarta', async () => {
    const { conversationId } = await write('Hola');
    responder.reset([{ kind: 'REPLY', body: 'Respuesta del agente' }], {
      waitMs: 2000,
      sleep: async (ms) => {
        advance(1000);
        await staffWrites(conversationId).expect(201);
        advance(ms - 1000);
      },
    });

    await drainAll(app);

    expect(await received()).toEqual(['Soy Atención']);
    const messages = await messagesOf(app, tokens.atencion, conversationId);
    expect(messages.find((m) => m.author === 'AGENT')?.status).toBe('DISCARDED');
  });
});

describe('puerta del canal: pausa a los 5 segundos', () => {
  // CV «Paused within 5 seconds»
  it('5 s después de que escribe una persona, el mensaje de la clienta no llega a quien responde', async () => {
    const { conversationId } = await write('Hola');
    await staffWrites(conversationId).expect(201);
    advance(5000);

    await write('¿Sigue ahí?');
    await drainAll(app);

    expect(responder.calls).toHaveLength(0);
    expect(await received()).toEqual(['Soy Atención']);
  });
});

describe('puerta del canal: devolución', () => {
  // CV «Return and the agent answers»
  it('devuelto el chat, el siguiente mensaje llega a quien responde y su respuesta sale', async () => {
    const { conversationId } = await write('Hola');
    await staffWrites(conversationId).expect(201);
    await drainAll(app);
    await call(app, 'post', `/conversations/${conversationId}/return`, tokens.atencion).expect(200);
    responder.reset([{ kind: 'REPLY', body: 'De nada' }]);

    await write('Gracias');
    await drainAll(app);

    expect(responder.calls).toHaveLength(1);
    expect(await received()).toEqual(['Soy Atención', 'De nada']);
  });
});

describe('puerta del canal: entrada de hace 25 horas', () => {
  // CC «Window closed» con respuesta del agente
  it('la respuesta no sale, el chat espera a una persona y no se manda ningún mensaje', async () => {
    responder.reset([{ kind: 'REPLY', body: 'Sí, tenemos' }]);
    const { conversationId } = await write('Hola');
    advance(25 * 3_600_000);

    await drainAll(app);

    const list = await call(app, 'get', '/conversations', tokens.atencion).expect(200);
    expect(list.body.items[0]).toMatchObject({
      state: 'WAITING_PERSON',
      handoffReason: 'SEND_FAILED',
    });
    const messages = await messagesOf(app, tokens.atencion, conversationId);
    expect(messages.find((m) => m.author === 'AGENT')?.status).toBe('FAILED');
    expect(channel.calls).toHaveLength(0);
  });
});

describe('puerta del canal: adjuntos y varios chats', () => {
  // CV «All attachments of the suite»
  it('10 adjuntos en 10 chats: los 10 esperan a una persona y nadie responde', async () => {
    for (let n = 0; n < 10; n++) {
      const file = { bytes: jpeg(2048), filename: 'p.jpg', contentType: 'image/jpeg' };
      await simulatorInbound(
        app,
        tokens.gerente,
        { phone: `+5917000${String(1000 + n)}` },
        file
      ).expect(201);
    }

    await drainAll(app);

    const list = await call(
      app,
      'get',
      '/conversations?state=WAITING_PERSON',
      tokens.atencion
    ).expect(200);
    expect(list.body.total).toBe(10);
    expect(responder.calls).toHaveLength(0);
    expect(channel.calls.filter((c) => c.body === HANDOFF)).toHaveLength(10);
  });
});

describe('puerta del canal: dos chats a la vez', () => {
  // CV «Two chats at once»
  it('dos chats a la vez: las dos esperas de quien responde se solapan', async () => {
    await write('Hola', { phone: '+59171000001' });
    await write('Hola', { phone: '+59171000002' });
    let arrived = 0;
    let open!: () => void;
    const both = new Promise<void>((resolve) => (open = resolve));
    responder.reset([{ kind: 'REPLY', body: 'Hola' }], {
      waitMs: 1,
      sleep: async () => {
        if (++arrived === 2) open();
        await Promise.race([both, rejectAfter(5000)]);
      },
    });
    const process = app.get(ProcessInboundUseCase);

    const worked = await Promise.all([process.execute(), process.execute()]);

    expect(worked).toEqual([true, true]);
    expect(arrived).toBe(2);
  });
});

function rejectAfter(ms: number): Promise<never> {
  return new Promise((_, reject) => {
    setTimeout(() => reject(new Error('las dos esperas no se solaparon')), ms).unref();
  });
}
