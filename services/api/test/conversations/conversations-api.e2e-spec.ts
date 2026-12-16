import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { call, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { drainAll } from '../support/work.js';
import { binary, jpeg, messagesOf, resetChats, simulatorInbound } from './chat-api.js';

const HANDOFF = 'Te atiende una persona del equipo en unos minutos';
const HOUR = 3_600_000;
// 12:00 en Bolivia el 10 de diciembre: antes de la hora real, así que los tokens de la prueba valen.
const clock = new FakeClock(new Date('2026-12-10T16:00:00Z'));

let app: INestApplication<App>;
let tokens: StaffTokens;

beforeAll(async () => {
  app = await startApp({ overrides: [{ token: CLOCK, useValue: clock }] });
  tokens = await seedTokens(app);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetChats(app);
});

// La clienta escribe por el simulador del panel (Gerente) y devuelve el id de su conversación.
async function customerWrites(body: string, phone = '+59171234567'): Promise<string> {
  const res = await simulatorInbound(app, tokens.gerente, { body, phone }).expect(201);
  return res.body.conversationId;
}

async function receipt(phone: string): Promise<{ id: string; attachmentId: string }> {
  const file = { bytes: jpeg(2048), filename: 'a.jpg', contentType: 'image/jpeg' };
  const sent = await simulatorInbound(app, tokens.gerente, { phone }, file).expect(201);
  const [message] = await messagesOf(app, tokens.atencion, sent.body.conversationId);
  return { id: sent.body.conversationId, attachmentId: message?.attachment?.id as string };
}

describe('lectura de conversaciones', () => {
  // CV «Chat in order»
  it('los mensajes salen en orden de llegada con su autor y su estado', async () => {
    const id = await customerWrites('Hola');
    await customerWrites('¿Tienen la talla 37?');
    await drainAll(app);

    const messages = await messagesOf(app, tokens.atencion, id);

    expect(messages.map((m) => [m.author, m.body, m.status])).toEqual([
      ['CUSTOMER', 'Hola', 'DONE'],
      ['CUSTOMER', '¿Tienen la talla 37?', 'SKIPPED'],
      ['SYSTEM', HANDOFF, 'SENT'],
    ]);
    const seqs = messages.map((m) => m.seq);
    expect(seqs).toEqual(seqs.toSorted((a, b) => a - b));
  });
});

describe('lectura: la lista', () => {
  it('la lista trae el estado, el motivo y el último mensaje', async () => {
    await customerWrites('Hola');
    await drainAll(app);

    const res = await call(app, 'get', '/conversations', tokens.atencion).expect(200);

    expect(res.body.total).toBe(1);
    expect(res.body.items[0]).toMatchObject({
      contactPhone: '+59171234567',
      state: 'WAITING_PERSON',
      handoffReason: 'MODEL_OFF',
      last: { author: 'SYSTEM', body: HANDOFF, hasAttachment: false },
    });
  });
});

describe('lectura: repetidos', () => {
  it('el mismo mensaje dos veces responde duplicate: true y no suma otro', async () => {
    const fields = { externalId: 'repetido-1', body: 'Hola' };
    const first = await simulatorInbound(app, tokens.gerente, fields).expect(201);

    const second = await simulatorInbound(app, tokens.gerente, fields).expect(201);

    expect([first.body.duplicate, second.body.duplicate]).toEqual([false, true]);
    expect(second.body.messageId).toBe(first.body.messageId);
  });
});

describe('quién entra', () => {
  // CV «Dispatch does not read chats» y CV «Dispatch cannot switch»
  it.each([
    ['get', '/conversations'],
    ['get', '/conversations/5c2f3c1e-1f0b-4a57-9d6a-0f1b2a3c4d5e/messages'],
    ['get', '/channel/agent-switch'],
    ['get', '/channel/info'],
    ['put', '/channel/agent-switch'],
    ['post', '/conversations/5c2f3c1e-1f0b-4a57-9d6a-0f1b2a3c4d5e/return'],
  ] as const)('Despacho recibe 403 en %s %s', async (method, path) => {
    const body = method === 'put' ? { enabled: false } : undefined;

    await call(app, method, path, tokens.despacho, body).expect(403);
  });

  it('sin sesión recibe 401', async () => {
    await call(app, 'get', '/conversations').expect(401);
  });

  it('Atención no usa el simulador: 403', async () => {
    await simulatorInbound(app, tokens.atencion, { body: 'Hola' }).expect(403);
  });
});

describe('adjuntos', () => {
  // CC «Receipt photo»
  it('una foto se descarga con su tipo y las cuatro cabeceras de seguridad', async () => {
    const bytes = jpeg(300 * 1024);
    const file = { bytes, filename: 'comprobante.jpg', contentType: 'image/jpeg' };
    const sent = await simulatorInbound(app, tokens.gerente, {}, file).expect(201);
    const id = sent.body.conversationId;
    const [message] = await messagesOf(app, tokens.atencion, id);
    const attachment = message?.attachment;
    expect(attachment).toMatchObject({ contentType: 'image/jpeg', sizeBytes: bytes.length });

    const res = await call(
      app,
      'get',
      `/conversations/${id}/attachments/${attachment?.id}`,
      tokens.atencion
    )
      .buffer(true)
      .parse(binary)
      .expect(200);

    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBe("default-src 'none'; sandbox");
    expect(Buffer.compare(res.body as Buffer, bytes)).toBe(0);
  });
});

describe('adjuntos: otro tipo de archivo', () => {
  // CC «Other file type»
  it('un ejecutable renombrado como .jpg da 422 en file y no guarda nada', async () => {
    const exe = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
    const file = { bytes: exe, filename: 'foto.jpg', contentType: 'image/jpeg' };

    const res = await simulatorInbound(app, tokens.gerente, {}, file).expect(422);

    expect(res.body.issues.map((i: { field: string }) => i.field)).toEqual(['file']);
    const list = await call(app, 'get', '/conversations', tokens.atencion).expect(200);
    expect(list.body.total).toBe(0);
  });
});

describe('adjuntos de otros', () => {
  // CC «Dispatch cannot see it»
  it('Despacho pide el adjunto y recibe 403', async () => {
    const { id, attachmentId } = await receipt('+59171234567');

    await call(
      app,
      'get',
      `/conversations/${id}/attachments/${attachmentId}`,
      tokens.despacho
    ).expect(403);
  });

  // CC «Attachment of another chat»
  it('el adjunto con el id de otra conversación da 404', async () => {
    const mine = await receipt('+59171234567');
    const other = await receipt('+59172345678');

    const res = await call(
      app,
      'get',
      `/conversations/${other.id}/attachments/${mine.attachmentId}`,
      tokens.atencion
    );

    expect(res.status).toBe(404);
  });
});

describe('acciones de una persona', () => {
  it('escribir como persona sale por el simulador, queda enviado y pausa el chat', async () => {
    const id = await customerWrites('Hola');

    const res = await call(app, 'post', `/conversations/${id}/staff-messages`, tokens.atencion, {
      body: 'Soy Atención',
    }).expect(201);

    expect(res.body).toMatchObject({ author: 'STAFF', status: 'SENT' });
    const db = app.get(DataSource);
    const rows = await db.query('SELECT body FROM simulator_deliveries');
    expect(rows).toEqual([{ body: 'Soy Atención' }]);
    const list = await call(app, 'get', '/conversations?state=PERSON', tokens.atencion).expect(200);
    expect(list.body.total).toBe(1);
  });
});

describe('acciones de una persona: ventana cerrada', () => {
  // CC «Window closed»
  it('con la ventana cerrada responde 409 CHAT_WINDOW_CLOSED y no guarda nada', async () => {
    const id = await customerWrites('Hola');
    clock.advance(25 * HOUR);
    try {
      const res = await call(app, 'post', `/conversations/${id}/staff-messages`, tokens.atencion, {
        body: 'Hola otra vez',
      }).expect(409);

      expect(res.body.error).toBe('CHAT_WINDOW_CLOSED');
      expect(await messagesOf(app, tokens.atencion, id)).toHaveLength(1);
    } finally {
      clock.advance(-25 * HOUR);
    }
  });
});

describe('acciones de una persona: devolver y cerrar', () => {
  it('devolver y cerrar responden 200 y devolver un chat cerrado da 409', async () => {
    const id = await customerWrites('Hola');

    const back = await call(app, 'post', `/conversations/${id}/return`, tokens.atencion).expect(
      200
    );
    const shut = await call(app, 'post', `/conversations/${id}/close`, tokens.atencion).expect(200);
    const conflict = await call(app, 'post', `/conversations/${id}/return`, tokens.atencion).expect(
      409
    );

    expect([back.body.state, shut.body.state]).toEqual(['AGENT', 'CLOSED']);
    expect(conflict.body.error).toBe('CONVERSATION_STATE_CONFLICT');
  });
});

describe('interruptor e información del canal', () => {
  it('Atención lee y cambia el interruptor, y el cambio guarda quién lo hizo', async () => {
    const before = await call(app, 'get', '/channel/agent-switch', tokens.atencion).expect(200);
    const put = await call(app, 'put', '/channel/agent-switch', tokens.atencion, {
      enabled: false,
    }).expect(200);

    expect(before.body.enabled).toBe(true);
    expect(put.body).toMatchObject({ enabled: false, handedOff: 0 });
    expect(put.body.changedBy).toEqual(expect.any(String));
  });

  it('dice qué adaptador usa', async () => {
    const res = await call(app, 'get', '/channel/info', tokens.atencion).expect(200);

    expect(res.body).toEqual({ adapter: 'simulator' });
  });

  it('un identificador que no es uuid da 400', async () => {
    await call(app, 'get', '/conversations/no-es-uuid/messages', tokens.atencion).expect(400);
  });
});
