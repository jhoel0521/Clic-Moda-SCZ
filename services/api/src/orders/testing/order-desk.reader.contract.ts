import type { DeskGroup, OrderDeskReader } from '../domain/order-desk.reader.port.js';
import type { SnapshotStatus } from '../domain/reservation-snapshot.js';
import type {
  AttentionReason,
  DeliveryMode,
  LineStatus,
  OrderSource,
  OrderStatus,
} from '../domain/value-objects/order-values.js';

export interface DeskLineSpec {
  sku: string;
  productName: string;
  units: number;
  priceCents: number;
  status: LineStatus;
  reservation?: { status: SnapshotStatus; expiresAt: Date };
}

// El pedido que la prueba siembra; `number` crece solo si no llega.
export interface DeskOrderSpec {
  number?: number;
  status: OrderStatus;
  source: OrderSource;
  deliveryMode?: DeliveryMode;
  createdAt: Date;
  customer: { phone: string; name: string | null };
  recipientName: string | null;
  attentionReason?: AttentionReason;
  paymentClaimedAt?: Date;
  lines: DeskLineSpec[];
}

// El mundo del contrato: el lector y la forma de sembrar un pedido; devuelve su id y su número.
export interface DeskWorld {
  reader: OrderDeskReader;
  seed(input: DeskOrderSpec): Promise<{ id: string; number: number }>;
}
type Factory = () => Promise<DeskWorld> | DeskWorld;

export const DESK_BASE = new Date('2026-12-02T10:00:00.000Z');
const MINUTE = 60_000;

// Un instante `minutes` minutos después de la base: cada pedido nace en su propio minuto.
export const at = (minutes: number): Date => new Date(DESK_BASE.getTime() + minutes * MINUTE);

const LINE: DeskLineSpec = {
  sku: 'SAN-37',
  productName: 'Sandalia Mia',
  units: 1,
  priceCents: 28000,
  status: 'ACTIVE',
};

// Un pedido `RESERVED` de una línea de una clienta; cada prueba cambia lo que le importa.
export function deskOrder(over: Partial<DeskOrderSpec> = {}): DeskOrderSpec {
  return {
    status: 'RESERVED',
    source: 'STAFF',
    createdAt: DESK_BASE,
    customer: { phone: '+59171234567', name: 'Ana' },
    recipientName: null,
    lines: [LINE],
    ...over,
  };
}

const listAll = { onlyPaid: false, search: null, page: 1, pageSize: 20 };

export async function listGroup(reader: OrderDeskReader, group: DeskGroup, onlyPaid = false) {
  return reader.list({ ...listAll, group, onlyPaid });
}

const FULL_EXPIRES = at(30);
const FULL_CLAIMED = at(5);

// Un pedido con todos los campos de la fila: dos líneas, una con reserva activa.
function fullOrder(): DeskOrderSpec {
  const reservation = { status: 'ACTIVE' as const, expiresAt: FULL_EXPIRES };
  return deskOrder({
    source: 'WEB',
    deliveryMode: 'PICKUP',
    recipientName: 'Lucía',
    attentionReason: 'PAYMENT_TO_CONFIRM',
    paymentClaimedAt: FULL_CLAIMED,
    lines: [
      { ...LINE, units: 2, reservation },
      { ...LINE, sku: 'BOT-38' },
    ],
  });
}

const FULL_ROW = {
  status: 'RESERVED',
  source: 'WEB',
  deliveryMode: 'PICKUP',
  totalCents: 84000,
  createdAt: DESK_BASE,
  expiresAt: FULL_EXPIRES,
  attentionReason: 'PAYMENT_TO_CONFIRM',
  paymentClaimedAt: FULL_CLAIMED,
  customerPhone: '+59171234567',
  customerName: 'Ana',
  recipientName: 'Lucía',
};

function seedCases(make: Factory): void {
  it('siembra y lee un pedido con todos los campos de la fila', async () => {
    const { reader, seed } = await make();
    const { id, number } = await seed(fullOrder());
    const { rows, total } = await listGroup(reader, 'all');

    expect(total).toBe(1);
    expect(rows[0]).toMatchObject({ id, number, ...FULL_ROW });
  });

  it('las líneas traen su número, su SKU, unidades, precio y estado', async () => {
    const { reader, seed } = await make();
    await seed(deskOrder({ lines: [LINE, { ...LINE, sku: 'BOT-38', units: 2, status: 'SOLD' }] }));
    const { rows } = await listGroup(reader, 'all');

    expect(rows[0]?.lines.map((l) => [l.lineNo, l.sku, l.units, l.priceCents, l.status])).toEqual([
      [1, 'SAN-37', 1, 28000, 'ACTIVE'],
      [2, 'BOT-38', 2, 28000, 'SOLD'],
    ]);
  });
}

function expiryCases(make: Factory): void {
  it('el vencimiento es el menor de las reservas activas', async () => {
    const { reader, seed } = await make();
    const reserved = (minutes: number, status: SnapshotStatus = 'ACTIVE') => ({
      ...LINE,
      sku: `SKU-${minutes}`,
      reservation: { status, expiresAt: at(minutes) },
    });
    await seed(deskOrder({ lines: [reserved(50), reserved(20), reserved(5, 'RELEASED')] }));

    expect((await listGroup(reader, 'all')).rows[0]?.expiresAt).toEqual(at(20));
  });

  it('sin reservas activas el vencimiento es nulo', async () => {
    const { reader, seed } = await make();
    await seed(deskOrder({ status: 'PAID', lines: [{ ...LINE, status: 'SOLD' }] }));

    expect((await listGroup(reader, 'all')).rows[0]?.expiresAt).toBeNull();
  });
}

async function seedStatuses(world: DeskWorld, statuses: OrderStatus[]): Promise<void> {
  for (const [index, status] of statuses.entries()) {
    await world.seed(deskOrder({ status, createdAt: at(index) }));
  }
}

function groupCases(make: Factory): void {
  it('el grupo por defecto espera el pago: del más nuevo al más viejo', async () => {
    const world = await make();
    await seedStatuses(world, ['RESERVED', 'PAID', 'CONFIRMING', 'EXPIRED']);
    const { rows, total } = await listGroup(world.reader, 'awaiting');

    expect([rows.map((r) => r.status), total]).toEqual([['CONFIRMING', 'RESERVED'], 2]);
  });

  it('el grupo de atención trae los que tienen motivo, en cualquier estado', async () => {
    const world = await make();
    await world.seed(deskOrder({ status: 'EXPIRED', attentionReason: 'EXPIRED_WITH_PAYMENT' }));
    await world.seed(deskOrder({ status: 'RESERVED', createdAt: at(1) }));
    await world.seed(deskOrder({ attentionReason: 'PAYMENT_TO_CONFIRM', createdAt: at(2) }));
    const { rows } = await listGroup(world.reader, 'attention');

    expect(rows.map((r) => r.status)).toEqual(['RESERVED', 'EXPIRED']);
  });

  it('el grupo de pagados y el de todos', async () => {
    const world = await make();
    await seedStatuses(world, ['PAID', 'CANCELLED', 'REJECTED', 'PAID']);

    expect((await listGroup(world.reader, 'paid')).total).toBe(2);
    expect((await listGroup(world.reader, 'all')).total).toBe(4);
  });
}

function dispatchCases(make: Factory): void {
  it('Despacho pide el grupo de espera y recibe solo los pagados', async () => {
    const world = await make();
    await seedStatuses(world, ['RESERVED', 'PAID']);
    const { rows } = await listGroup(world.reader, 'awaiting', true);

    expect(rows.map((r) => r.status)).toEqual(['PAID']);
  });

  it('Despacho pide el grupo de atención y recibe solo el pagado', async () => {
    const world = await make();
    await world.seed(deskOrder({ status: 'PAID', createdAt: at(1) }));
    await world.seed(deskOrder({ status: 'EXPIRED', attentionReason: 'EXPIRED_WITH_PAYMENT' }));
    const { rows, total } = await listGroup(world.reader, 'attention', true);

    expect([rows.map((r) => r.status), total]).toEqual([['PAID'], 1]);
  });
}

function orderCases(make: Factory): void {
  it('con la misma fecha, el número mayor va primero', async () => {
    const world = await make();
    for (const number of [3, 9, 5]) await world.seed(deskOrder({ number }));
    const { rows } = await listGroup(world.reader, 'all');

    expect(rows.map((r) => r.number)).toEqual([9, 5, 3]);
  });

  it('el más nuevo va primero', async () => {
    const world = await make();
    for (const minutes of [2, 9, 5]) await world.seed(deskOrder({ createdAt: at(minutes) }));
    const { rows } = await listGroup(world.reader, 'all');

    expect(rows.map((r) => r.createdAt)).toEqual([at(9), at(5), at(2)]);
  });
}

function pageCases(make: Factory): void {
  it('la segunda página trae los 5 más viejos y el total de 25', async () => {
    const world = await make();
    await seedStatuses(
      world,
      Array.from({ length: 25 }, () => 'PAID' as const)
    );
    const { rows, total } = await world.reader.list({ ...listAll, group: 'paid', page: 2 });

    expect([rows.length, total]).toEqual([5, 25]);
    expect(rows.map((r) => r.createdAt)).toEqual([4, 3, 2, 1, 0].map(at));
  });

  it('una página más allá del final viene vacía con el total', async () => {
    const world = await make();
    await seedStatuses(world, ['PAID', 'PAID']);
    const { rows, total } = await world.reader.list({ ...listAll, group: 'all', page: 3 });

    expect([rows.length, total]).toEqual([0, 2]);
  });
}

function webHoldCases(make: Factory): void {
  it('el volumen cuenta los pares y los pedidos WEB que esperan el pago', async () => {
    const { reader, seed } = await make();
    const lines = (units: number): DeskLineSpec[] => [{ ...LINE, units }];
    await seed(deskOrder({ source: 'WEB', lines: lines(1) }));
    await seed(deskOrder({ source: 'WEB', status: 'RESERVING', lines: lines(2) }));
    await seed(deskOrder({ source: 'WEB', status: 'PAID', lines: lines(1) }));
    await seed(deskOrder({ source: 'STAFF', lines: lines(2) }));

    expect(await reader.webHold()).toEqual({ pairs: 3, orders: 2 });
  });

  it('sin pedidos WEB el volumen es cero', async () => {
    const { reader } = await make();

    expect(await reader.webHold()).toEqual({ pairs: 0, orders: 0 });
  });
}

// Contrato del puerto OrderDeskReader: lo cumplen el fake y `SqlOrderDeskReader` con Postgres.
export function orderDeskReaderContract(label: string, make: Factory): void {
  describe(`OrderDeskReader (${label})`, () => {
    seedCases(make);
    expiryCases(make);
    groupCases(make);
    dispatchCases(make);
    orderCases(make);
    pageCases(make);
    webHoldCases(make);
  });
}
