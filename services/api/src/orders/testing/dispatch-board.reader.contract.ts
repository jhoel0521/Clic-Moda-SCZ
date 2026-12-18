import type { DispatchBoardReader } from '../domain/dispatch-board.reader.port.js';
import type { DeliveryStatus, ProblemKind } from '../domain/value-objects/order-values.js';
import type { RefundStatus } from '../domain/value-objects/refund-values.js';
import {
  at,
  deskOrder,
  type DeskLineSpec,
  type DeskOrderSpec,
  type DeskRefundSpec,
} from './order-desk.reader.contract.js';

// El pedido que la prueba siembra: el mismo de la lista, más lo que solo lee el tablero.
export interface BoardOrderSpec {
  order: DeskOrderSpec;
  // La nota del almacén.
  note?: string;
  // El problema abierto, con su hora.
  problem?: { kind: ProblemKind; note: string | null; at: Date };
}

// El mundo del contrato: el lector y la forma de sembrar un pedido; devuelve su id y su número.
export interface DispatchBoardWorld {
  reader: DispatchBoardReader;
  seed(input: BoardOrderSpec): Promise<{ id: string; number: number }>;
}
type Factory = () => Promise<DispatchBoardWorld> | DispatchBoardWorld;

const LINE: DeskLineSpec = {
  sku: 'SAN-37',
  productName: 'Sandalia Mia',
  units: 1,
  priceCents: 28000,
  status: 'SOLD',
};

// Un pedido `PAID` de recojo en un paso; cada prueba cambia lo que le importa.
const paidIn = (
  deliveryStatus: DeliveryStatus,
  over: Partial<DeskOrderSpec> = {}
): BoardOrderSpec => ({
  order: deskOrder({
    status: 'PAID',
    deliveryMode: 'PICKUP',
    deliveryStatus,
    lines: [LINE],
    ...over,
  }),
});

// Un pedido `PAID` por terminal a Cochabamba: admite todos los pasos.
const terminalIn = (
  deliveryStatus: DeliveryStatus,
  over: Partial<DeskOrderSpec> = {}
): BoardOrderSpec => ({
  order: deskOrder({
    status: 'PAID',
    deliveryMode: 'TERMINAL',
    deliveryCity: 'Cochabamba',
    deliveryStatus,
    lines: [LINE],
    ...over,
  }),
});

const numbersOf = async (reader: DispatchBoardReader, limit = 300): Promise<number[]> =>
  (await reader.open(limit)).map((row) => row.number);

function openCases(make: Factory): void {
  it('DB «Only open paid orders»: solo los PENDING, PREPARED y SENT pagados', async () => {
    const { reader, seed } = await make();
    const pending = await seed(paidIn('PENDING', { paidAt: at(10) }));
    const prepared = await seed(paidIn('PREPARED', { paidAt: at(11) }));
    const sent = await seed(terminalIn('SENT', { paidAt: at(12) }));
    await seed(paidIn('DELIVERED', { paidAt: at(13), deliveredAt: at(50) }));
    await seed(terminalIn('RETURNED', { paidAt: at(14), returnedAt: at(60) }));
    await seed({ order: deskOrder({ status: 'RESERVED', createdAt: at(15) }) });
    const lost = deskOrder({ status: 'CONFIRMING', attentionReason: 'SALE_NOT_APPLIED' });
    await seed({ order: lost });

    expect(await numbersOf(reader)).toEqual([sent.number, prepared.number, pending.number]);
  });

  it('sin pedidos abiertos trae una lista vacía', async () => {
    const { reader } = await make();

    expect(await reader.open(300)).toEqual([]);
  });
}

function limitCases(make: Factory): void {
  it('con más pedidos que el límite quedan los más recientes, el último pago primero', async () => {
    const { reader, seed } = await make();
    const numbers: number[] = [];
    for (const minutes of [3, 9, 1, 7, 5]) {
      numbers.push((await seed(paidIn('PENDING', { paidAt: at(minutes) }))).number);
    }
    const [, nine, , seven, five] = numbers;

    expect(await numbersOf(reader, 3)).toEqual([nine, seven, five]);
  });

  it('con el mismo pago, el número mayor va primero', async () => {
    const { reader, seed } = await make();
    for (const number of [3, 9, 5]) await seed(paidIn('PENDING', { number, paidAt: at(10) }));

    expect(await numbersOf(reader)).toEqual([9, 5, 3]);
  });

  it('un límite igual a la cantidad trae todos', async () => {
    const { reader, seed } = await make();
    for (const minutes of [1, 2, 3]) await seed(paidIn('PREPARED', { paidAt: at(minutes) }));

    expect(await numbersOf(reader, 3)).toHaveLength(3);
  });
}

function itemCases(make: Factory): void {
  it('DB «Each board item…»: trae sus horas, su contacto, su nota y su problema', async () => {
    const { reader, seed } = await make();
    const hours = { paidAt: at(0), preparedAt: at(10), sentAt: at(20) };
    const problem = { kind: 'NOT_RECEIVED' as const, note: null, at: at(30) };
    const { order } = terminalIn('SENT', { ...hours, recipientName: 'Lucía' });
    await seed({ order, note: 'va con A-0013', problem });

    const [row] = await reader.open(300);

    expect(row).toMatchObject({ ...hours, deliveryMode: 'TERMINAL', deliveryStatus: 'SENT' });
    expect(row).toMatchObject({ deliveryCity: 'Cochabamba', recipientName: 'Lucía', problem });
    expect(row).toMatchObject({ note: 'va con A-0013', customerName: 'Ana', pickupAt: null });
  });
}

function noteCases(make: Factory): void {
  it('un pedido sin nota ni problema los trae nulos, y el recojo trae su cita', async () => {
    const { reader, seed } = await make();
    await seed(paidIn('PREPARED', { paidAt: at(0), pickupAt: at(240) }));

    const [row] = await reader.open(300);

    expect(row).toMatchObject({ note: null, problem: null, pickupAt: at(240), sentAt: null });
  });

  it('a domicilio trae su dirección de entrega, y sin ella la trae nula', async () => {
    const { reader, seed } = await make();
    const home = { deliveryMode: 'DELIVERY' as const, paidAt: at(0) };
    await seed(paidIn('PENDING', { ...home, deliveryAddress: 'Calle Sucre 123' }));
    await seed(paidIn('PENDING', { ...home, paidAt: at(1) }));

    const rows = await reader.open(300);

    expect(rows.map((r) => r.deliveryAddress)).toEqual([null, 'Calle Sucre 123']);
  });
}

function linesCases(make: Factory): void {
  it('las líneas vienen en el orden de su número, con su SKU y sus unidades', async () => {
    const { reader, seed } = await make();
    const lines = [LINE, { ...LINE, sku: 'BOT-38', units: 2 }, { ...LINE, sku: 'BOT-39' }];
    await seed(paidIn('PENDING', { paidAt: at(0), lines }));

    const [row] = await reader.open(300);

    expect(row?.lines.map((l) => [l.lineNo, l.sku, l.units])).toEqual([
      [1, 'SAN-37', 1],
      [2, 'BOT-38', 2],
      [3, 'BOT-39', 1],
    ]);
    expect(row?.lines.every((l) => l.variantId.length > 0)).toBe(true);
  });

  it('cada pedido trae solo sus líneas', async () => {
    const { reader, seed } = await make();
    await seed(paidIn('PENDING', { paidAt: at(0), lines: [LINE, { ...LINE, sku: 'BOT-38' }] }));
    await seed(paidIn('PENDING', { paidAt: at(1), lines: [{ ...LINE, sku: 'BOT-40' }] }));

    const rows = await reader.open(300);

    expect(rows.map((r) => r.lines.map((l) => l.sku))).toEqual([['BOT-40'], ['SAN-37', 'BOT-38']]);
  });
}

// Una devolución `PAIRS` que aparta `units` pares de la línea `lineNo`.
const apart = (lineNo: number, units: number, status: RefundStatus = 'DUE'): DeskRefundSpec => ({
  kind: 'PAIRS',
  status,
  amountCents: units * LINE.priceCents,
  openedAt: at(5),
  lines: [{ lineNo, units, restock: false }],
});

const linesOf = async (reader: DispatchBoardReader) =>
  (await reader.open(300)).map((row) => row.lines.map((l) => [l.lineNo, l.sku, l.units]));

function outCases(make: Factory): void {
  it('DB «One of two pairs was taken out»: solo sale el par de la línea 1', async () => {
    const { reader, seed } = await make();
    const lines = [LINE, { ...LINE, sku: 'BOT-38' }];
    await seed(paidIn('PENDING', { paidAt: at(0), lines, refunds: [apart(2, 1)] }));

    expect(await linesOf(reader)).toEqual([[[1, 'SAN-37', 1]]]);
  });

  it('DB «One of two equal pairs»: la línea de 2 pares trae units 1', async () => {
    const { reader, seed } = await make();
    const lines = [{ ...LINE, units: 2 }];
    await seed(paidIn('PENDING', { paidAt: at(0), lines, refunds: [apart(1, 1)] }));

    expect(await linesOf(reader)).toEqual([[[1, 'SAN-37', 1]]]);
  });

  it('DB «Package to be opened again»: está por preparar con el par que queda', async () => {
    const { reader, seed } = await make();
    const lines = [LINE, { ...LINE, sku: 'BOT-38' }];
    await seed(paidIn('PENDING', { paidAt: at(0), lines, refunds: [apart(1, 1)] }));

    const [row] = await reader.open(300);

    expect([row?.deliveryStatus, row?.lines.map((l) => l.sku)]).toEqual(['PENDING', ['BOT-38']]);
  });
}

function outKindCases(make: Factory): void {
  it('solo apartan las PAIRS que no están VOID, también las ya devueltas', async () => {
    const { reader, seed } = await make();
    const extra: DeskRefundSpec = { status: 'DUE', amountCents: 1000, openedAt: at(6) };
    const refunds = [apart(1, 1, 'VOID'), extra, apart(1, 1, 'DONE')];
    await seed(paidIn('PENDING', { paidAt: at(0), lines: [{ ...LINE, units: 3 }], refunds }));

    expect(await linesOf(reader)).toEqual([[[1, 'SAN-37', 2]]]);
  });

  it('los pares apartados de un pedido no cambian los de otro', async () => {
    const { reader, seed } = await make();
    const lines = [{ ...LINE, units: 2 }];
    await seed(paidIn('PENDING', { paidAt: at(0), lines, refunds: [apart(1, 1)] }));
    await seed(paidIn('PENDING', { paidAt: at(1), lines }));

    expect(await linesOf(reader)).toEqual([[[1, 'SAN-37', 2]], [[1, 'SAN-37', 1]]]);
  });
}

// El 17/12 a las 23:50 de La Paz son las 03:50 UTC del 18/12; la medianoche de La Paz, las 04:00 UTC.
const MIDNIGHT = new Date('2026-12-18T04:00:00.000Z');
const minutesFrom = (minutes: number): Date => new Date(MIDNIGHT.getTime() + minutes * 60_000);

function deliveredTodayCases(make: Factory): void {
  it('DB «Delivered today»: la de las 23:50 es de ayer y la de las 00:10, de hoy', async () => {
    const { reader, seed } = await make();
    await seed(paidIn('DELIVERED', { paidAt: at(0), deliveredAt: minutesFrom(-10) }));
    await seed(paidIn('DELIVERED', { paidAt: at(1), deliveredAt: minutesFrom(10) }));

    expect(await reader.deliveredSince(MIDNIGHT)).toBe(1);
  });

  it('una entrega justo a la medianoche cuenta', async () => {
    const { reader, seed } = await make();
    await seed(paidIn('DELIVERED', { paidAt: at(0), deliveredAt: MIDNIGHT }));

    expect(await reader.deliveredSince(MIDNIGHT)).toBe(1);
  });

  it('solo cuentan los entregados: ni los abiertos ni los cerrados con devolución', async () => {
    const { reader, seed } = await make();
    await seed(paidIn('DELIVERED', { paidAt: at(0), deliveredAt: minutesFrom(30) }));
    await seed(terminalIn('DELIVERED', { paidAt: at(1), deliveredAt: minutesFrom(60) }));
    await seed(terminalIn('RETURNED', { paidAt: at(2), returnedAt: minutesFrom(90) }));
    await seed(paidIn('PREPARED', { paidAt: at(3) }));

    expect(await reader.deliveredSince(MIDNIGHT)).toBe(2);
  });

  it('sin entregas desde esa hora, cero', async () => {
    const { reader } = await make();

    expect(await reader.deliveredSince(MIDNIGHT)).toBe(0);
  });
}

// Contrato del puerto DispatchBoardReader: lo cumplen el fake y `SqlDispatchBoardReader` con Postgres.
export function dispatchBoardReaderContract(label: string, make: Factory): void {
  describe(`DispatchBoardReader (${label})`, () => {
    openCases(make);
    limitCases(make);
    itemCases(make);
    noteCases(make);
    linesCases(make);
    outCases(make);
    outKindCases(make);
    deliveredTodayCases(make);
  });
}
