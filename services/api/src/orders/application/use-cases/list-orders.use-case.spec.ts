import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { FakeLineDescriptions } from '../../testing/fake-line-descriptions.js';
import { InMemoryOrderDeskReader } from '../../testing/in-memory-order-desk.reader.js';
import {
  at,
  DESK_BASE,
  deskOrder,
  type DeskRefundSpec,
} from '../../testing/order-desk.reader.contract.js';
import type { ListOrdersQuery } from '../dtos/desk.dtos.js';
import type { OrderSettings } from '../ports/order-settings.js';
import { DescribeOrderLinesUseCase } from './describe-order-lines.use-case.js';
import { ListOrdersUseCase } from './list-orders.use-case.js';

const SETTINGS: OrderSettings = {
  ...{ maxPairsPerCustomer: 2, settleWaitMs: 5000, settlePollMs: 100 },
  ...{ reservingTimeoutSeconds: 120, cartMaxLines: 10, cartMaxUnits: 10, cartTtlSeconds: 86400 },
  ...{ holdSeconds: 1800, webHoldPairsLimit: 200 },
};

function setup() {
  const reader = new InMemoryOrderDeskReader();
  const descriptions = new FakeLineDescriptions();
  const clock = new FakeClock(DESK_BASE);
  const useCase = new ListOrdersUseCase(
    reader,
    new DescribeOrderLinesUseCase(descriptions),
    SETTINGS,
    clock
  );
  const spies = {
    list: vi.spyOn(reader, 'list'),
    webHold: vi.spyOn(reader, 'webHold'),
    describe: vi.spyOn(descriptions, 'describe'),
  };
  return { reader, descriptions, clock, useCase, spies };
}
type World = ReturnType<typeof setup>;

const query = (change: Partial<ListOrdersQuery> = {}): ListOrdersQuery => ({
  ...{ group: null, q: null, delivery: null, page: null, onlyPaid: false },
  ...change,
});

// Siembra la descripción de toda variante que el lector tiene, como el catálogo la describiría.
async function describeSeeded(world: World): Promise<void> {
  const { rows } = await world.reader.list({
    ...{ group: 'all', onlyPaid: false, search: null, delivery: null, page: 1, pageSize: 100 },
  });
  for (const line of rows.flatMap((row) => row.lines)) {
    const names = { productName: 'Sandalia Mia', slug: 'sandalia-mia', size: '37', color: 'Beige' };
    world.descriptions.set({ ...names, variantId: line.variantId, photos: [] });
  }
  world.spies.list.mockClear();
  world.spies.describe.mockClear();
}

// Los campos con error de un 422 que lanza `execute`.
async function fieldsOf(world: World, change: Partial<ListOrdersQuery>): Promise<string[]> {
  const error = await world.useCase.execute(query(change)).catch((caught) => caught);
  expect(error).toBeInstanceOf(FieldValidationError);
  return (error as FieldValidationError).issues.map((issue) => issue.field);
}

function validationCases(): void {
  it('OD «Unknown group»: 422 en group', async () => {
    expect(await fieldsOf(setup(), { group: 'todos' })).toEqual(['group']);
  });

  it('una página que no es un entero de 1 o más da 422 en page', async () => {
    const world = setup();

    for (const page of ['0', 'dos', '-1', '1.5']) {
      expect(await fieldsOf(world, { page })).toEqual(['page']);
    }
  });
}

function validationStepCases(): void {
  it('OD «Unknown step»: 422 en delivery', async () => {
    const world = setup();

    for (const delivery of ['sent', 'returned', '', 'PENDING', 'OPEN', 'constructor']) {
      expect(await fieldsOf(world, { delivery })).toEqual(['delivery']);
    }
  });

  it('OD «Query too long»: 422 en q', async () => {
    expect(await fieldsOf(setup(), { q: 'a'.repeat(61) })).toEqual(['q']);
  });

  it('los campos inválidos salen juntos', async () => {
    const fields = await fieldsOf(setup(), {
      ...{ group: 'x', page: '0', q: 'a'.repeat(61), delivery: 'sent' },
    });

    expect(fields).toEqual(['group', 'page', 'q', 'delivery']);
  });
}

function filterCases(): void {
  it('sin grupo y sin búsqueda se pide awaiting; con búsqueda, all', async () => {
    const world = setup();

    await world.useCase.execute(query());
    await world.useCase.execute(query({ q: 'ana' }));

    const filters = world.spies.list.mock.calls.map(([filter]) => filter);
    expect(filters.map((filter) => filter.group)).toEqual(['awaiting', 'all']);
    expect(filters.map((filter) => filter.pageSize)).toEqual([20, 20]);
  });

  it('los cinco pasos de la ruta llegan al lector como PENDING, PREPARED, DELIVERED, OPEN y CLOSED', async () => {
    const world = setup();

    for (const delivery of ['pending', 'prepared', 'delivered', 'open', 'closed']) {
      await world.useCase.execute(query({ delivery }));
    }
    await world.useCase.execute(query());

    const filters = world.spies.list.mock.calls.map(([filter]) => filter.delivery);
    expect(filters).toEqual(['PENDING', 'PREPARED', 'DELIVERED', 'OPEN', 'CLOSED', null]);
  });

  it('el grupo y la página pedidos llegan al lector', async () => {
    const world = setup();

    const result = await world.useCase.execute(query({ group: 'paid', page: '2' }));

    expect(world.spies.list.mock.calls[0]?.[0]).toMatchObject({ group: 'paid', page: 2 });
    expect(result).toMatchObject({ page: 2, pageSize: 20, total: 0, items: [] });
  });
}

// Un pedido WEB RESERVED de 1 par de «Sandalia Mia» con su reserva activa.
function seedReservedWebOrder(world: World) {
  const reservation = { status: 'ACTIVE' as const, expiresAt: at(30) };
  const line = { sku: 'SAN-37', productName: 'Sandalia Mia', units: 1, priceCents: 28000 };
  const lines = [{ ...line, status: 'ACTIVE' as const, reservation }];
  return world.reader.seed(deskOrder({ source: 'WEB', lines }));
}

function rowCases(): void {
  it('OD «Row of a reserved web order»: contacto, código, vencimiento y línea descrita', async () => {
    const world = setup();
    const { id, number } = seedReservedWebOrder(world);
    await describeSeeded(world);

    const { items } = await world.useCase.execute(query());

    const [item] = items;
    expect(item).toMatchObject({
      id,
      number,
      status: 'RESERVED',
      source: 'WEB',
      totalCents: 28000,
    });
    expect(item).toMatchObject({ code: 'A-0001', expiresAt: at(30), attentionReason: null });
    expect(item).toMatchObject({ paidAt: null, deliveryStatus: 'PENDING' });
    expect(item?.contact).toEqual({
      ...{ phone: '+59171234567', name: 'Ana', recipientName: null },
      ...{ deliveryAddress: null, city: null },
    });
    expect(item?.lines[0]).toMatchObject({ productName: 'Sandalia Mia', size: '37', units: 1 });
  });
}

function paidDeliveryCases(): void {
  it('OD «Row of a paid home delivery»: pago, paso y dirección de entrega', async () => {
    const world = setup();
    const paidAt = at(15);
    const address = 'Calle Sucre 123';
    world.reader.seed(deskOrder({ status: 'PAID', paidAt, deliveryAddress: address }));
    await describeSeeded(world);

    const { items } = await world.useCase.execute(query({ onlyPaid: true, delivery: 'pending' }));

    expect(items[0]).toMatchObject({ paidAt, deliveryStatus: 'PENDING', deliveryMode: 'DELIVERY' });
    expect(items[0]?.contact.deliveryAddress).toBe(address);
  });
}

function webHoldCases(): void {
  it('OD «Web hold in the list»: pares, pedidos y tope', async () => {
    const world = setup();
    const line = (units: number) => ({ ...deskOrder().lines[0]!, units });
    world.reader.seed(deskOrder({ source: 'WEB', lines: [line(1)], createdAt: at(1) }));
    world.reader.seed(deskOrder({ source: 'WEB', lines: [line(2)], createdAt: at(2) }));
    world.reader.seed(deskOrder({ source: 'WEB', status: 'PAID', lines: [line(1)] }));
    world.reader.seed(deskOrder({ source: 'STAFF', lines: [line(2)] }));

    const { webHold } = await world.useCase.execute(query());

    expect(webHold).toEqual({ pairs: 3, orders: 2, limit: 200 });
  });

  it('OD «Dispatch does not get the web hold»: onlyPaid da null y no llama a webHold()', async () => {
    const world = setup();

    const { webHold } = await world.useCase.execute(query({ onlyPaid: true }));

    expect(webHold).toBeNull();
    expect(world.spies.webHold).not.toHaveBeenCalled();
  });
}

function describeCases(): void {
  it('una página de 3 pedidos llama una sola vez al puerto de descripciones', async () => {
    const world = setup();
    for (const minute of [1, 2, 3]) world.reader.seed(deskOrder({ createdAt: at(minute) }));
    await describeSeeded(world);

    const { items } = await world.useCase.execute(query());

    expect(items).toHaveLength(3);
    expect(world.spies.describe).toHaveBeenCalledTimes(1);
  });
}

function deliveredRowCases(): void {
  it('OD «Row of a delivered order»: las horas de cada paso, la cita y la ciudad', async () => {
    const world = setup();
    const [paidAt, deliveredAt] = [at(15), at(30)];
    const steps = { deliveryStatus: 'DELIVERED' as const, preparedAt: at(20), sentAt: at(25) };
    const mode = { deliveryMode: 'TERMINAL' as const, deliveryCity: 'Cochabamba' };
    world.reader.seed(deskOrder({ status: 'PAID', paidAt, deliveredAt, ...steps, ...mode }));
    await describeSeeded(world);

    const { items } = await world.useCase.execute(query({ delivery: 'closed' }));

    expect(items[0]).toMatchObject({ preparedAt: at(20), sentAt: at(25), deliveredAt: at(30) });
    expect(items[0]).toMatchObject({ returnedAt: null, pickupAt: null });
    expect(items[0]?.contact.city).toBe('Cochabamba');
  });
}

const due = (amountCents: number, openedAt: Date): DeskRefundSpec => ({
  ...{ status: 'DUE', amountCents, openedAt },
});

function refundGroupCases(): void {
  it('DK «Refund group»: refund es un grupo y llega al lector; la DUE más antigua primero', async () => {
    const world = setup();
    const newer = world.reader.seed(deskOrder({ status: 'PAID', refunds: [due(1000, at(60))] }));
    const older = world.reader.seed(
      deskOrder({ status: 'CANCELLED', createdAt: at(1), refunds: [due(2000, at(10))] })
    );
    await describeSeeded(world);

    const { items, total } = await world.useCase.execute(query({ group: 'refund' }));

    expect(world.spies.list.mock.calls[0]?.[0].group).toBe('refund');
    expect([items.map((item) => item.id), total]).toEqual([[older.id, newer.id], 2]);
  });
}

function refundsDueCases(): void {
  it('DK «Two refunds in one order»: refundsDue cuenta pedidos, en cualquier grupo', async () => {
    const world = setup();
    const refunds = [due(1000, at(0)), due(2000, at(1))];
    world.reader.seed(deskOrder({ status: 'PAID', refunds }));
    world.reader.seed(deskOrder({ status: 'PAID', createdAt: at(1), refunds: [due(3000, at(2))] }));

    const { refundsDue } = await world.useCase.execute(query({ group: 'awaiting' }));

    expect(refundsDue).toBe(2);
  });

  it('DK «Dispatch»: con onlyPaid, refundsDue es null y no se lee', async () => {
    const world = setup();
    const spy = vi.spyOn(world.reader, 'refundsDue');

    const { refundsDue } = await world.useCase.execute(query({ onlyPaid: true }));

    expect(refundsDue).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it('DK «Server time»: serverNow es la hora del servidor, para los tres roles', async () => {
    const world = setup();
    world.clock.advance(90_000);

    for (const onlyPaid of [false, true]) {
      const { serverNow } = await world.useCase.execute(query({ onlyPaid }));
      expect(serverNow).toEqual(new Date(DESK_BASE.getTime() + 90_000));
    }
  });
}

function refundDueCases(): void {
  it('DK «Row with money due»: 23000 desde la más antigua; sin DUE, null', async () => {
    const world = setup();
    const refunds = [due(20000, at(0)), due(3000, at(120))];
    world.reader.seed(deskOrder({ status: 'PAID', refunds }));
    const done: DeskRefundSpec = { ...due(5000, at(0)), status: 'DONE' };
    world.reader.seed(deskOrder({ status: 'PAID', createdAt: at(1), refunds: [done] }));
    await describeSeeded(world);

    const { items } = await world.useCase.execute(query({ group: 'paid' }));

    expect(items.map((item) => item.refundDue)).toEqual([null, { cents: 23000, since: at(0) }]);
  });

  it('DK «Row read by Dispatch»: un pedido pagado con una DUE trae refundDue null', async () => {
    const world = setup();
    world.reader.seed(deskOrder({ status: 'PAID', refunds: [due(20000, at(0))] }));
    await describeSeeded(world);

    const { items } = await world.useCase.execute(query({ onlyPaid: true }));

    expect(items).toHaveLength(1);
    expect(items[0]?.refundDue).toBeNull();
  });
}

describe('ListOrdersUseCase: devoluciones', () => {
  refundGroupCases();
  refundsDueCases();
  refundDueCases();
});

describe('ListOrdersUseCase', () => {
  deliveredRowCases();
  validationCases();
  validationStepCases();
  filterCases();
  rowCases();
  paidDeliveryCases();
  webHoldCases();
  describeCases();
});
