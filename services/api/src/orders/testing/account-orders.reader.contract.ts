import type { AccountOrdersReader } from '../domain/account-orders.reader.port.js';
import type {
  DeliveryMode,
  DeliveryStatus,
  OrderSource,
  OrderStatus,
} from '../domain/value-objects/order-values.js';
import { at, DESK_BASE, type DeskLineSpec } from './order-desk.reader.contract.js';

// El pedido que la prueba siembra. Sin cuenta (`accountId` nulo) no sale en ninguna página.
export interface AccountOrderSpec {
  accountId: string | null;
  status: OrderStatus;
  createdAt: Date;
  lines: DeskLineSpec[];
  source?: OrderSource;
  deliveryMode?: DeliveryMode;
  deliveryStatus?: DeliveryStatus;
}

// El mundo del contrato: el lector, cómo sembrar una cuenta y un pedido; `seed` da su id y su número.
export interface AccountOrdersWorld {
  reader: AccountOrdersReader;
  seedAccount(): Promise<string>;
  seed(spec: AccountOrderSpec): Promise<{ id: string; number: number; linkCode: string }>;
}
type Factory = () => Promise<AccountOrdersWorld> | AccountOrdersWorld;

const SIZE = 20;
const EXPIRES = at(30);

const line = (sku: string, over: Partial<DeskLineSpec> = {}): DeskLineSpec => ({
  ...{ sku, productName: 'Sandalia Mia', units: 1, priceCents: 28000, status: 'ACTIVE' },
  ...over,
});

// Un pedido `RESERVED` de una línea; cada prueba cambia lo que le importa.
function orderOf(accountId: string | null, over: Partial<AccountOrderSpec> = {}): AccountOrderSpec {
  return {
    ...{ accountId, status: 'RESERVED', createdAt: DESK_BASE, lines: [line('SAN-37')] },
    ...over,
  };
}

function readCases(make: Factory): void {
  it('siembra y lee un pedido con todos sus campos', async () => {
    const world = await make();
    const account = await world.seedAccount();
    const active = { status: 'ACTIVE' as const, expiresAt: EXPIRES };
    const lines = [line('SAN-37', { reservation: active }), line('SAN-38', { units: 2 })];
    const seeded = await world.seed(orderOf(account, { lines }));

    const { total, rows } = await world.reader.page(account, 1, SIZE);

    expect(total).toBe(1);
    expect(rows[0]).toMatchObject({ id: seeded.id, number: seeded.number, status: 'RESERVED' });
    expect(rows[0]?.linkCode).toBe(seeded.linkCode);
    expect(rows[0]).toMatchObject({ deliveryMode: 'PICKUP', createdAt: DESK_BASE });
    expect(rows[0]?.expiresAt).toEqual(EXPIRES);
    expect(rows[0]?.lines.map((l) => [l.lineNo, l.sku, l.units])).toEqual([
      [1, 'SAN-37', 1],
      [2, 'SAN-38', 2],
    ]);
    expect(rows[0]?.lines[0]).toMatchObject({ priceCents: 28000, status: 'ACTIVE' });
    expect(rows[0]?.lines[0]?.variantId).toEqual(expect.any(String));
  });
}

function deliveryCases(make: Factory): void {
  it('lee el paso de entrega de cada pedido: por preparar si no se dice otro', async () => {
    const world = await make();
    const account = await world.seedAccount();
    await world.seed(orderOf(account, { createdAt: at(0) }));
    const done = { status: 'PAID' as const, deliveryStatus: 'DELIVERED' as const };
    await world.seed(orderOf(account, { ...done, createdAt: at(1) }));
    const prepared = { status: 'PAID' as const, deliveryStatus: 'PREPARED' as const };
    await world.seed(orderOf(account, { ...prepared, createdAt: at(2) }));

    const { rows } = await world.reader.page(account, 1, SIZE);

    expect(rows.map((row) => row.deliveryStatus)).toEqual(['PREPARED', 'DELIVERED', 'PENDING']);
  });
}

function emptyCases(make: Factory): void {
  it('sin reservas activas expiresAt es null y una cuenta sin pedidos da vacío', async () => {
    const world = await make();
    const [account, empty] = [await world.seedAccount(), await world.seedAccount()];
    await world.seed(
      orderOf(account, { status: 'PAID', lines: [line('SAN-37', { status: 'SOLD' })] })
    );

    expect((await world.reader.page(account, 1, SIZE)).rows[0]?.expiresAt).toBeNull();
    expect(await world.reader.page(empty, 1, SIZE)).toEqual({ total: 0, rows: [] });
  });
}

function orderCases(make: Factory): void {
  it('OH «Two orders»: primero el más nuevo, con el total de los dos', async () => {
    const world = await make();
    const account = await world.seedAccount();
    const paid = await world.seed(orderOf(account, { status: 'PAID', createdAt: at(-1440) }));
    const reserved = await world.seed(orderOf(account, { createdAt: at(0) }));

    const { total, rows } = await world.reader.page(account, 1, SIZE);

    expect(total).toBe(2);
    expect(rows.map((row) => row.id)).toEqual([reserved.id, paid.id]);
  });

  it('un pedido sin cuenta y uno de otra cuenta no salen', async () => {
    const world = await make();
    const [mine, other] = [await world.seedAccount(), await world.seedAccount()];
    const own = await world.seed(orderOf(mine));
    await world.seed(orderOf(null));
    await world.seed(orderOf(other));

    const { total, rows } = await world.reader.page(mine, 1, SIZE);

    expect([total, rows.map((row) => row.id)]).toEqual([1, [own.id]]);
  });
}

function pageCases(make: Factory): void {
  it('OH «Second page» y «Page out of range»: 25 pedidos dan 20 y 5, y la página 9 sale vacía', async () => {
    const world = await make();
    const account = await world.seedAccount();
    for (let minute = 0; minute < 25; minute++) {
      await world.seed(orderOf(account, { createdAt: at(minute) }));
    }

    const second = await world.reader.page(account, 2, SIZE);
    const beyond = await world.reader.page(account, 9, SIZE);

    expect([second.total, second.rows.length]).toEqual([25, 5]);
    expect(second.rows[4]?.createdAt).toEqual(at(0));
    expect([beyond.total, beyond.rows]).toEqual([25, []]);
  });
}

// Contrato de `AccountOrdersReader`: lo cumplen el fake y `SqlAccountOrdersReader` con Postgres.
export function accountOrdersReaderContract(label: string, make: Factory): void {
  describe(`AccountOrdersReader (${label})`, () => {
    readCases(make);
    deliveryCases(make);
    emptyCases(make);
    orderCases(make);
    pageCases(make);
  });
}
