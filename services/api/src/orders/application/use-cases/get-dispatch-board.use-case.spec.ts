import { FakeClock } from '../../../shared/testing/fake-clock.js';
import type { BoardRow, DispatchBoardReader } from '../../domain/dispatch-board.reader.port.js';
import { FakeLineDescriptions } from '../../testing/fake-line-descriptions.js';
import { FakeShelfLocations } from '../../testing/fake-shelf-locations.js';
import { DescribeOrderLinesUseCase } from './describe-order-lines.use-case.js';
import { GetDispatchBoardUseCase } from './get-dispatch-board.use-case.js';

// Hoy es 17/12 a las 14:00 en La Paz.
const NOW = new Date('2026-12-17T18:00:00.000Z');
const HOUR = 3_600_000;
const VARIANT = '55555555-5555-4555-8555-555555555555';

function boardRow(over: Partial<BoardRow> = {}): BoardRow {
  const line = { lineNo: 1, variantId: VARIANT, sku: 'SAN-37', units: 1 };
  return {
    ...{ id: 'o-1', number: 1, deliveryMode: 'PICKUP', deliveryStatus: 'PENDING' },
    ...{ paidAt: new Date(NOW.getTime() - HOUR), preparedAt: null, sentAt: null, pickupAt: null },
    ...{ deliveryAddress: null, deliveryCity: null, recipientName: null, note: null },
    ...{ problem: null, customerName: 'Ana', customerPhone: '+59170000001', lines: [line] },
    ...over,
  };
}

function setup(rows: BoardRow[] = [], delivered = 0) {
  const board: DispatchBoardReader = {
    open: vi.fn(async () => rows),
    deliveredSince: vi.fn(async () => delivered),
  };
  const descriptions = new FakeLineDescriptions();
  const shelves = new FakeShelfLocations();
  const lines = new DescribeOrderLinesUseCase(descriptions);
  const useCase = new GetDispatchBoardUseCase(board, lines, shelves, new FakeClock(NOW));
  return { board, descriptions, shelves, useCase };
}

function shapeCases(): void {
  it('DB «Each board item…»: trae el código, el contacto sin dirección, la nota y la línea con su estante', async () => {
    const world = setup([boardRow({ number: 42, note: 'llamar antes' })], 3);
    world.shelves.set(VARIANT, 'A-3');
    const sizes = { size: '37', color: 'Negro', photos: [], slug: 'sandalia-mia' };
    world.descriptions.set({ variantId: VARIANT, productName: 'Sandalia Mia', ...sizes });

    const result = await world.useCase.execute();

    expect(result).toMatchObject({ serverNow: NOW, truncated: false, deliveredToday: 3 });
    expect(result.items[0]).toMatchObject({ code: 'A-0042', note: 'llamar antes', missing: null });
    expect(result.items[0]?.contact).toEqual({
      ...{ name: 'Ana', phone: '+59170000001', recipientName: null, city: null },
    });
    expect(result.items[0]?.lines[0]).toEqual({
      ...{ productName: 'Sandalia Mia', size: '37', color: 'Negro', photo: null },
      ...{ sku: 'SAN-37', units: 1, location: 'A-3' },
    });
  });

  it('una línea sin estante ni descripción sale con location null y su SKU como nombre', async () => {
    const world = setup([boardRow()]);

    const { items } = await world.useCase.execute();

    expect(items[0]?.lines[0]).toMatchObject({ productName: 'SAN-37', location: null });
  });
}

function missingCases(): void {
  it('OD «Home delivery without address»: un domicilio sin dirección trae missing ADDRESS y los demás, null', async () => {
    const home = boardRow({ id: 'a', number: 1, deliveryMode: 'DELIVERY' });
    const withAddress = boardRow({ id: 'b', number: 2, deliveryMode: 'DELIVERY' });
    withAddress.deliveryAddress = 'Calle Sucre 123';
    const world = setup([home, withAddress, boardRow({ id: 'c', number: 3 })]);

    const { items } = await world.useCase.execute();

    const missing = Object.fromEntries(items.map((item) => [item.id, item.missing]));
    expect(missing).toEqual({ a: 'ADDRESS', b: null, c: null });
    expect(JSON.stringify(items)).not.toContain('Calle Sucre');
  });
}

function alertCases(): void {
  it('DB «Alerts»: un problema abierto avisa PROBLEM y un recojo 2 horas tarde, PICKUP_MISSED', async () => {
    const problem = { kind: 'PAIR_MISSING' as const, note: null, at: NOW };
    const late = new Date(NOW.getTime() - 2 * HOUR);
    const rows = [
      boardRow({ id: 'p', number: 1, problem }),
      boardRow({ id: 'm', number: 2, pickupAt: late }),
      boardRow({ id: 'ok', number: 3 }),
    ];

    const { items } = await setup(rows).useCase.execute();

    const alerts = Object.fromEntries(items.map((item) => [item.id, item.alert]));
    expect(alerts).toEqual({ p: 'PROBLEM', m: 'PICKUP_MISSED', ok: null });
  });

  it('ordena por urgencia: el aviso primero, aunque el otro pedido espere hace más', async () => {
    const problem = { kind: 'NOT_RECEIVED' as const, note: null, at: NOW };
    const old = new Date(NOW.getTime() - 5 * HOUR);
    const rows = [
      boardRow({ id: 'old', number: 1, paidAt: old }),
      boardRow({ id: 'new', number: 2, problem }),
    ];

    const { items } = await setup(rows).useCase.execute();

    expect(items.map((item) => item.id)).toEqual(['new', 'old']);
  });
}

function limitCases(): void {
  it('DB «More than 300»: pide 301, descarta el último y marca truncated', async () => {
    const rows = Array.from({ length: 301 }, (_, i) => boardRow({ id: `o-${i}`, number: i + 1 }));
    const world = setup(rows);

    const result = await world.useCase.execute();

    expect(world.board.open).toHaveBeenCalledWith(301);
    expect(result.items).toHaveLength(300);
    expect(result.truncated).toBe(true);
    expect(result.items.map((item) => item.id)).not.toContain('o-300');
  });

  it('con 300 pedidos justos no marca truncated, y «hoy» se cuenta desde las 00:00 de La Paz', async () => {
    const rows = Array.from({ length: 300 }, (_, i) => boardRow({ id: `o-${i}`, number: i + 1 }));
    const world = setup(rows);

    const result = await world.useCase.execute();

    expect(result.truncated).toBe(false);
    expect(world.board.deliveredSince).toHaveBeenCalledWith(new Date('2026-12-17T04:00:00.000Z'));
  });

  it('un tablero vacío da items [] sin leer descripciones ni estantes de más', async () => {
    const world = setup([], 0);

    expect(await world.useCase.execute()).toEqual({
      ...{ serverNow: NOW, items: [], truncated: false, deliveredToday: 0 },
    });
  });
}

describe('GetDispatchBoardUseCase', () => {
  shapeCases();
  missingCases();
  alertCases();
  limitCases();
});
