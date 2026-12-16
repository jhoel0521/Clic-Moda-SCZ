import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { LANGUAGE_MODEL } from '../../src/agent/application/ports/language-model.port.js';
import { ScriptedLanguageModel } from '../../src/agent/infrastructure/model/scripted-language-model.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { jpeg, messagesOf, resetChats, simulatorInbound } from '../conversations/chat-api.js';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { bringOrderTo, placeTestOrder } from '../support/orders.js';
import { drainAll, expireNow, stockedVariant } from '../support/work.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const PHONE = '+59171234567';
const START = new Date('2026-12-10T16:00:00Z');

interface Ctx {
  app: INestApplication<App>;
  tokens: StaffTokens;
  clock: FakeClock;
}

// Arranca la app con un reloj falso (antes de la hora real, así los tokens valen) y la cierra al terminar.
function useApp(options: { env?: Record<string, string>; overrides?: unknown[] } = {}): Ctx {
  const ctx = { clock: new FakeClock(START) } as Ctx;
  beforeAll(async () => {
    const overrides = [{ token: CLOCK, useValue: ctx.clock }, ...(options.overrides ?? [])];
    ctx.app = await startApp({ env: options.env, overrides } as Parameters<typeof startApp>[0]);
    ctx.tokens = await seedTokens(ctx.app);
  });
  afterAll(async () => {
    await ctx.app.close();
  });
  beforeEach(async () => {
    await resetCatalog(ctx.app);
    await resetChats(ctx.app);
  });
  return ctx;
}

const atencion = (ctx: Ctx, method: 'get' | 'post', path: string, body?: object) =>
  call(ctx.app, method, path, ctx.tokens.atencion, body);
const db = (ctx: Ctx): DataSource => ctx.app.get(DataSource);

async function customerWrites(ctx: Ctx, body = 'Hola'): Promise<string> {
  const res = await simulatorInbound(ctx.app, ctx.tokens.gerente, { body, phone: PHONE });
  await drainAll(ctx.app);
  return res.body.conversationId;
}

async function customerSendsReceipt(ctx: Ctx): Promise<void> {
  const file = { bytes: jpeg(2048), filename: 'a.jpg', contentType: 'image/jpeg' };
  await simulatorInbound(ctx.app, ctx.tokens.gerente, { phone: PHONE }, file).expect(201);
  await drainAll(ctx.app);
}

async function heldOrder(ctx: Ctx): Promise<string> {
  const variantId = await stockedVariant(ctx.app, 5);
  const orderId = await placeTestOrder(ctx.app, { lines: [{ variantId, units: 1 }], phone: PHONE });
  await bringOrderTo(ctx.app, orderId, 'RESERVED');
  return orderId;
}

async function expiryOf(ctx: Ctx, orderId: string): Promise<number> {
  const rows: { expires_at: Date }[] = await db(ctx).query(
    `SELECT min(sr.expires_at) AS expires_at FROM order_lines ol
     JOIN stock_reservations sr ON sr.id = ol.reservation_id AND sr.status = 'ACTIVE'
     WHERE ol.order_id = $1`,
    [orderId]
  );
  return rows[0]!.expires_at.getTime();
}

const statusOf = async (ctx: Ctx, orderId: string): Promise<string> =>
  (await db(ctx).query('SELECT status FROM orders WHERE id = $1', [orderId]))[0].status;

function attachmentCases(ctx: Ctx): void {
  it('un adjunto sube la tarjeta a «Espera a una persona» con ATTACHMENT en la siguiente lectura', async () => {
    const chatId = await customerWrites(ctx);
    await db(ctx).query(
      `UPDATE conversations SET state = 'AGENT', handoff_reason = NULL WHERE id = $1`,
      [chatId]
    );

    await customerSendsReceipt(ctx);

    const board = await atencion(ctx, 'get', '/cases').expect(200);
    const card = board.body.items.find(
      (item: { conversationId: string }) => item.conversationId === chatId
    );
    expect(card).toMatchObject({ column: 'WAITING_PERSON', reason: 'ATTACHMENT' });
  });
}

function holdCases(ctx: Ctx): void {
  // CH «Attachment at the cap»
  it('tomar alarga la reserva al tope y un adjunto posterior no la alarga más', async () => {
    const orderId = await heldOrder(ctx);
    const start = ctx.clock.now().getTime();
    const chatId = await customerWrites(ctx);

    await atencion(ctx, 'post', `/cases/${chatId}/take`).expect(200);
    expect(await expiryOf(ctx, orderId)).toBe(start + 24 * HOUR);
    await customerSendsReceipt(ctx);

    expect(await expiryOf(ctx, orderId)).toBe(start + 24 * HOUR);
  });

  // CH «Attachment after returning»
  it('después de devolver el caso un adjunto suma sus 30 minutos', async () => {
    const orderId = await heldOrder(ctx);
    const chatId = await customerWrites(ctx);
    await atencion(ctx, 'post', `/cases/${chatId}/take`).expect(200);
    ctx.clock.advance(10 * MINUTE);
    await atencion(ctx, 'post', `/conversations/${chatId}/return`).expect(200);
    const released = await expiryOf(ctx, orderId);

    await customerSendsReceipt(ctx);

    expect(await expiryOf(ctx, orderId)).toBe(released + 30 * MINUTE);
  });
}

function staffMessageCases(ctx: Ctx): void {
  it('un mensaje de una persona queda SENT con autor STAFF y con su fila en simulator_deliveries', async () => {
    const chatId = await customerWrites(ctx);

    const sent = await atencion(ctx, 'post', `/conversations/${chatId}/staff-messages`, {
      body: 'Te escribo desde la tienda',
    }).expect(201);
    await drainAll(ctx.app);

    const messages = await messagesOf(ctx.app, ctx.tokens.atencion, chatId);
    expect(messages.find((m) => m.id === sent.body.id)).toMatchObject({
      author: 'STAFF',
      status: 'SENT',
    });
    const after = await db(ctx).query(
      `SELECT body FROM simulator_deliveries WHERE body = 'Te escribo desde la tienda'`
    );
    expect(after).toHaveLength(1);
  });
}

const confirmExpecting = (ctx: Ctx, orderId: string) =>
  atencion(ctx, 'post', `/orders/${orderId}/confirm-payment`, { expectedStatus: 'RESERVED' });

function confirmCases(ctx: Ctx): void {
  const confirm = (orderId: string) => confirmExpecting(ctx, orderId);

  it('confirmar con expectedStatus deja el pedido PAID y la tarjeta sale de «En cobro»', async () => {
    const orderId = await heldOrder(ctx);
    const chatId = await customerWrites(ctx);
    await atencion(ctx, 'post', `/cases/${chatId}/take`).expect(200);
    await atencion(ctx, 'post', `/conversations/${chatId}/return`).expect(200);
    const before = await atencion(ctx, 'get', `/cases/${chatId}`).expect(200);

    // La espera de la prueba es 0: confirmar responde 202 y el trabajo termina al vaciar la cola.
    await confirm(orderId).expect(202);
    await drainAll(ctx.app);

    const after = await atencion(ctx, 'get', `/cases/${chatId}`).expect(200);
    expect(before.body.column).toBe('HELD');
    expect(after.body.column).not.toBe('HELD');
    expect(await statusOf(ctx, orderId)).toBe('PAID');
  });
}

function staleConfirmCases(ctx: Ctx): void {
  const confirm = (orderId: string) => confirmExpecting(ctx, orderId);

  // CB «Expired between the poll and the tap»
  it('si venció entre el sondeo y el toque responde 409 con EXPIRED y no anota el pago', async () => {
    const orderId = await heldOrder(ctx);
    ctx.clock.advance(2 * HOUR);
    await expireNow(ctx.app);

    const res = await confirm(orderId).expect(409);

    expect(res.body).toMatchObject({
      error: 'ORDER_STATUS_CHANGED',
      details: { status: 'EXPIRED' },
    });
    expect(await statusOf(ctx, orderId)).toBe('EXPIRED');
  });

  // CB «Cancelled between the poll and the tap»
  it('si otra persona lo canceló responde 409 con CANCELLED y no abre ningún caso', async () => {
    const orderId = await heldOrder(ctx);
    await atencion(ctx, 'post', `/orders/${orderId}/cancel`).expect(200);

    const res = await confirm(orderId).expect(409);

    expect(res.body).toMatchObject({
      error: 'ORDER_STATUS_CHANGED',
      details: { status: 'CANCELLED' },
    });
    expect(await statusOf(ctx, orderId)).toBe('CANCELLED');
  });
}

describe('puerta del tablero: adjuntos y «en cobro»', () => {
  const ctx = useApp();
  describe('adjunto', () => attachmentCases(ctx));
  describe('en cobro', () => holdCases(ctx));
});

describe('puerta del tablero: personas y pagos', () => {
  const ctx = useApp();
  describe('mensaje de una persona', () => staffMessageCases(ctx));
  describe('confirmar desde la tarjeta', () => confirmCases(ctx));
  describe('confirmar con la tarjeta vieja', () => staleConfirmCases(ctx));
});

// Lo que depende de AgentModule (sales-agent D11): modo copiloto con el modelo guionado.
function copilotCases(ctx: Ctx): void {
  // CA «Copilot draft»
  it('con el agente en copiloto, la respuesta queda en borrador, no sale, y aprobarla la envía', async () => {
    const chatId = await customerWrites(ctx, 'Hola, ¿tienen zapatillas?');
    const draft = (await messagesOf(ctx.app, ctx.tokens.atencion, chatId)).find(
      (m) => m.status === 'DRAFT'
    );
    const card = await atencion(ctx, 'get', `/cases/${chatId}`).expect(200);
    expect(card.body).toMatchObject({ column: 'WAITING_PERSON', reason: 'DRAFT_PENDING' });
    expect(draft).toMatchObject({ author: 'AGENT', direction: 'OUT' });
    // El aviso del asistente va delante del texto, en el mismo mensaje (D3).
    expect(draft?.body).toContain('asistente automático');
    expect(draft?.body).toContain('con gusto te ayudo');
    await expectApproved(ctx, chatId, draft!.id);
  });
}

async function expectApproved(ctx: Ctx, chatId: string, draftId: string): Promise<void> {
  const delivered = await db(ctx).query('SELECT id FROM simulator_deliveries');
  expect(delivered).toHaveLength(0);

  await atencion(ctx, 'post', `/conversations/${chatId}/drafts/${draftId}/approve`).expect(200);
  await drainAll(ctx.app);

  expect(await db(ctx).query('SELECT id FROM simulator_deliveries')).toHaveLength(1);
}

describe('puerta del tablero: copiloto con el agente guionado', () => {
  const model = new ScriptedLanguageModel({
    steps: [{ when: /.*/, response: { text: 'Hola, con gusto te ayudo con tu consulta.' } }],
  });
  const ctx = useApp({
    env: { AGENT_MODEL: 'scripted', AGENT_MODE: 'copilot' },
    overrides: [{ token: LANGUAGE_MODEL, useValue: model }],
  });
  describe('borrador', () => copilotCases(ctx));
});
