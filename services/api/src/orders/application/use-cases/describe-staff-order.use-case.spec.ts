import { FakeClock } from '../../../shared/testing/fake-clock.js';
import type { Order } from '../../domain/entities/order.entity.js';
import type { OrderStatus } from '../../domain/value-objects/order-values.js';
import type { RestockCommandStatus } from '../../domain/restock-state.js';
import { FakeCustomerDirectory } from '../../testing/fake-customer-directory.js';
import { FakeLineDescriptions } from '../../testing/fake-line-descriptions.js';
import { FakeReturnRestock } from '../../testing/fake-return-restock.js';
import { FakeShelfLocations } from '../../testing/fake-shelf-locations.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import {
  BASE_TIME,
  ORDER_ID,
  orderIn,
  refundOf,
  STAFF_ID,
  type OrderOptions,
} from '../../testing/order-builders.js';
import { toOrderResult, type OrderDispatchData } from '../dtos/order.dtos.js';
import { dispatchDataOf } from '../support/dispatch-data.js';
import { DescribeOrderLinesUseCase } from './describe-order-lines.use-case.js';
import { DescribeStaffOrderUseCase } from './describe-staff-order.use-case.js';
import { GetOrderContactUseCase } from './get-order-contact.use-case.js';

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const directory = new FakeCustomerDirectory();
  const descriptions = new FakeLineDescriptions();
  const shelves = new FakeShelfLocations();
  const restocks = new FakeReturnRestock();
  const clock = new FakeClock(BASE_TIME);
  const contacts = new GetOrderContactUseCase(orders, directory);
  const lines = new DescribeOrderLinesUseCase(descriptions);
  const useCase = new DescribeStaffOrderUseCase(contacts, lines, shelves, restocks, clock);
  return { store, directory, descriptions, shelves, restocks, clock, useCase };
}
type World = ReturnType<typeof setup>;

// Siembra un pedido de la clienta «Ana» con una línea por estado de `lines`.
async function seed(world: World, status: OrderStatus, options: OrderOptions = {}): Promise<Order> {
  const customerId = await world.directory.register('+59170000001', 'Ana');
  const lines = status === 'PAID' ? (['SOLD', 'SOLD'] as const) : (['ACTIVE'] as const);
  const order = orderIn(status, lines, { customerId, ...options });
  world.store.orders.set(order.id, order);
  return order;
}

const returned = (over: OrderOptions = {}): OrderOptions => ({
  ...{ deliveryStatus: 'RETURNED', returnedAt: BASE_TIME, returnedBy: STAFF_ID },
  ...{ returnReason: 'PAIR_DAMAGED', returnedLines: [1, 2], ...over },
});

const describeOf = (world: World, order: Order, dispatch?: OrderDispatchData) =>
  world.useCase.execute({ order: toOrderResult(order, []), dispatch });

function contactCases(): void {
  it('OD «Staff responses carry the delivery»: el contacto trae la clienta y los datos de entrega', async () => {
    const world = setup();
    const options = { deliveryCity: 'Cochabamba', recipientPhone: '+59170000002' };
    const order = await seed(world, 'PAID', { deliveryMode: 'TERMINAL', ...options });

    const view = await describeOf(world, order);

    expect(view.contact).toEqual({
      ...{ customerPhone: '+59170000001', customerName: 'Ana', recipientName: 'Ana' },
      ...{ recipientPhone: '+59170000002', deliveryAddress: null, city: 'Cochabamba' },
    });
  });

  it('la respuesta lleva la nota, el seguimiento y el problema abierto del pedido', async () => {
    const world = setup();
    const open = { problemKind: 'PAIR_MISSING' as const, problemAt: BASE_TIME };
    const problem = { ...open, problemBy: STAFF_ID };
    const order = await seed(world, 'PAID', { warehouseNote: 'va con A-0013', ...problem });

    const view = await describeOf(world, order);

    expect(view).toMatchObject({ note: 'va con A-0013', tracking: null, returnNote: null });
    expect(view.problem).toEqual({ kind: 'PAIR_MISSING', note: null, at: BASE_TIME });
  });
}

function dispatchCases(): void {
  it('con el `dispatch` de la acción responde con eso y no con lo guardado después', async () => {
    const world = setup();
    const order = await seed(world, 'PAID', { warehouseNote: 'la de otra persona' });
    const dispatch = { ...dispatchDataOf(order), note: 'la de mi cambio' };

    const view = await describeOf(world, order, dispatch);

    expect(view.note).toBe('la de mi cambio');
  });

  it('sin `dispatch` lo lee del pedido guardado', async () => {
    const world = setup();
    const order = await seed(world, 'PAID', { warehouseNote: 'guardada' });

    expect((await describeOf(world, order)).note).toBe('guardada');
  });
}

function shapeCases(): void {
  it('LK: la respuesta no lleva `linkCode` ni su valor', async () => {
    const world = setup();
    const order = await seed(world, 'PAID');

    const view = await describeOf(world, order);

    expect(view).not.toHaveProperty('linkCode');
    expect(JSON.stringify(view)).not.toContain(order.linkCode.value);
  });

  it('OD «Staff responses carry the delivery»: cada línea trae su estante, o null si no tiene', async () => {
    const world = setup();
    const order = await seed(world, 'PAID');
    world.shelves.set('variant-1', 'B-3');

    const { lines } = await describeOf(world, order);

    expect(lines.map((line) => line.location)).toEqual(['B-3', null]);
    expect(lines[0]).toMatchObject({ lineNo: 1, productName: 'SKU-1' });
  });
}

describe('DescribeStaffOrderUseCase', () => {
  contactCases();
  dispatchCases();
  shapeCases();
});

function setRestock(world: World, status: RestockCommandStatus | null, lineNo = 1): void {
  if (status !== null) world.restocks.set(ORDER_ID, lineNo, status);
}

function restockCases(): void {
  it('OD «Back in stock»: el ingreso aplicado sale APPLIED', async () => {
    const world = setup();
    const order = await seed(world, 'PAID', returned({ returnedLines: [1] }));
    setRestock(world, 'APPLIED');

    expect((await describeOf(world, order)).restock).toEqual([{ lineNo: 1, state: 'APPLIED' }]);
  });

  it('OD «On its way»: a los 3 minutos sin ingreso es PENDING y a los 10, FAILED', async () => {
    const world = setup();
    const order = await seed(world, 'PAID', returned({ returnedLines: [1] }));

    world.clock.advance(3 * 60_000);
    expect((await describeOf(world, order)).restock[0]?.state).toBe('PENDING');
    world.clock.advance(7 * 60_000);
    expect((await describeOf(world, order)).restock[0]?.state).toBe('FAILED');
  });
}

function restockFailedCases(): void {
  it('OD «Rejected»: un ingreso rechazado sale FAILED y el de la otra línea sigue en su estado', async () => {
    const world = setup();
    const order = await seed(world, 'PAID', returned());
    setRestock(world, 'APPLIED', 1);
    setRestock(world, 'REJECTED', 2);

    const { restock } = await describeOf(world, order);

    expect(restock).toEqual([
      { lineNo: 1, state: 'APPLIED' },
      { lineNo: 2, state: 'FAILED' },
    ]);
  });

  it('en un pedido que no se cerró con devolución, `restock` es una lista vacía', async () => {
    const world = setup();
    const order = await seed(world, 'PAID');

    expect((await describeOf(world, order)).restock).toEqual([]);
  });
}

describe('DescribeStaffOrderUseCase: si el par volvió', () => {
  restockCases();
  restockFailedCases();
});

const KEY = '55555555-5555-4555-8555-555555555555';

// La línea 2 apartada (vuelve a la venta) y una `EXTRA` ya devuelta, con su `key`.
const twoRefunds = (): OrderOptions => ({
  refunds: [
    refundOf({
      ...{ no: 1, kind: 'PAIRS', note: null, amountCents: 10000 },
      lines: [{ lineNo: 2, units: 1, restock: true }],
    }),
    refundOf({
      ...{ no: 2, status: 'DONE', returnedCents: 10000, method: 'CASH', doneNote: 'en mano' },
      ...{ doneAt: BASE_TIME, doneBy: STAFF_ID, lastKey: KEY },
    }),
  ],
});

function refundCases(): void {
  it('OR «Staff reads an order with two refunds»: las dos devoluciones y outUnits 0 y 1', async () => {
    const world = setup();
    const order = await seed(world, 'PAID', twoRefunds());

    const view = await describeOf(world, order);

    expect(view.refunds.map((refund) => [refund.no, refund.kind, refund.status])).toEqual([
      [1, 'PAIRS', 'DUE'],
      [2, 'EXTRA', 'DONE'],
    ]);
    expect(view.refunds[1]).toMatchObject({ method: 'CASH', doneNote: 'en mano', voidNote: null });
    expect(view.lines.map((line) => line.outUnits)).toEqual([0, 1]);
  });

  it('OR «Staff responses carry the refunds»: `lastKey` no sale en la respuesta', async () => {
    const world = setup();
    const order = await seed(world, 'PAID', twoRefunds());

    const view = await describeOf(world, order);

    expect(view.refunds.every((refund) => !('lastKey' in refund))).toBe(true);
    expect(JSON.stringify(view)).not.toContain(KEY);
  });
}

function refundRestockCases(): void {
  it('OR «The pair entered the stock»: la línea devuelta con restock trae APPLIED', async () => {
    const world = setup();
    const order = await seed(world, 'PAID', twoRefunds());
    world.restocks.set(ORDER_ID, 2, 'APPLIED', 1);

    const { refunds, restock } = await describeOf(world, order);

    expect(refunds[0]?.lines).toEqual([{ lineNo: 2, units: 1, restock: true, state: 'APPLIED' }]);
    expect(restock).toEqual([]);
  });

  it('sin ingreso a los 10 minutos de abrirla es FAILED, y una línea sin restock lleva state null', async () => {
    const world = setup();
    const lines = [{ lineNo: 2, units: 1, restock: false }];
    const kept = refundOf({ no: 3, kind: 'PAIRS', note: null, lines });
    const order = await seed(world, 'PAID', { refunds: [...twoRefunds().refunds!, kept] });
    world.clock.advance(10 * 60_000);

    const { refunds } = await describeOf(world, order);

    expect(refunds.map((refund) => refund.lines[0]?.state ?? null)).toEqual(['FAILED', null, null]);
  });
}

function sameLineRestockCases(): void {
  it('un cierre y una devolución de la misma línea traen cada uno su estado', async () => {
    const world = setup();
    const order = await seed(world, 'PAID', {
      ...returned({ returnedLines: [2] }),
      ...twoRefunds(),
    });
    world.restocks.set(ORDER_ID, 2, 'REJECTED');
    world.restocks.set(ORDER_ID, 2, 'APPLIED', 1);

    const { refunds, restock } = await describeOf(world, order);

    expect(restock).toEqual([{ lineNo: 2, state: 'FAILED' }]);
    expect(refunds[0]?.lines[0]?.state).toBe('APPLIED');
  });
}

describe('DescribeStaffOrderUseCase: devoluciones', () => {
  refundCases();
  refundRestockCases();
  sameLineRestockCases();
});
