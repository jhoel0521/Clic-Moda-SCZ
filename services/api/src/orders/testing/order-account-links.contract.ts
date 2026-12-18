import type { OrderAccountLinksPort } from '../domain/order-account-links.port.js';
import type { OrderSource } from '../domain/value-objects/order-values.js';

// El pedido que la prueba siembra. Sin `phone`, la base elige uno propio; sin `accountId`, no tiene cuenta.
export interface OrderSeedSpec {
  source: OrderSource;
  accountId?: string | null;
  phone?: string;
}

// El mundo del contrato: el puerto, cómo sembrar cuentas y pedidos con ids que la base acepta, y la
// cuenta que tiene hoy un pedido.
export interface LinksWorld {
  links: OrderAccountLinksPort;
  seedOrder(spec: OrderSeedSpec): Promise<string>;
  seedAccount(): Promise<string>;
  accountOf(orderId: string): Promise<string | null>;
}
type Factory = () => Promise<LinksWorld> | LinksWorld;

const PHONE = '+59171234567';
const OTHER_PHONE = '+59172345678';
const UNKNOWN_ORDER = '0a1b2c3d-0000-4000-8000-000000000001';

function linkCases(make: Factory): void {
  it('siembra y enlaza un pedido WEB sin cuenta', async () => {
    const world = await make();
    const [account, order] = [await world.seedAccount(), await world.seedOrder({ source: 'WEB' })];

    expect(await world.accountOf(order)).toBeNull();
    expect(await world.links.link(order, account)).toBe(true);
    expect(await world.accountOf(order)).toBe(account);
  });

  it('OH «Claim an order already mine»: reclamar uno propio da true y no cambia nada', async () => {
    const world = await make();
    const account = await world.seedAccount();
    const order = await world.seedOrder({ source: 'WEB', accountId: account });

    expect(await world.links.link(order, account)).toBe(true);
    expect(await world.accountOf(order)).toBe(account);
  });

  it('OH «Order of another account»: uno de otra cuenta da false y sigue siendo de ella', async () => {
    const world = await make();
    const [mine, other] = [await world.seedAccount(), await world.seedAccount()];
    const order = await world.seedOrder({ source: 'WEB', accountId: other });

    expect(await world.links.link(order, mine)).toBe(false);
    expect(await world.accountOf(order)).toBe(other);
  });
}

function refusedCases(make: Factory): void {
  it('OH «Claim a staff or unknown order»: STAFF, uuid desconocido y texto dan false', async () => {
    const world = await make();
    const account = await world.seedAccount();
    const staff = await world.seedOrder({ source: 'STAFF' });

    expect(await world.links.link(staff, account)).toBe(false);
    expect(await world.links.link(UNKNOWN_ORDER, account)).toBe(false);
    expect(await world.links.link('abc', account)).toBe(false);
    expect(await world.accountOf(staff)).toBeNull();
  });
}

function stateCases(make: Factory): void {
  it('COH «Order without an account»: AVAILABLE y el pedido sigue sin cuenta', async () => {
    const world = await make();
    const [account, order] = [await world.seedAccount(), await world.seedOrder({ source: 'WEB' })];

    expect(await world.links.linkStateOf(order, account)).toBe('AVAILABLE');
    expect(await world.accountOf(order)).toBeNull();
  });

  it('COH «Order already mine»: MINE', async () => {
    const world = await make();
    const account = await world.seedAccount();
    const order = await world.seedOrder({ source: 'WEB', accountId: account });

    expect(await world.links.linkStateOf(order, account)).toBe('MINE');
  });

  it('COH «Order that cannot be added»: de otra cuenta, STAFF, inexistente y texto dan NONE', async () => {
    const world = await make();
    const [mine, other] = [await world.seedAccount(), await world.seedAccount()];
    const foreign = await world.seedOrder({ source: 'WEB', accountId: other });
    const staff = await world.seedOrder({ source: 'STAFF' });

    for (const id of [foreign, staff, UNKNOWN_ORDER, 'abc']) {
      expect(await world.links.linkStateOf(id, mine)).toBe('NONE');
    }
    expect([await world.accountOf(foreign), await world.accountOf(staff)]).toEqual([other, null]);
  });
}

function phoneCases(make: Factory): void {
  it('linkByPhone enlaza los dos pedidos WEB sin cuenta de ese número y dice cuántos', async () => {
    const world = await make();
    const account = await world.seedAccount();
    const first = await world.seedOrder({ source: 'WEB', phone: PHONE });
    const second = await world.seedOrder({ source: 'WEB', phone: PHONE });
    const elsewhere = await world.seedOrder({ source: 'WEB', phone: OTHER_PHONE });

    expect(await world.links.linkByPhone(account, PHONE)).toBe(2);
    expect(await world.accountOf(first)).toBe(account);
    expect(await world.accountOf(second)).toBe(account);
    expect(await world.accountOf(elsewhere)).toBeNull();
  });

  it('OH «Orders of another account stay»: ni los de otra cuenta ni los STAFF se mueven', async () => {
    const world = await make();
    const [mine, other] = [await world.seedAccount(), await world.seedAccount()];
    const owned = await world.seedOrder({ source: 'WEB', accountId: other, phone: PHONE });
    const staff = await world.seedOrder({ source: 'STAFF', phone: PHONE });

    expect(await world.links.linkByPhone(mine, PHONE)).toBe(0);
    expect([await world.accountOf(owned), await world.accountOf(staff)]).toEqual([other, null]);
  });
}

function raceCases(make: Factory): void {
  it('OH «Two claims at once»: dos cuentas reclaman a la vez y una sola lo recibe', async () => {
    const world = await make();
    const [one, two] = [await world.seedAccount(), await world.seedAccount()];
    const order = await world.seedOrder({ source: 'WEB' });

    const results = await Promise.all([world.links.link(order, one), world.links.link(order, two)]);

    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await world.accountOf(order)).toBe(results[0] ? one : two);
  });
}

// Contrato de `OrderAccountLinksPort`: lo cumplen el fake y `SqlOrderAccountLinks` con Postgres. La
// carrera de dos reclamos a la vez solo vale contra Postgres (`concurrent`).
export function orderAccountLinksContract(
  label: string,
  make: Factory,
  options: { concurrent: boolean } = { concurrent: false }
): void {
  describe(`OrderAccountLinksPort (${label})`, () => {
    linkCases(make);
    refusedCases(make);
    stateCases(make);
    phoneCases(make);
    if (options.concurrent) raceCases(make);
  });
}
