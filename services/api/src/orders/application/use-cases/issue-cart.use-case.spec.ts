import { randomUUID } from 'node:crypto';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { Cart } from '../../domain/entities/cart.entity.js';
import { CartCodeUnavailableError } from '../../domain/errors/order.errors.js';
import { CartCode } from '../../domain/value-objects/cart-code.vo.js';
import { CollidingCartsRepository } from '../../testing/colliding-carts.repository.js';
import { FakeCatalogPricing } from '../../testing/fake-catalog-pricing.js';
import { InMemoryCartsRepository } from '../../testing/in-memory-carts.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import type { IssueCartCommand } from '../dtos/cart.dtos.js';
import type { OrderSettings } from '../ports/order-settings.js';
import { IssueCartUseCase } from './issue-cart.use-case.js';

const SETTINGS: OrderSettings = {
  ...{ maxPairsPerCustomer: 2, settleWaitMs: 5000, settlePollMs: 100 },
  ...{ reservingTimeoutSeconds: 120, cartMaxLines: 10, cartMaxUnits: 10, cartTtlSeconds: 86400 },
  ...{ holdSeconds: 1800, webHoldPairsLimit: 200 },
};
const DAY = 24 * 60 * 60 * 1000;

function setup(collisions = 0) {
  const store = new InMemoryOrdersStore();
  const carts = new InMemoryCartsRepository(store);
  const pricing = new FakeCatalogPricing();
  const clock = new FakeClock();
  const repository = new CollidingCartsRepository(carts, collisions);
  const useCase = new IssueCartUseCase(repository, pricing, clock, SETTINGS);
  return { store, carts, pricing, clock, useCase };
}
type World = ReturnType<typeof setup>;

function variant(world: World, published = true): string {
  const variantId = randomUUID();
  const names = { sku: `SKU-${variantId.slice(0, 6)}`, productName: 'Zapatilla', size: '38' };
  world.pricing.set({
    ...names,
    variantId,
    color: null,
    priceCents: 35000,
    available: 9,
    published,
  });
  return variantId;
}

const lineOf = (world: World, units = 1) => ({ variantId: variant(world), units });
const issue = (world: World, lines: IssueCartCommand['lines'], ref: string | null = null) =>
  world.useCase.execute({ lines, ref });

// Los campos con error de un 422 al emitir; ningún carrito queda guardado.
async function fieldsOf(world: World, lines: IssueCartCommand['lines'], ref: string | null = null) {
  const error = await issue(world, lines, ref).catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(FieldValidationError);
  expect(world.store.carts.size).toBe(0);
  return (error as FieldValidationError).issues.map((item) => item.field);
}

function issuedCases(): void {
  it('CC «Cart issued»: da un código de 8 caracteres con su vencimiento a 24 h y guarda el ref', async () => {
    const world = setup();
    const lines = [lineOf(world, 1), lineOf(world, 2)];
    const result = await issue(world, lines, 'live-nov');

    expect(result.code).toMatch(/^[0-9A-HJKMNP-TV-Z]{8}$/);
    expect(result.expiresAt.getTime()).toBe(world.clock.now().getTime() + DAY);
    const stored = await world.carts.findByCode(CartCode.parse(result.code));
    expect(stored?.ref?.value).toBe('live-nov');
    expect(stored?.lines).toEqual(lines);
  });

  it('CC «Empty cart»: un carrito vacío da error en lines', async () => {
    expect(await fieldsOf(setup(), [])).toEqual(['lines']);
  });
}

function variantCases(): void {
  it.each([
    'CC «Unpublished variant»',
    'CC «Variant of an inactive category»',
    'CC «Inactive variant of a published product»',
  ])('%s: da error en lines[0].variantId', async () => {
    const world = setup();
    const lines = [{ variantId: variant(world, false), units: 1 }];

    expect(await fieldsOf(world, lines)).toEqual(['lines[0].variantId']);
  });

  it('CC «Unknown variant»: un id que no existe da error en lines[0].variantId', async () => {
    expect(await fieldsOf(setup(), [{ variantId: randomUUID(), units: 1 }])).toEqual([
      'lines[0].variantId',
    ]);
  });
}

function shapeCases(): void {
  it('CC «Cart too large»: 11 líneas o 11 unidades en total dan error en lines', async () => {
    const world = setup();
    const eleven = Array.from({ length: 11 }, () => lineOf(world));

    expect(await fieldsOf(world, eleven)).toEqual(['lines']);
    expect(await fieldsOf(world, [lineOf(world, 6), lineOf(world, 5)])).toEqual(['lines']);
  });

  it('CC «Zero units and repeated variant»: dan error en lines[0].units y en lines[1].variantId', async () => {
    const world = setup();
    const same = variant(world);

    expect(await fieldsOf(world, [{ variantId: same, units: 0 }])).toEqual(['lines[0].units']);
    const repeated = [
      { variantId: same, units: 1 },
      { variantId: same, units: 1 },
    ];
    expect(await fieldsOf(world, repeated)).toEqual(['lines[1].variantId']);
  });

  it('CC «Invalid ref»: "Live Nov!" da error en ref', async () => {
    const world = setup();

    expect(await fieldsOf(world, [lineOf(world)], 'Live Nov!')).toEqual(['ref']);
  });
}

function collisionCases(): void {
  it('CC «Code collision is retried»: con 2 choques se emite al tercer intento y queda un carrito', async () => {
    const world = setup(2);
    const result = await issue(world, [lineOf(world)]);

    expect(world.store.carts.size).toBe(1);
    expect([...world.store.carts.keys()]).toEqual([result.code]);
  });

  it('CC «Every attempt collides»: con 4 choques lanza CartCodeUnavailableError y no guarda nada', async () => {
    const world = setup(4);

    await expect(issue(world, [lineOf(world)])).rejects.toBeInstanceOf(CartCodeUnavailableError);
    expect(world.store.carts.size).toBe(0);
  });
}

function purgeCases(): void {
  it('CC «Purge on issue»: purga 100 vencidos, emite igual y conserva el consumido', async () => {
    const world = setup();
    const limits = { maxLines: 10, maxUnits: 10, ttlSeconds: 60 };
    const old = new Date(world.clock.now().getTime() - 3600_000);
    const lines = [{ variantId: randomUUID(), units: 1 }];
    for (let i = 0; i < 151; i += 1) {
      const code = CartCode.generate();
      await world.carts.insert(Cart.issue({ code, lines, ref: null }, old, limits));
      if (i === 0) world.store.consume(code, 'pedido-1', old);
    }
    await issue(world, [lineOf(world)]);

    expect(world.store.carts.size).toBe(151 - 100 + 1);
    const consumed = [...world.store.carts.values()].filter((cart) => cart.orderId);
    expect(consumed).toHaveLength(1);
  });
}

describe('IssueCartUseCase', () => {
  issuedCases();
  variantCases();
  shapeCases();
  collisionCases();
  purgeCases();
});
