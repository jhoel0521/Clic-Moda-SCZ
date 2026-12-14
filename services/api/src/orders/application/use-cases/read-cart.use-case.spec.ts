import { randomUUID } from 'node:crypto';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { Cart } from '../../domain/entities/cart.entity.js';
import { CartCode } from '../../domain/value-objects/cart-code.vo.js';
import { Ref } from '../../domain/value-objects/ref.vo.js';
import { FakeCatalogPricing } from '../../testing/fake-catalog-pricing.js';
import { InMemoryCartsRepository } from '../../testing/in-memory-carts.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import type { CartLineView, CartReadResult } from '../dtos/cart.dtos.js';
import type { OrderSettings } from '../ports/order-settings.js';
import { IssueCartUseCase } from './issue-cart.use-case.js';
import { ReadCartUseCase } from './read-cart.use-case.js';

const SETTINGS: OrderSettings = {
  ...{ maxPairsPerCustomer: 2, settleWaitMs: 5000, settlePollMs: 100 },
  ...{ reservingTimeoutSeconds: 120, cartMaxLines: 10, cartMaxUnits: 10, cartTtlSeconds: 86400 },
  ...{ holdSeconds: 1800, webHoldPairsLimit: 200 },
};
const DAY = 24 * 60 * 60 * 1000;

function setup() {
  const store = new InMemoryOrdersStore();
  const carts = new InMemoryCartsRepository(store);
  const pricing = new FakeCatalogPricing();
  const clock = new FakeClock();
  const read = new ReadCartUseCase(carts, pricing, clock);
  const issue = new IssueCartUseCase(carts, pricing, clock, SETTINGS);
  return { store, carts, pricing, clock, read, issue };
}
type World = ReturnType<typeof setup>;

// Da de alta una variante de 350 Bs con ese disponible.
function variant(world: World, available = 5): string {
  const variantId = randomUUID();
  const names = { sku: 'ZAP-38-NEG', productName: 'Zapatilla', size: '38', color: 'Negro' };
  world.pricing.set({ ...names, variantId, priceCents: 35000, available, published: true });
  return variantId;
}

async function issued(world: World, variantId: string, units: number, ref: string | null = null) {
  return world.issue.execute({ lines: [{ variantId, units }], ref });
}

// Las líneas de una lectura que tiene que ser VALID.
function linesOf(result: CartReadResult): readonly CartLineView[] {
  if (result.status !== 'VALID') throw new Error(`Se esperaba VALID y llegó ${result.status}`);
  return result.lines;
}

function validCases(): void {
  it('CC «Line details»: trae el detalle de la línea, el total, el ref y el vencimiento', async () => {
    const world = setup();
    const variantId = variant(world, 1);
    const { code, expiresAt } = await issued(world, variantId, 2, 'live-nov');
    const result = await world.read.execute(code);

    expect(result).toMatchObject({
      status: 'VALID',
      code,
      ref: 'live-nov',
      totalCents: 70000,
      expiresAt,
    });
    expect(linesOf(result)).toEqual([
      {
        ...{ variantId, productName: 'Zapatilla', size: '38', color: 'Negro', sku: 'ZAP-38-NEG' },
        ...{ units: 2, priceCents: 35000, subtotalCents: 70000, available: 1, enough: false },
      },
    ]);
  });
}

function readTwiceCases(): void {
  it('CC «Read twice before reserving»: las dos lecturas traen las líneas y no consumen', async () => {
    const world = setup();
    const { code } = await issued(world, variant(world), 1);
    const first = await world.read.execute(code);
    const second = await world.read.execute(code);

    expect(second).toEqual(first);
    expect(first.status).toBe('VALID');
    expect((await world.carts.findByCode(CartCode.parse(code)))?.consumedAt).toBeNull();
  });
}

function availabilityCases(): void {
  it('CC «Availability changes between reads»: el disponible y enough se recalculan', async () => {
    const world = setup();
    const variantId = variant(world, 1);
    const { code } = await issued(world, variantId, 1);
    const before = await world.read.execute(code);
    world.pricing.set({
      ...(await world.pricing.price([variantId])).get(variantId)!,
      available: 0,
    });
    const after = await world.read.execute(code);

    const [one, two] = [before, after].map((read) => linesOf(read)[0]);
    expect([one?.available, one?.enough, two?.available, two?.enough]).toEqual([1, true, 0, false]);
  });
}

function unpublishedCases(): void {
  it('CC «Variant unpublished after the cart was issued (read)»: disponible 0 y sigue VALID', async () => {
    const world = setup();
    const variantId = variant(world, 5);
    const { code } = await issued(world, variantId, 1);
    const current = (await world.pricing.price([variantId])).get(variantId)!;
    world.pricing.set({ ...current, published: false });
    const first = await world.read.execute(code);
    const second = await world.read.execute(code);

    expect(first).toMatchObject({ status: 'VALID', code, totalCents: 35000 });
    expect(linesOf(first)[0]).toMatchObject({ available: 0, enough: false, priceCents: 35000 });
    expect(linesOf(first)[0]).toMatchObject({ sku: 'ZAP-38-NEG', subtotalCents: 35000 });
    expect(second).toEqual(first);
    expect((await world.carts.findByCode(CartCode.parse(code)))?.consumedAt).toBeNull();
  });
}

function alteredCases(): void {
  it('CC «Altered price ignored»: el precio que llegó al emitir no cuenta, vale el del catálogo', async () => {
    const world = setup();
    const variantId = variant(world);
    const altered = { variantId, units: 1, priceCents: 100 };
    const { code } = await world.issue.execute({ lines: [altered], ref: null });
    const result = await world.read.execute(code);

    expect(linesOf(result)[0]?.priceCents).toBe(35000);
  });
}

function statusCases(): void {
  it('CC «Unknown code»: un código que no existe da NOT_FOUND', async () => {
    const world = setup();

    expect(await world.read.execute(CartCode.generate().value)).toEqual({ status: 'NOT_FOUND' });
  });

  it('un código mal formado da NOT_FOUND', async () => {
    expect(await setup().read.execute('ABC')).toEqual({ status: 'NOT_FOUND' });
  });
}

function consumedCases(): void {
  it('CC «Consumed code tells its order»: da CONSUMED con el id del pedido', async () => {
    const world = setup();
    const { code } = await issued(world, variant(world), 1);
    world.store.consume(CartCode.parse(code), 'pedido-7', world.clock.now());

    expect(await world.read.execute(code)).toEqual({ status: 'CONSUMED', orderId: 'pedido-7' });
  });

  it('CC «Expired code (al leer)»: con 24 h exactas da EXPIRED', async () => {
    const world = setup();
    const { code } = await issued(world, variant(world), 1);
    world.clock.advance(DAY);

    expect(await world.read.execute(code)).toEqual({ status: 'EXPIRED' });
  });
}

function ambiguousCases(): void {
  it('CC «Ambiguous letters»: en minúsculas y con O, I o L encuentra el mismo carrito', async () => {
    const world = setup();
    const code = CartCode.parse('01234567');
    const line = { variantId: variant(world), units: 1 };
    const limits = { maxLines: 10, maxUnits: 10, ttlSeconds: 60 };
    await world.carts.insert(
      Cart.issue({ code, lines: [line], ref: Ref.of('x') }, world.clock.now(), limits)
    );

    for (const typed of ['01234567', 'o1234567', 'oi234567', 'ol234567']) {
      expect(await world.read.execute(typed)).toMatchObject({ status: 'VALID', code: '01234567' });
    }
  });
}

describe('ReadCartUseCase', () => {
  validCases();
  alteredCases();
  readTwiceCases();
  availabilityCases();
  unpublishedCases();
  statusCases();
  ambiguousCases();
  consumedCases();
});
