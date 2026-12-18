import { randomUUID } from 'node:crypto';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { WebHoldLimitReachedError } from '../../domain/errors/order.errors.js';
import { FakeCatalogPricing } from '../../testing/fake-catalog-pricing.js';
import { FakeCustomerDirectory } from '../../testing/fake-customer-directory.js';
import { FakeLineDescriptions } from '../../testing/fake-line-descriptions.js';
import { FakeOrderReservations } from '../../testing/fake-order-reservations.js';
import { ImmediateSettleWaiter } from '../../testing/immediate-settle-waiter.js';
import { InMemoryCartsRepository } from '../../testing/in-memory-carts.repository.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import type { PlaceWebOrderCommand } from '../dtos/web-order.dtos.js';
import type { OrderSettings } from '../ports/order-settings.js';
import { DescribeOrderLinesUseCase } from './describe-order-lines.use-case.js';
import { PlaceOrderUseCase } from './place-order.use-case.js';
import { PlaceWebOrderUseCase } from './place-web-order.use-case.js';

const SETTINGS: OrderSettings = {
  ...{ maxPairsPerCustomer: 2, settleWaitMs: 5000, settlePollMs: 100 },
  ...{ reservingTimeoutSeconds: 120, cartMaxLines: 10, cartMaxUnits: 10, cartTtlSeconds: 86400 },
  ...{ holdSeconds: 1800, webHoldPairsLimit: 200 },
};
const PHONE = '+59170000001';
const FORBIDDEN = ['phone', 'name', 'customerId', 'number', 'ref', 'recipientName'];

function setup(settings: OrderSettings = SETTINGS) {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const directory = new FakeCustomerDirectory();
  const pricing = new FakeCatalogPricing();
  const descriptions = new FakeLineDescriptions();
  const clock = new FakeClock();
  const place = new PlaceOrderUseCase(
    ...[orders, new InMemoryCartsRepository(store), directory, pricing],
    ...[new FakeOrderReservations(clock), new ImmediateSettleWaiter(orders), clock, settings]
  );
  const useCase = new PlaceWebOrderUseCase(
    place,
    pricing,
    new DescribeOrderLinesUseCase(descriptions)
  );
  return { store, orders, directory, pricing, descriptions, useCase };
}
type World = ReturnType<typeof setup>;

// Da de alta una variante y devuelve su SKU.
function product(world: World, sku: string, published = true): string {
  const variantId = randomUUID();
  const names = { variantId, sku, productName: 'Sandalia Mia', size: '37', color: 'Beige' };
  world.pricing.set({ ...names, priceCents: 28000, available: 9, published });
  world.descriptions.set({ ...names, slug: 'sandalia-mia', photos: [] });
  return sku;
}

let sequence = 0;

function command(lines: PlaceWebOrderCommand['lines'], change: Partial<PlaceWebOrderCommand> = {}) {
  return {
    ...{ customer: { phone: PHONE, name: 'Ana' }, lines, deliveryMode: 'PICKUP', ref: null },
    ...{ idempotencyKey: `web-order-${String(++sequence).padStart(6, '0')}` },
    ...change,
  };
}

const one = (sku: string, units = 1) => [{ sku, units }];

// Los campos y mensajes de un 422 que lanza `execute`.
async function issuesOf(world: World, input: PlaceWebOrderCommand) {
  const error = await world.useCase.execute(input).catch((caught) => caught);
  expect(error).toBeInstanceOf(FieldValidationError);
  return (error as FieldValidationError).issues;
}

// Todas las claves de un valor, también las de sus objetos y listas anidados.
function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (value === null || typeof value !== 'object' || value instanceof Date) return [];
  return Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)]);
}

function nameCases(): void {
  it('WC «Missing name»: nulo y solo espacios dan 422 en customer.name sin registrar a nadie', async () => {
    const world = setup();
    const sku = product(world, 'SAN-37');

    for (const name of [null, '   ']) {
      const issues = await issuesOf(world, command(one(sku), { customer: { phone: PHONE, name } }));
      expect(issues.map((issue) => issue.field)).toEqual(['customer.name']);
    }
    expect(world.directory.size).toBe(0);
  });

  it('un nombre de más de 80 caracteres da 422 en customer.name', async () => {
    const world = setup();
    const sku = product(world, 'SAN-37');
    const customer = { phone: PHONE, name: 'a'.repeat(81) };

    const issues = await issuesOf(world, command(one(sku), { customer }));

    expect(issues[0]).toMatchObject({ field: 'customer.name' });
  });

  it('WC «Name with line breaks and control characters»: recipientName «Ana María»', async () => {
    const world = setup();
    const sku = product(world, 'SAN-37');
    const customer = { phone: PHONE, name: 'Ana\nMaría\u0001‮' };

    const { order } = await world.useCase.execute(command(one(sku), { customer }));

    expect((await world.orders.findById(order.id))?.recipientName).toBe('Ana María');
  });
}

function skuCases(): void {
  it('WC «Unknown SKU»: 422 en lines[1].sku y nadie queda registrado', async () => {
    const world = setup();
    const lines = [...one(product(world, 'SAN-37')), { sku: 'NO-EXISTE', units: 1 }];

    const issues = await issuesOf(world, command(lines));

    expect(issues).toEqual([{ field: 'lines[1].sku', message: 'Ese producto ya no existe' }]);
    expect([world.directory.size, world.store.orders.size]).toEqual([0, 0]);
  });

  it('WC «SKU no longer published»: 422 en lines[0].sku', async () => {
    const world = setup();
    const sku = product(world, 'SAN-37', false);

    const issues = await issuesOf(world, command(one(sku)));

    expect(issues).toEqual([{ field: 'lines[0].sku', message: 'Ese producto no está disponible' }]);
    expect(world.directory.size).toBe(1);
  });
}

function duplicateSkuCases(): void {
  it('WC «Same SKU twice in different case»: 422 en lines[1].sku sin llamar al directorio', async () => {
    const world = setup();
    product(world, 'SAN-37-BEI');
    const lines = [
      { sku: 'SAN-37-BEI', units: 1 },
      { sku: 'san-37-bei', units: 1 },
    ];

    const issues = await issuesOf(world, command(lines));

    expect(issues).toEqual([{ field: 'lines[1].sku', message: 'Ese producto está repetido' }]);
    expect([world.directory.size, world.store.orders.size]).toEqual([0, 0]);
  });

  it('WC «Zero units»: 422 en lines[0].units', async () => {
    const world = setup();
    const sku = product(world, 'SAN-37');

    const issues = await issuesOf(world, command(one(sku, 0)));

    expect(issues.map((issue) => issue.field)).toEqual(['lines[0].units']);
    expect(world.store.orders.size).toBe(0);
  });
}

function orderCases(): void {
  it('WC «Known customer with another name»: el directorio conserva «Ana Pérez»', async () => {
    const world = setup();
    const sku = product(world, 'SAN-37');
    const customerId = await world.directory.register(PHONE, 'Ana Pérez');
    const customer = { phone: PHONE, name: 'Anita' };

    const { order } = await world.useCase.execute(command(one(sku), { customer }));

    const stored = await world.orders.findById(order.id);
    expect(stored?.customerId).toBe(customerId);
    expect((await world.directory.find(customerId))?.name).toBe('Ana Pérez');
    expect(stored?.recipientName).toBe('Anita');
  });
}

function creatorCases(): void {
  it('OL «Web order has no creator»: origen WEB y createdBy nulo', async () => {
    const world = setup();
    const { order } = await world.useCase.execute(command(one(product(world, 'SAN-37'))));

    const stored = await world.orders.findById(order.id);

    expect([stored?.source, stored?.createdBy]).toEqual(['WEB', null]);
    expect(order.lines[0]).toMatchObject({ productName: 'Sandalia Mia', sku: 'SAN-37' });
  });

  it('el resultado pasa la lista blanca de 5.2', async () => {
    const world = setup();
    const result = await world.useCase.execute(command(one(product(world, 'SAN-37'))));

    const keys = keysOf(result.order);

    expect(keys.filter((key) => [...FORBIDDEN, 'attentionReason'].includes(key))).toEqual([]);
    expect(keys).toContain('code');
  });

  it('WC «New order»: la respuesta trae refunds vacía', async () => {
    const world = setup();

    const { order } = await world.useCase.execute(command(one(product(world, 'SAN-37'))));

    expect(order.refunds).toEqual([]);
  });
}

function retryCases(): void {
  it('WC «Retry after the product was unpublished»: replayed y el mismo id', async () => {
    const world = setup();
    const sku = product(world, 'SAN-37');
    const input = command(one(sku));
    const first = await world.useCase.execute(input);
    const variant = [...(await world.pricing.variantIdsBySku([sku])).values()][0] as string;
    const current = (await world.pricing.price([variant])).get(variant);
    world.pricing.set({ ...(current as NonNullable<typeof current>), published: false });

    const second = await world.useCase.execute(input);

    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(second.order.id).toBe(first.order.id);
  });

  it('con el tope global lleno, sale WebHoldLimitReachedError tal cual', async () => {
    const world = setup({ ...SETTINGS, webHoldPairsLimit: 1 });
    const sku = product(world, 'SAN-37');
    await world.useCase.execute(command(one(sku)));
    const other = { phone: '+59170000009', name: 'Beatriz' };

    const refused = world.useCase.execute(command(one(sku), { customer: other }));

    await expect(refused).rejects.toBeInstanceOf(WebHoldLimitReachedError);
  });
}

function accountCases(): void {
  it('el accountId del comando web llega al repositorio y se guarda con el pedido', async () => {
    const world = setup();
    const sku = product(world, 'SAN-37');
    const account = '5c1f8a3e-0000-4000-8000-000000000001';
    const create = vi.spyOn(world.orders, 'create');

    const { order } = await world.useCase.execute(command(one(sku), { accountId: account }));

    expect(create.mock.calls[0]?.[1].account).toEqual({ id: account, pairLimit: 2 });
    expect(world.store.accounts.get(order.id)).toBe(account);
  });

  it('sin accountId el pedido nace sin cuenta', async () => {
    const world = setup();
    const sku = product(world, 'SAN-37');
    const create = vi.spyOn(world.orders, 'create');

    const { order } = await world.useCase.execute(command(one(sku)));

    expect(create.mock.calls[0]?.[1].account).toBeNull();
    expect(world.store.accounts.has(order.id)).toBe(false);
  });
}

describe('PlaceWebOrderUseCase', () => {
  nameCases();
  skuCases();
  duplicateSkuCases();
  orderCases();
  creatorCases();
  retryCases();
  accountCases();
});
