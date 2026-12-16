import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { bringOrderTo, placeTestOrder } from '../support/orders.js';
import { drainAll, stockedVariant } from '../support/work.js';
import { jpeg, resetChats, simulatorInbound } from './chat-api.js';

const HOUR = 3_600_000;
const PHONE = '+59171234567';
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
  await resetCatalog(app);
  await resetChats(app);
});

const db = (): DataSource => app.get(DataSource);
const atencion = (method: 'get' | 'post', path: string, body?: object) =>
  call(app, method, path, tokens.atencion, body);

async function customerWrites(body = 'Hola', phone = PHONE): Promise<string> {
  const res = await simulatorInbound(app, tokens.gerente, { body, phone }).expect(201);
  await drainAll(app);
  return res.body.conversationId;
}

async function customerSendsReceipt(phone = PHONE): Promise<void> {
  const file = { bytes: jpeg(2048), filename: 'a.jpg', contentType: 'image/jpeg' };
  await simulatorInbound(app, tokens.gerente, { phone }, file).expect(201);
  await drainAll(app);
}

// Un borrador del agente pendiente en el chat.
async function seedDraft(conversationId: string, body = 'Llega mañana'): Promise<string> {
  const id = randomUUID();
  await db().query(
    `INSERT INTO conversation_messages (id, conversation_id, channel, direction, author, body, status)
     VALUES ($1, $2, 'SIMULATOR', 'OUT', 'AGENT', $3, 'DRAFT')`,
    [id, conversationId, body]
  );
  return id;
}

// El chat vuelve a manos del agente, como en modo copiloto: sin motivo de derivación.
const handBackToAgent = (conversationId: string) =>
  db().query(`UPDATE conversations SET state = 'AGENT', handoff_reason = NULL WHERE id = $1`, [
    conversationId,
  ]);

const meId = async (): Promise<string> => (await atencion('get', '/auth/me')).body.id;

describe('quién entra', () => {
  // CB «Dispatch has no board»
  it.each([
    ['get', '/cases'],
    ['get', '/cases/alerts'],
    ['get', '/drafts'],
    ['post', `/cases/${randomUUID()}/take`],
    ['post', `/conversations/${randomUUID()}/drafts/${randomUUID()}/approve`],
    ['post', `/conversations/${randomUUID()}/drafts/${randomUUID()}/reject`],
  ] as const)('Despacho recibe 403 en %s %s', async (method, path) => {
    await call(app, method, path, tokens.despacho).expect(403);
  });

  it('una columna que no existe da 400', async () => {
    await atencion('get', '/cases?column=OTRA').expect(400);
  });
});

describe('tomar, devolver y responder', () => {
  // CB «Take a case»
  it('tomar deja la tarjeta en «Persona atendiendo» a nombre de quien toma', async () => {
    const id = await customerWrites();

    const res = await atencion('post', `/cases/${id}/take`).expect(200);

    expect(res.body).toMatchObject({ column: 'PERSON', state: 'PERSON' });
    expect(res.body.takenBy.id).toBe(await meId());
  });

  // CB «Return a taken case»
  it('devolver deja la tarjeta en «Agente atendiendo», sin dueño', async () => {
    const id = await customerWrites();
    await atencion('post', `/cases/${id}/take`).expect(200);

    await atencion('post', `/conversations/${id}/return`).expect(200);

    const card = await atencion('get', `/cases/${id}`).expect(200);
    expect(card.body).toMatchObject({ column: 'AGENT', takenBy: null });
  });
});

describe('responder y cerrar', () => {
  // CB «Reply takes an unowned case»
  it('responder en un caso sin dueño lo toma', async () => {
    const id = await customerWrites();

    await atencion('post', `/conversations/${id}/staff-messages`, { body: 'Hola' }).expect(201);

    const card = await atencion('get', `/cases/${id}`).expect(200);
    expect(card.body.takenBy.id).toBe(await meId());
  });

  it('tomar un caso cerrado da 409 y uno que no existe da 404', async () => {
    const id = await customerWrites();
    await atencion('post', `/conversations/${id}/close`).expect(200);

    const closed = await atencion('post', `/cases/${id}/take`).expect(409);
    const missing = await atencion('post', `/cases/${randomUUID()}/take`).expect(404);

    expect([closed.body.error, missing.body.error]).toEqual([
      'CONVERSATION_STATE_CONFLICT',
      'CONVERSATION_NOT_FOUND',
    ]);
  });
});

describe('avisos de casos sin tomar', () => {
  it('solo trae los que esperan a una persona y nadie tomó', async () => {
    const waiting = await customerWrites('Hola', PHONE);
    const taken = await customerWrites('Hola', '+59172345678');
    await atencion('post', `/cases/${taken}/take`).expect(200);

    const res = await atencion('get', '/cases/alerts').expect(200);

    expect(res.body.unclaimed.map((u: { conversationId: string }) => u.conversationId)).toEqual([
      waiting,
    ]);
    expect(typeof res.body.serverNow).toBe('string');
  });
});

// El vencimiento del pedido apartado de la clienta, de la reserva ACTIVE.
async function heldOrderExpiry(orderId: string): Promise<number> {
  const rows: { expires_at: Date }[] = await db().query(
    `SELECT min(sr.expires_at) AS expires_at FROM order_lines ol
     JOIN stock_reservations sr ON sr.id = ol.reservation_id AND sr.status = 'ACTIVE'
     WHERE ol.order_id = $1`,
    [orderId]
  );
  return rows[0]!.expires_at.getTime();
}

async function heldOrderWithChat(): Promise<{ orderId: string; chatId: string; start: number }> {
  const variantId = await stockedVariant(app, 5);
  const orderId = await placeTestOrder(app, { lines: [{ variantId, units: 1 }], phone: PHONE });
  await bringOrderTo(app, orderId, 'RESERVED');
  const start = clock.now().getTime();
  return { orderId, chatId: await customerWrites(), start };
}

describe('«en cobro» de punta a punta', () => {
  // CH «Take a case with a held order» y CH «Taken again later»
  it('tomar alarga hasta 24 horas desde la primera toma y volver a tomar no lo corre', async () => {
    const { orderId, chatId, start } = await heldOrderWithChat();
    await atencion('post', `/cases/${chatId}/take`).expect(200);
    expect(await heldOrderExpiry(orderId)).toBe(start + 24 * HOUR);

    clock.advance(HOUR);
    await atencion('post', `/conversations/${chatId}/return`).expect(200);
    clock.advance(10 * 60_000);
    await atencion('post', `/cases/${chatId}/take`).expect(200);

    expect(await heldOrderExpiry(orderId)).toBe(start + 24 * HOUR);
  });

  // CH «First attachment»
  it('un adjunto de la clienta suma 30 minutos una sola vez', async () => {
    const { orderId, start } = await heldOrderWithChat();
    const before = await heldOrderExpiry(orderId);

    await customerSendsReceipt();
    await customerSendsReceipt();

    expect(await heldOrderExpiry(orderId)).toBe(before + 30 * 60_000);
    expect(before).toBe(start + 30 * 60_000);
  });
});

describe('«en cobro»: el adjunto y el tope', () => {
  // CH «Attachment at the cap»
  it('con el caso tomado, un adjunto no pasa del tope ni gasta la prórroga', async () => {
    const { orderId, chatId, start } = await heldOrderWithChat();
    await atencion('post', `/cases/${chatId}/take`).expect(200);

    await customerSendsReceipt();

    expect(await heldOrderExpiry(orderId)).toBe(start + 24 * HOUR);
  });

  // CH «Attachment after returning»
  it('tras devolver el caso el adjunto todavía suma sus 30 minutos', async () => {
    const { orderId, chatId } = await heldOrderWithChat();
    await atencion('post', `/cases/${chatId}/take`).expect(200);
    await customerSendsReceipt();
    clock.advance(10 * 60_000);
    await atencion('post', `/conversations/${chatId}/return`).expect(200);
    const released = await heldOrderExpiry(orderId);

    await customerSendsReceipt();

    expect(await heldOrderExpiry(orderId)).toBe(released + 30 * 60_000);
  });
});

const approve = (chatId: string, draftId: string, body?: object) =>
  atencion('post', `/conversations/${chatId}/drafts/${draftId}/approve`, body);
const reject = (chatId: string, draftId: string, body?: object) =>
  atencion('post', `/conversations/${chatId}/drafts/${draftId}/reject`, body);

const deliveries = async (): Promise<string[]> =>
  (await db().query('SELECT body FROM simulator_deliveries ORDER BY created_at, id')).map(
    (row: { body: string }) => row.body
  );

// Lo que dejó la revisión en la fila del mensaje.
const reviewOf = async (draftId: string) =>
  (
    await db().query(
      'SELECT status, body, review_outcome, review_reason, original_body, reviewed_by FROM conversation_messages WHERE id = $1',
      [draftId]
    )
  )[0];

describe('borradores: la cola y la tarjeta', () => {
  // CA «Copilot draft»
  it('un borrador pendiente pone la tarjeta en «Espera a una persona» con su motivo y su id', async () => {
    const chatId = await customerWrites();
    await handBackToAgent(chatId);
    const draftId = await seedDraft(chatId);

    const card = await atencion('get', `/cases/${chatId}`).expect(200);
    const list = await atencion('get', '/drafts').expect(200);

    expect(card.body).toMatchObject({ column: 'WAITING_PERSON', reason: 'DRAFT_PENDING', draftId });
    expect(list.body.items.map((item: { id: string }) => item.id)).toEqual([draftId]);
  });
});

describe('borradores: aprobar y corregir', () => {
  // CA «Approve»
  it('aprobar envía el texto tal cual y deja quién lo revisó', async () => {
    const chatId = await customerWrites();
    const draftId = await seedDraft(chatId);
    const deliveredBefore = (await deliveries()).length;

    const res = await approve(chatId, draftId).expect(200);

    expect(res.body).toMatchObject({ id: draftId, status: 'SENT', body: 'Llega mañana' });
    expect((await deliveries()).slice(deliveredBefore)).toEqual(['Llega mañana']);
    expect(await reviewOf(draftId)).toMatchObject({
      review_outcome: 'APPROVED',
      reviewed_by: await meId(),
    });
  });

  // CA «Correct»
  it('corregir envía el texto nuevo y guarda el original', async () => {
    const chatId = await customerWrites();
    const draftId = await seedDraft(chatId, 'llega mañana');

    await approve(chatId, draftId, { body: 'llega el lunes' }).expect(200);

    expect(await reviewOf(draftId)).toMatchObject({
      body: 'llega el lunes',
      original_body: 'llega mañana',
      review_outcome: 'EDITED',
    });
  });
});

describe('borradores: dos revisiones y la ventana', () => {
  // CA «Approve twice»
  it('la segunda aprobación da 409 DRAFT_ALREADY_REVIEWED y la clienta recibe un solo mensaje', async () => {
    const chatId = await customerWrites();
    const draftId = await seedDraft(chatId);
    const deliveredBefore = (await deliveries()).length;
    await approve(chatId, draftId).expect(200);

    const again = await approve(chatId, draftId).expect(409);

    expect(again.body.error).toBe('DRAFT_ALREADY_REVIEWED');
    expect((await deliveries()).length - deliveredBefore).toBe(1);
  });

  it('dos personas a la vez mandan un solo mensaje', async () => {
    const chatId = await customerWrites();
    const draftId = await seedDraft(chatId);
    const deliveredBefore = (await deliveries()).length;

    const results = await Promise.all([approve(chatId, draftId), approve(chatId, draftId)]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await deliveries()).length - deliveredBefore).toBe(1);
  });
});

describe('la ventana de 24 horas', () => {
  it('con la ventana cerrada da 409 CHAT_WINDOW_CLOSED y el borrador sigue pendiente', async () => {
    const chatId = await customerWrites();
    const draftId = await seedDraft(chatId);
    clock.advance(25 * HOUR);

    const res = await approve(chatId, draftId).expect(409);

    expect(res.body.error).toBe('CHAT_WINDOW_CLOSED');
    expect((await reviewOf(draftId)).status).toBe('DRAFT');
  });
});

describe('borradores: rechazar', () => {
  // CA «Reject for wrong data»
  it('rechazar descarta el borrador con su motivo y no envía nada', async () => {
    const chatId = await customerWrites();
    const draftId = await seedDraft(chatId);
    const deliveredBefore = (await deliveries()).length;

    const res = await reject(chatId, draftId, { reason: 'WRONG_DATA' }).expect(200);

    expect(res.body.status).toBe('DISCARDED');
    expect(await reviewOf(draftId)).toMatchObject({
      review_outcome: 'REJECTED',
      review_reason: 'WRONG_DATA',
    });
    expect((await deliveries()).length).toBe(deliveredBefore);
  });
});

describe('rechazar con un motivo inválido', () => {
  // CA «Other without a note»
  it('«Otro» sin nota da 422 en note y el borrador sigue pendiente', async () => {
    const chatId = await customerWrites();
    const draftId = await seedDraft(chatId);

    const res = await reject(chatId, draftId, { reason: 'OTHER' }).expect(422);

    expect(res.body).toMatchObject({ error: 'FIELD_VALIDATION' });
    expect(res.body.issues).toEqual([expect.objectContaining({ field: 'note' })]);
    expect((await reviewOf(draftId)).status).toBe('DRAFT');
  });

  it('sin motivo da 422 en reason', async () => {
    const chatId = await customerWrites();
    const draftId = await seedDraft(chatId);

    const res = await reject(chatId, draftId, {}).expect(422);

    expect(res.body.issues).toEqual([expect.objectContaining({ field: 'reason' })]);
  });
});
