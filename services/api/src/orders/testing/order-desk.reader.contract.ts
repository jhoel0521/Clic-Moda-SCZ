import type { DeskSearch } from '../domain/desk-query.js';
import type {
  DeskDelivery,
  DeskFilter,
  DeskGroup,
  OrderDeskReader,
} from '../domain/order-desk.reader.port.js';
import type { RefundLine } from '../domain/entities/order-refund.js';
import type { SnapshotStatus } from '../domain/reservation-snapshot.js';
import type {
  AttentionReason,
  DeliveryMode,
  DeliveryStatus,
  LineStatus,
  OrderSource,
  OrderStatus,
} from '../domain/value-objects/order-values.js';
import type { RefundKind, RefundStatus } from '../domain/value-objects/refund-values.js';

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
  // El pago y el paso de entrega. Un paso avanzado lleva sus horas y personas; cada hora que la
  // prueba no fija vale la del pago o, sin pago, la de creación: `preparedAt` en todo paso salvo
  // `PENDING`, y `sentAt`, `deliveredAt` y `returnedAt` solo en su propio paso.
  paidAt?: Date;
  deliveryStatus?: DeliveryStatus;
  preparedAt?: Date;
  sentAt?: Date;
  deliveredAt?: Date;
  returnedAt?: Date;
  // La cita del recojo (solo con `PICKUP`) y la ciudad del envío (obligatoria con `TERMINAL`, y solo
  // con ella).
  pickupAt?: Date;
  deliveryCity?: string;
  deliveryAddress?: string;
  lines: DeskLineSpec[];
  // Sus devoluciones, numeradas desde 1 en este orden (order-refunds D3).
  refunds?: DeskRefundSpec[];
}

// Una devolución sembrada en un pedido: sin `kind`, `EXTRA`. Las líneas de una `PAIRS` son las del
// pedido. Con SQL, lo que no se fija lo completa `insertRefund` de `test/orders/orders-sql.ts`.
export interface DeskRefundSpec {
  kind?: RefundKind;
  status: RefundStatus;
  amountCents: number;
  openedAt: Date;
  lines?: RefundLine[];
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

const listAll = { onlyPaid: false, search: null, delivery: null, page: 1, pageSize: 20 };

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
}

// Un pedido `PAID` de recojo en un paso de entrega; cada prueba fija sus horas.
const paidIn = (deliveryStatus: DeliveryStatus, over: Partial<DeskOrderSpec> = {}): DeskOrderSpec =>
  deskOrder({ status: 'PAID', deliveryMode: 'PICKUP', deliveryStatus, ...over });

// Un pedido `PAID` por terminal a Cochabamba: es la modalidad que admite todos los pasos.
const terminalIn = (
  deliveryStatus: DeliveryStatus,
  over: Partial<DeskOrderSpec> = {}
): DeskOrderSpec =>
  deskOrder({
    status: 'PAID',
    deliveryMode: 'TERMINAL',
    deliveryCity: 'Cochabamba',
    deliveryStatus,
    ...over,
  });

const listDelivery = (
  reader: OrderDeskReader,
  delivery: DeskDelivery,
  over: Partial<DeskFilter> = {}
) => reader.list({ ...listAll, group: 'all', delivery, ...over });

function deliveryOrderCases(make: Factory): void {
  it('OD «Orders to prepare, oldest first»: del pago más antiguo al más nuevo', async () => {
    const { reader, seed } = await make();
    const late = await seed(paidIn('PENDING', { createdAt: at(0), paidAt: at(120) }));
    const early = await seed(paidIn('PENDING', { createdAt: at(1), paidAt: at(0) }));
    const middle = await seed(paidIn('PENDING', { createdAt: at(2), paidAt: at(60) }));
    await seed(paidIn('PREPARED', { paidAt: at(30) }));
    await seed(deskOrder({ status: 'RESERVED', createdAt: at(3) }));

    const { rows, total } = await listDelivery(reader, 'PENDING');

    expect(rows.map((r) => r.number)).toEqual([early.number, middle.number, late.number]);
    expect(total).toBe(3);
  });

  it('con el mismo pago, el número menor va primero en por preparar y en preparados', async () => {
    const { reader, seed } = await make();
    for (const number of [8, 3, 5]) await seed(paidIn('PREPARED', { number, paidAt: at(10) }));

    const { rows } = await listDelivery(reader, 'PREPARED');

    expect(rows.map((r) => r.number)).toEqual([3, 5, 8]);
  });
}

function deliveryDeliveredCases(make: Factory): void {
  it('OD «Delivered, newest first»: de la entrega más nueva a la más antigua', async () => {
    const { reader, seed } = await make();
    const noon = await seed(paidIn('DELIVERED', { paidAt: at(0), deliveredAt: at(120) }));
    const evening = await seed(paidIn('DELIVERED', { paidAt: at(10), deliveredAt: at(360) }));
    const tied = await seed(paidIn('DELIVERED', { paidAt: at(20), deliveredAt: at(120) }));

    const { rows } = await listDelivery(reader, 'DELIVERED');

    expect(rows.map((r) => r.number)).toEqual([evening.number, tied.number, noon.number]);
  });
}

function deliveryScopeCases(make: Factory): void {
  it('OD «Group is ignored»: con el paso pedido, el grupo no cuenta', async () => {
    const { reader, seed } = await make();
    await seed(paidIn('PREPARED', { paidAt: at(10) }));
    await seed(paidIn('PENDING', { paidAt: at(20) }));
    await seed(deskOrder({ status: 'RESERVED', createdAt: at(30) }));

    const { rows } = await listDelivery(reader, 'PREPARED', { group: 'awaiting' });

    expect(rows.map((r) => [r.status, r.deliveryStatus])).toEqual([['PAID', 'PREPARED']]);
  });

  it('OD «Step and search together»: solo el pedido por preparar de Ana', async () => {
    const { reader, seed } = await make();
    const zoe = { phone: '+59170000002', name: 'Zoe' };
    const target = await seed(paidIn('PENDING', { paidAt: at(10) }));
    await seed(paidIn('PREPARED', { paidAt: at(11) }));
    await seed(paidIn('PENDING', { paidAt: at(12), customer: zoe }));

    const search: DeskSearch = { kind: 'text', text: 'Ana' };
    const { rows, total } = await listDelivery(reader, 'PENDING', { search });

    expect([rows.map((r) => r.number), total]).toEqual([[target.number], 1]);
  });
}

function deliveryPageCases(make: Factory): void {
  it('la página y el total cuentan solo los pedidos del paso', async () => {
    const { reader, seed } = await make();
    for (let n = 0; n < 25; n++) await seed(paidIn('PENDING', { paidAt: at(n) }));
    await seed(paidIn('PREPARED', { paidAt: at(99) }));

    const { rows, total } = await listDelivery(reader, 'PENDING', { page: 2 });

    expect([rows.length, total]).toEqual([5, 25]);
    expect(rows.map((r) => r.paidAt)).toEqual([20, 21, 22, 23, 24].map(at));
  });
}

function deliveryRowCases(make: Factory): void {
  it('OD «Row of a paid home delivery»: pago, paso y dirección de entrega', async () => {
    const { reader, seed } = await make();
    const address = 'Calle Sucre 123';
    const base = { status: 'PAID' as const, deliveryMode: 'DELIVERY' as const };
    await seed(deskOrder({ ...base, paidAt: at(15), deliveryAddress: address }));

    const { rows } = await listGroup(reader, 'paid');

    expect(rows[0]).toMatchObject({ paidAt: at(15), deliveryStatus: 'PENDING' });
    expect(rows[0]).toMatchObject({ deliveryMode: 'DELIVERY', deliveryAddress: address });
  });
}

function deliveryEmptyRowCases(make: Factory): void {
  it('un pedido sin pago ni entrega trae paidAt, dirección nulos y el paso por preparar', async () => {
    const { reader, seed } = await make();
    await seed(deskOrder());

    const { rows } = await listGroup(reader, 'all');

    expect(rows[0]).toMatchObject({
      paidAt: null,
      deliveryStatus: 'PENDING',
      deliveryAddress: null,
    });
  });

  it('Despacho pide un paso y recibe solo pagados', async () => {
    const { reader, seed } = await make();
    await seed(paidIn('PENDING', { paidAt: at(1) }));
    await seed(deskOrder({ status: 'RESERVED', createdAt: at(2) }));

    const { rows } = await listDelivery(reader, 'PENDING', { onlyPaid: true });

    expect(rows.map((r) => r.status)).toEqual(['PAID']);
  });
}

function deliveryOpenCases(make: Factory): void {
  it('DK «Open orders»: los tres pasos que faltan, el pagado hace más tiempo primero', async () => {
    const { reader, seed } = await make();
    const sent = await seed(terminalIn('SENT', { paidAt: at(0) }));
    const prepared = await seed(paidIn('PREPARED', { paidAt: at(10) }));
    const pending = await seed(paidIn('PENDING', { paidAt: at(20) }));
    await seed(paidIn('DELIVERED', { paidAt: at(1), deliveredAt: at(50) }));
    await seed(terminalIn('RETURNED', { paidAt: at(2), returnedAt: at(60) }));
    await seed(deskOrder({ status: 'RESERVED', createdAt: at(3) }));

    const { rows, total } = await listDelivery(reader, 'OPEN');

    expect(rows.map((r) => r.number)).toEqual([sent.number, prepared.number, pending.number]);
    expect(total).toBe(3);
  });

  it('con el mismo pago, el número menor va primero entre los abiertos', async () => {
    const { reader, seed } = await make();
    for (const number of [8, 3, 5]) await seed(paidIn('PENDING', { number, paidAt: at(10) }));

    const { rows } = await listDelivery(reader, 'OPEN');

    expect(rows.map((r) => r.number)).toEqual([3, 5, 8]);
  });
}

function deliveryClosedCases(make: Factory): void {
  it('DK «Closed orders»: el cierre más nuevo primero, entregado o devuelto', async () => {
    const { reader, seed } = await make();
    const delivered = await seed(paidIn('DELIVERED', { paidAt: at(0), deliveredAt: at(120) }));
    const returned = await seed(terminalIn('RETURNED', { paidAt: at(5), returnedAt: at(180) }));
    const older = await seed(terminalIn('RETURNED', { paidAt: at(9), returnedAt: at(60) }));
    await seed(terminalIn('SENT', { paidAt: at(1) }));
    await seed(deskOrder({ status: 'RESERVED', createdAt: at(3) }));

    const { rows, total } = await listDelivery(reader, 'CLOSED');

    const numbers = [returned.number, delivered.number, older.number];
    expect([rows.map((r) => r.number), total]).toEqual([numbers, 3]);
  });

  it('con el mismo cierre, el número mayor va primero', async () => {
    const { reader, seed } = await make();
    const closing = { paidAt: at(0), deliveredAt: at(30) };
    for (const number of [4, 9, 6]) await seed(paidIn('DELIVERED', { number, ...closing }));

    const { rows } = await listDelivery(reader, 'CLOSED');

    expect(rows.map((r) => r.number)).toEqual([9, 6, 4]);
  });
}

function deliveryReturnedCases(make: Factory): void {
  it('el cierre con devolución no tiene hora de entrega y trae la del cierre', async () => {
    const { reader, seed } = await make();
    await seed(terminalIn('RETURNED', { paidAt: at(0), returnedAt: at(90) }));

    const { rows } = await listDelivery(reader, 'CLOSED');

    expect(rows[0]).toMatchObject({ deliveredAt: null, returnedAt: at(90) });
  });
}

function deliveryTimesCases(make: Factory): void {
  it('OD «Row of a delivered order»: la hora de cada paso, la cita y la ciudad', async () => {
    const { reader, seed } = await make();
    const hours = { paidAt: at(0), preparedAt: at(10), sentAt: at(20), deliveredAt: at(30) };
    await seed(terminalIn('DELIVERED', hours));

    const { rows } = await listGroup(reader, 'paid');

    expect(rows[0]).toMatchObject({ ...hours, returnedAt: null, deliveryCity: 'Cochabamba' });
    expect(rows[0]).toMatchObject({ pickupAt: null, deliveryAddress: null });
  });

  it('un recojo con cita trae la cita y no trae ciudad', async () => {
    const { reader, seed } = await make();
    await seed(paidIn('PREPARED', { paidAt: at(0), pickupAt: at(240) }));

    const { rows } = await listGroup(reader, 'paid');

    expect(rows[0]).toMatchObject({ pickupAt: at(240), deliveryCity: null, sentAt: null });
  });
}

function deliveryCases(make: Factory): void {
  deliveryOpenCases(make);
  deliveryClosedCases(make);
  deliveryReturnedCases(make);
  deliveryTimesCases(make);
  deliveryOrderCases(make);
  deliveryDeliveredCases(make);
  deliveryScopeCases(make);
  deliveryPageCases(make);
  deliveryRowCases(make);
  deliveryEmptyRowCases(make);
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

const text = (value: string): DeskSearch => ({ kind: 'text', text: value });
const phone = (digits: string): DeskSearch => ({ kind: 'phone', digits });
const code = (number: number): DeskSearch => ({ kind: 'code', number });

// Los números de los pedidos que trae una búsqueda, del más nuevo al más viejo.
async function found(
  reader: OrderDeskReader,
  search: DeskSearch,
  over: { group?: DeskGroup; onlyPaid?: boolean } = {}
): Promise<number[]> {
  const { group = 'all', onlyPaid = false } = over;
  const result = await reader.list({ ...listAll, group, onlyPaid, search });
  expect(result.total).toBe(result.rows.length);
  return result.rows.map((row) => row.number);
}

const line = (sku: string, productName = 'Zapato'): DeskLineSpec => ({
  ...LINE,
  sku,
  productName,
});

function codeSearchCases(make: Factory): void {
  it('un código escrito a la ligera trae solo ese pedido', async () => {
    const { reader, seed } = await make();
    await seed(deskOrder({ number: 12 }));
    await seed(deskOrder({ number: 13, createdAt: at(1) }));

    expect(await found(reader, code(12))).toEqual([12]);
  });

  it('un número corto es texto: trae solo la línea con ese SKU', async () => {
    const { reader, seed } = await make();
    await seed(deskOrder({ number: 38, lines: [line('ZAP-1')] }));
    await seed(deskOrder({ number: 39, createdAt: at(1), lines: [line('BOT-38')] }));

    expect(await found(reader, text('38'))).toEqual([39]);
  });
}

function phoneSearchCases(make: Factory): void {
  it('los últimos dígitos y el teléfono con el código del país traen a la clienta', async () => {
    const { reader, seed } = await make();
    await seed(deskOrder({ number: 1 }));
    await seed(deskOrder({ number: 2, createdAt: at(1) }));
    await seed(
      deskOrder({ number: 3, createdAt: at(2), customer: { phone: '+59170000001', name: null } })
    );

    expect(await found(reader, phone('34567'))).toEqual([2, 1]);
    expect(await found(reader, phone('59171234567'))).toEqual([2, 1]);
  });
}

function textSearchCases(make: Factory): void {
  it('quien solo recuerda el producto lo encuentra sin distinguir mayúsculas', async () => {
    const { reader, seed } = await make();
    await seed(deskOrder({ number: 1, lines: [line('SAN-37', 'Sandalia Mia')] }));
    await seed(deskOrder({ number: 2, createdAt: at(1), lines: [line('BOT-38', 'Bota Sol')] }));

    expect(await found(reader, text('SANDALIA'))).toEqual([1]);
  });

  it('por nombre: la clienta y quien recibe', async () => {
    const { reader, seed } = await make();
    await seed(deskOrder({ number: 1, customer: { phone: '+59171111111', name: 'Anita Paz' } }));
    await seed(deskOrder({ number: 2, createdAt: at(1), recipientName: 'ANITA' }));
    await seed(deskOrder({ number: 3, createdAt: at(2), recipientName: 'Lucía' }));

    expect(await found(reader, text('anita'))).toEqual([2, 1]);
  });
}

function skuSearchCases(make: Factory): void {
  it('un SKU no es un código: se busca como texto dentro del SKU', async () => {
    const { reader, seed } = await make();
    await seed(deskOrder({ number: 1, lines: [line('BOT-38-NEG')] }));
    await seed(deskOrder({ number: 2, createdAt: at(1), lines: [line('BOT-39')] }));

    expect(await found(reader, text('BOT-38'))).toEqual([1]);
  });

  it('los comodines se buscan como texto', async () => {
    const { reader, seed } = await make();
    await seed(deskOrder({ number: 1, lines: [line('SKU-1', 'Sandalia 50% off')] }));
    await seed(deskOrder({ number: 2, createdAt: at(1), lines: [line('SKU-2', 'Sandalia 500')] }));
    await seed(deskOrder({ number: 3, createdAt: at(2), lines: [line('SKU_3', 'Sandalia')] }));

    expect(await found(reader, text('50%'))).toEqual([1]);
    expect(await found(reader, text('SKU_'))).toEqual([3]);
  });
}

function searchScopeCases(make: Factory): void {
  it('un pedido pagado se encuentra desde el grupo de todos', async () => {
    const { reader, seed } = await make();
    await seed(deskOrder({ number: 5, status: 'PAID' }));

    expect(await found(reader, code(5), { group: 'all' })).toEqual([5]);
  });

  it('dentro de un grupo solo busca en ese grupo', async () => {
    const { reader, seed } = await make();
    await seed(deskOrder({ number: 5, status: 'PAID' }));

    expect(await found(reader, code(5), { group: 'awaiting' })).toEqual([]);
  });

  it('Despacho solo encuentra pedidos pagados', async () => {
    const { reader, seed } = await make();
    await seed(deskOrder({ number: 5, status: 'RESERVED' }));
    await seed(deskOrder({ number: 6, status: 'PAID', createdAt: at(1) }));

    expect(await found(reader, code(5), { onlyPaid: true })).toEqual([]);
    expect(await found(reader, text('Sandalia'), { onlyPaid: true })).toEqual([6]);
  });
}

function searchCases(make: Factory): void {
  codeSearchCases(make);
  phoneSearchCases(make);
  textSearchCases(make);
  skuSearchCases(make);
  searchScopeCases(make);
}

const DAY = 24 * 60;

const due = (amountCents: number, openedAt: Date, kind?: RefundKind): DeskRefundSpec => ({
  kind,
  status: 'DUE',
  amountCents,
  openedAt,
});

// Un `RETURNED` con una devolución `DUE` de ayer, un `CANCELLED` con una de hace 3 días, un
// `DELIVERED` con una `DONE` y uno por preparar con una `VOID`. «Hoy» es `at(4 * DAY)`.
async function seedRefundGroup(world: DeskWorld) {
  const yesterday = [due(28000, at(3 * DAY), 'RETURN')];
  const returned = await world.seed(
    paidIn('RETURNED', { paidAt: at(0), returnedAt: at(3 * DAY), refunds: yesterday })
  );
  const cancelled = await world.seed(
    deskOrder({
      ...{ status: 'CANCELLED', createdAt: at(1), attentionReason: 'CANCELLED_WITH_PAYMENT' },
      ...{ paymentClaimedAt: at(2), refunds: [due(28000, at(DAY), 'UNUSED')] },
    })
  );
  const done: DeskRefundSpec = { ...due(28000, at(2 * DAY)), status: 'DONE' };
  await world.seed(paidIn('DELIVERED', { paidAt: at(2), deliveredAt: at(DAY), refunds: [done] }));
  await world.seed(paidIn('PENDING', { paidAt: at(3), refunds: [{ ...done, status: 'VOID' }] }));
  return { returned, cancelled };
}

function refundGroupCases(make: Factory): void {
  it('DK «Refund group»: la devolución DUE más antigua primero, sin las DONE ni las VOID', async () => {
    const world = await make();
    const { returned, cancelled } = await seedRefundGroup(world);

    const { rows, total } = await listGroup(world.reader, 'refund');

    expect([rows.map((r) => r.number), total]).toEqual([[cancelled.number, returned.number], 2]);
  });

  it('con la misma hora, el número menor va primero', async () => {
    const world = await make();
    for (const number of [8, 3, 5]) {
      await world.seed(deskOrder({ number, status: 'PAID', refunds: [due(1000, at(10))] }));
    }

    expect((await listGroup(world.reader, 'refund')).rows.map((r) => r.number)).toEqual([3, 5, 8]);
  });

  it('Despacho pide el grupo de devoluciones y recibe los pagados, del más nuevo al más viejo', async () => {
    const world = await make();
    await world.seed(deskOrder({ status: 'PAID', createdAt: at(1), refunds: [due(1000, at(5))] }));
    await world.seed(deskOrder({ status: 'PAID', createdAt: at(2) }));
    await world.seed(deskOrder({ status: 'CANCELLED', refunds: [due(1000, at(3), 'UNUSED')] }));

    const { rows } = await listGroup(world.reader, 'refund', true);

    expect(rows.map((r) => r.createdAt)).toEqual([at(2), at(1)]);
  });
}

function refundDueCases(make: Factory): void {
  it('DK «Row with money due»: 20000 y 3000 suman 23000 desde las 10:00', async () => {
    const { reader, seed } = await make();
    await seed(deskOrder({ status: 'PAID', refunds: [due(20000, at(0)), due(3000, at(120))] }));

    const { rows } = await listGroup(reader, 'all');

    expect(rows[0]?.refundDue).toEqual({ cents: 23000, since: at(0) });
  });

  it('DK «Row without money due»: con la única devolución DONE, null', async () => {
    const { reader, seed } = await make();
    const done: DeskRefundSpec = { ...due(20000, at(0)), status: 'DONE' };
    await seed(deskOrder({ status: 'PAID', refunds: [done] }));
    await seed(deskOrder({ status: 'PAID', createdAt: at(1) }));

    const { rows } = await listGroup(reader, 'all');

    expect(rows.map((r) => r.refundDue)).toEqual([null, null]);
  });

  it('un pedido de dos líneas con dos devoluciones trae cada línea una sola vez', async () => {
    const { reader, seed } = await make();
    const lines = [LINE, { ...LINE, sku: 'BOT-38' }];
    await seed(deskOrder({ status: 'PAID', lines, refunds: [due(1000, at(0)), due(2000, at(1))] }));

    const [row] = (await listGroup(reader, 'refund')).rows;

    expect(row?.lines.map((l) => l.lineNo)).toEqual([1, 2]);
    expect([row?.totalCents, row?.refundDue?.cents]).toEqual([56000, 3000]);
  });
}

function refundsDueCases(make: Factory): void {
  it('DK «Two refunds in one order»: dos pedidos deben, sin importar el grupo', async () => {
    const { reader, seed } = await make();
    await seed(deskOrder({ status: 'PAID', refunds: [due(1000, at(0)), due(2000, at(1))] }));
    await seed(deskOrder({ status: 'PAID', createdAt: at(1), refunds: [due(3000, at(2))] }));
    const done: DeskRefundSpec = { ...due(4000, at(3)), status: 'DONE' };
    await seed(deskOrder({ status: 'PAID', createdAt: at(2), refunds: [done] }));
    await seed(deskOrder({ createdAt: at(3) }));

    expect(await reader.refundsDue()).toBe(2);
    expect((await listGroup(reader, 'awaiting')).total).toBe(1);
  });

  it('sin devoluciones DUE, cero', async () => {
    const { reader, seed } = await make();
    await seed(deskOrder());

    expect(await reader.refundsDue()).toBe(0);
  });
}

function refundCases(make: Factory): void {
  refundGroupCases(make);
  refundDueCases(make);
  refundsDueCases(make);
}

// Contrato del puerto OrderDeskReader: lo cumplen el fake y `SqlOrderDeskReader` con Postgres.
export function orderDeskReaderContract(label: string, make: Factory): void {
  describe(`OrderDeskReader (${label})`, () => {
    orderDeskRowCases(make);
    searchCases(make);
  });
}

// Los casos de filas, grupos, páginas y volumen, sin la búsqueda.
export function orderDeskRowCases(make: Factory): void {
  seedCases(make);
  expiryCases(make);
  groupCases(make);
  dispatchCases(make);
  orderCases(make);
  pageCases(make);
  deliveryCases(make);
  webHoldCases(make);
  refundCases(make);
}
