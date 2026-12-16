import { ConversationNotFoundError } from '../../domain/errors/conversation.errors.js';
import { makeInMemoryCaseBoard } from '../../testing/in-memory-case-board.js';
import { ListCaseAlertsUseCase, ListCasesUseCase } from './list-cases.use-case.js';

const PHONE = '+59171234567';

function build() {
  const h = makeInMemoryCaseBoard();
  return {
    h,
    list: new ListCasesUseCase(h.reader, h.clock),
    alerts: new ListCaseAlertsUseCase(h.reader, h.clock),
  };
}

function cardCases(): void {
  it('arma la tarjeta con el pedido apartado, su código legible y la hora del servidor', async () => {
    const { h, list } = build();
    await h.seedChat({ phone: PHONE, name: 'Ana' });
    const order = await h.seedHeldOrder(PHONE);

    const { serverNow, items } = await list.execute();

    expect(serverNow).toEqual(h.clock.now());
    expect(items[0]).toMatchObject({
      contactName: 'Ana',
      contactPhone: PHONE,
      state: 'AGENT',
      column: 'HELD',
      reason: null,
      waitingSince: null,
      heldOrder: { id: order.id, code: 'A-0001', totalCents: order.totalCents },
    });
  });
}

function waitingCardCases(): void {
  it('un chat que pidió una persona trae su motivo, sin dueño y desde cuándo espera', async () => {
    const { h, list } = build();
    const since = new Date(h.clock.now().getTime() - 60_000);
    await h.seedChat({
      phone: PHONE,
      state: 'WAITING_PERSON',
      handoffReason: 'ASKED_FOR_PERSON',
      since,
    });

    const [card] = (await list.execute()).items;

    expect(card).toMatchObject({ reason: 'ASKED_FOR_PERSON', takenBy: null, waitingSince: since });
  });

  it('el último mensaje sale recortado a 120 caracteres', async () => {
    const { h, list } = build();
    const id = await h.seedChat({ phone: PHONE });
    await h.addMessage(id, 'x'.repeat(300));

    const [card] = (await list.execute()).items;

    expect(card?.lastMessage?.body).toHaveLength(120);
  });
}

function reasonCases(): void {
  it('un borrador da DRAFT_PENDING y su id, y una venta retenida SALE_NOT_APPLIED con su código', async () => {
    const { h, list } = build();
    const drafted = await h.seedChat({ phone: PHONE });
    const draftId = await h.addDraft(drafted, 'Sí, tenemos');
    await h.seedChat({ phone: '+59172345678' });
    await h.seedRetainedSale('+59172345678');

    const items = (await list.execute({ column: 'WAITING_PERSON' })).items;

    expect(items.map((c) => c.reason).sort()).toEqual(['DRAFT_PENDING', 'SALE_NOT_APPLIED']);
    expect(items.find((c) => c.draftId === draftId)).toBeDefined();
    expect(items.find((c) => c.retainedSale)?.retainedSale?.code).toBe('A-0001');
  });

  it('quien lo tomó sale con su id y su nombre', async () => {
    const { h, list } = build();
    const id = await h.seedChat({ phone: PHONE });
    const staff = await h.seedStaff('Ana');
    await h.take(id, staff);

    const [card] = (await list.execute()).items;

    expect(card).toMatchObject({
      state: 'PERSON',
      column: 'PERSON',
      takenBy: { id: staff, name: 'Ana' },
    });
  });
}

function oneAndAlertCases(): void {
  it('one da la tarjeta de un chat y lanza si no existe', async () => {
    const { h, list } = build();
    const id = await h.seedChat({ phone: PHONE });

    expect((await list.one(id)).conversationId).toBe(id);
    await expect(list.one('00000000-0000-4000-8000-000000000000')).rejects.toThrow(
      ConversationNotFoundError
    );
  });

  it('los avisos traen la hora del servidor y solo los que esperan sin dueño', async () => {
    const { h, alerts } = build();
    const id = await h.seedChat({ phone: PHONE, state: 'WAITING_PERSON' });
    await h.seedChat({ phone: '+59172345678' });

    const result = await alerts.execute();

    expect(result.serverNow).toEqual(h.clock.now());
    expect(result.unclaimed.map((a) => a.conversationId)).toEqual([id]);
  });
}

describe('ListCasesUseCase y ListCaseAlertsUseCase', () => {
  describe('tarjeta', cardCases);
  describe('tarjeta de quien espera', waitingCardCases);
  describe('motivos y dueño', reasonCases);
  describe('una tarjeta y avisos', oneAndAlertCases);
});
