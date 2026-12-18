import type { Order, RefundOutcome } from '../domain/entities/order.entity.js';
import type { OrderRefund } from '../domain/entities/order-refund.js';
import { snap, STAFF_ID } from './order-builders.js';
import type { HistoryWorld } from './orders-dispatch-repository.contract.js';
import { createWith, placed } from './orders-repository.contract.js';

type Factory = () => Promise<HistoryWorld> | HistoryWorld;

// Contrato de las devoluciones de `OrdersRepository` (order-refunds D3): lo cumplen el fake y la
// implementación con Postgres. Las horas llevan milisegundo: «corregir» compara la hora exacta.

const OTHER_ID = '44444444-4444-4444-8444-444444444444';
const KEY_DONE = '66666666-6666-4666-8666-666666666666';
const KEY_VOID = '77777777-7777-4777-8777-777777777777';
const BASE = new Date('2026-12-02T10:00:00.000Z');
const OPENED_AT = new Date('2026-12-02T10:05:00.123Z');
const DONE_AT = new Date('2026-12-02T10:06:00.456Z');
const BACK_AT = new Date('2026-12-02T10:07:00.789Z');
const VOID_AT = new Date('2026-12-02T10:08:00.321Z');

const EXTRA = { no: 1, kind: 'EXTRA' as const, amountCents: 5000, note: 'Pagó dos veces' };

// Un pedido `PAID` de una línea de `units` pares (35000 cada uno), creado con `key` si llega.
async function paidOrder(world: HistoryWorld, units: number, key?: string): Promise<Order> {
  const order = await placed(world, { customerId: await world.newCustomer(), units });
  await createWith(world, order, { key });
  const reservationId = (order.lines[0] as Order['lines'][number]).reservationId;
  const sold = [snap(reservationId, 1, 'SOLD')];
  await world.orders.modify(order.id, (o) => o.reconcile(sold, BASE, BASE, 120), BASE);
  return order;
}

// Aplica una acción sobre una devolución y exige que haya cambiado algo: un `INVALID` callado no pasa.
async function act(
  world: HistoryWorld,
  order: Order,
  fn: (o: Order) => RefundOutcome,
  now: Date
): Promise<void> {
  const { result } = await world.orders.modify(order.id, fn, now);
  expect(result).toEqual({ result: 'DONE', fields: [] });
}

const refundsOf = async (world: HistoryWorld, order: Order): Promise<readonly OrderRefund[]> =>
  ((await world.orders.findById(order.id)) as Order).refunds;

const NOTHING_DONE = {
  returnedCents: null,
  method: null,
  doneNote: null,
  doneAt: null,
  doneBy: null,
};
const NOTHING_VOID = { voidNote: null, voidedAt: null, voidedBy: null };

function openSettleCases(make: Factory): void {
  it('abrir y registrar se leen igual, con su lastKey', async () => {
    const world = await make();
    const order = await paidOrder(world, 1);
    await act(world, order, (o) => o.openRefund(EXTRA, STAFF_ID, OPENED_AT), OPENED_AT);
    expect(await refundsOf(world, order)).toEqual([
      {
        ...{ ...EXTRA, status: 'DUE', openedAt: OPENED_AT, openedBy: STAFF_ID },
        ...{ afterDelivery: false, lines: [], lastKey: null, ...NOTHING_DONE, ...NOTHING_VOID },
      },
    ]);

    const input = { amountCents: 4000, method: 'TRANSFER' as const, note: 'Rebaja', key: KEY_DONE };
    await act(world, order, (o) => o.settleRefund(1, input, OTHER_ID, DONE_AT), DONE_AT);
    const [done] = await refundsOf(world, order);
    expect(done).toMatchObject({ status: 'DONE', returnedCents: 4000, method: 'TRANSFER' });
    expect(done).toMatchObject({ doneNote: 'Rebaja', doneAt: DONE_AT, doneBy: OTHER_ID });
    expect(done).toMatchObject({ lastKey: KEY_DONE, ...NOTHING_VOID });
  });
}

// Un pedido con una `EXTRA` abierta y registrada.
async function settled(world: HistoryWorld): Promise<Order> {
  const order = await paidOrder(world, 1);
  await act(world, order, (o) => o.openRefund(EXTRA, STAFF_ID, OPENED_AT), OPENED_AT);
  const input = { amountCents: 5000, method: 'QR' as const, key: KEY_DONE };
  await act(world, order, (o) => o.settleRefund(1, input, OTHER_ID, DONE_AT), DONE_AT);
  return order;
}

function reopenVoidCases(make: Factory): void {
  it('corregir la deja por devolver sin lo registrado y conserva su lastKey', async () => {
    const world = await make();
    const order = await settled(world);
    await act(world, order, (o) => o.reopenRefund(1, DONE_AT, STAFF_ID, BACK_AT), BACK_AT);

    const [back] = await refundsOf(world, order);
    expect(back).toMatchObject({ status: 'DUE', lastKey: KEY_DONE, ...NOTHING_DONE });
  });

  it('quitar guarda la nota, la hora, la persona y su lastKey', async () => {
    const world = await make();
    const order = await settled(world);
    await act(world, order, (o) => o.reopenRefund(1, DONE_AT, STAFF_ID, BACK_AT), BACK_AT);
    const input = { note: 'Era el pago de otro pedido', key: KEY_VOID };
    await act(world, order, (o) => o.voidRefund(1, input, OTHER_ID, VOID_AT), VOID_AT);

    const [voided] = await refundsOf(world, order);
    expect(voided).toMatchObject({ status: 'VOID', voidNote: 'Era el pago de otro pedido' });
    expect(voided).toMatchObject({ voidedAt: VOID_AT, voidedBy: OTHER_ID, lastKey: KEY_VOID });
    expect(voided).toMatchObject(NOTHING_DONE);
  });
}

function refundLogCases(make: Factory): void {
  it('el historial guarda cada paso de la devolución en orden', async () => {
    const world = await make();
    const order = await settled(world);
    await act(world, order, (o) => o.reopenRefund(1, DONE_AT, STAFF_ID, BACK_AT), BACK_AT);

    const log = (await world.logOf(order.id)).filter((entry) => entry.kind.startsWith('REFUND'));
    expect(log.map((entry) => [entry.kind, entry.detail, entry.at])).toEqual([
      ['REFUND_DUE', 'EXTRA 5000: Pagó dos veces', OPENED_AT],
      ['REFUND_DONE', 'QR 5000', DONE_AT],
      ['REFUND_BACK', 'QR 5000', BACK_AT],
    ]);
  });
}

// Una devolución `PAIRS` de un par de la línea 1.
const pairOf = (no: number, restock: boolean) => ({
  no,
  kind: 'PAIRS' as const,
  lines: [{ lineNo: 1, units: 1, restock }],
});

function pairsCases(make: Factory): void {
  it('dos devoluciones de la misma línea se guardan cada una con su línea', async () => {
    const world = await make();
    const order = await paidOrder(world, 3);
    await act(world, order, (o) => o.openRefund(pairOf(1, true), STAFF_ID, OPENED_AT), OPENED_AT);
    await act(world, order, (o) => o.openRefund(pairOf(2, false), STAFF_ID, DONE_AT), DONE_AT);

    const refunds = await refundsOf(world, order);
    expect(refunds.map((r) => [r.no, r.kind, r.amountCents, r.lines])).toEqual([
      [1, 'PAIRS', 35000, [{ lineNo: 1, units: 1, restock: true }]],
      [2, 'PAIRS', 35000, [{ lineNo: 1, units: 1, restock: false }]],
    ]);
    const types = (await world.eventsOf(order.id)).map((event) => event.type);
    expect(types.filter((type) => type === 'order.pairs_returned')).toHaveLength(1);
  });
}

function replayCases(make: Factory): void {
  it('repetir la creación de un pedido con devoluciones las trae', async () => {
    const world = await make();
    const key = 'clave-con-devolucion-1';
    const order = await paidOrder(world, 1, key);
    await act(world, order, (o) => o.openRefund(EXTRA, STAFF_ID, OPENED_AT), OPENED_AT);
    const again = await placed(world, { customerId: order.customerId });

    const replay = await createWith(world, again, { key });

    expect([replay.replayed, replay.order.id]).toEqual([true, order.id]);
    expect(replay.order.refunds.map((r) => [r.no, r.status, r.amountCents])).toEqual([
      [1, 'DUE', 5000],
    ]);
  });
}

export function ordersRefundsContract(label: string, make: Factory): void {
  describe(`OrdersRepository, devoluciones (${label})`, () => {
    openSettleCases(make);
    reopenVoidCases(make);
    refundLogCases(make);
    pairsCases(make);
    replayCases(make);
  });
}
