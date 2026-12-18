import { randomUUID } from 'node:crypto';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { Cart } from '../../domain/entities/cart.entity.js';
import type { Order } from '../../domain/entities/order.entity.js';
import {
  CartCodeConsumedError,
  CartCodeExpiredError,
  CartCodeNotFoundError,
  OrderIdempotencyConflictError,
  PairLimitExceededError,
  WebHoldLimitReachedError,
} from '../../domain/errors/order.errors.js';
import { CartCode } from '../../domain/value-objects/cart-code.vo.js';
import type { OrderStatus } from '../../domain/value-objects/order-values.js';
import { InMemoryCartsRepository } from '../../testing/in-memory-carts.repository.js';
import { FakeCatalogPricing } from '../../testing/fake-catalog-pricing.js';
import { FakeCustomerDirectory } from '../../testing/fake-customer-directory.js';
import { FakeOrderReservations } from '../../testing/fake-order-reservations.js';
import { ImmediateSettleWaiter } from '../../testing/immediate-settle-waiter.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import { snap, STAFF_ID } from '../../testing/order-builders.js';
import { Ref } from '../../domain/value-objects/ref.vo.js';
import type { PlaceOrderCommand, PlaceOrderLine } from '../dtos/order.dtos.js';
import type { OrderSettings } from '../ports/order-settings.js';
import type { SettleWaiterPort } from '../ports/settle-waiter.port.js';
import { PlaceOrderUseCase } from './place-order.use-case.js';

const SETTINGS: OrderSettings = {
  ...{ maxPairsPerCustomer: 2, settleWaitMs: 5000, settlePollMs: 100 },
  ...{ reservingTimeoutSeconds: 120, cartMaxLines: 10, cartMaxUnits: 10, cartTtlSeconds: 86400 },
  ...{ holdSeconds: 1800, webHoldPairsLimit: 200 },
};
const PHONE = '+59170000001';

// Un waiter que anota cada espera y después lee el pedido como el fake.
class SpyWaiter implements SettleWaiterPort {
  readonly calls: { timeoutMs: number; settled: (status: OrderStatus) => boolean }[] = [];
  onWait: (orderId: string) => void = () => undefined;

  constructor(private readonly inner: SettleWaiterPort) {}

  async waitUntil(orderId: string, settled: (status: OrderStatus) => boolean, timeoutMs: number) {
    this.calls.push({ timeoutMs, settled });
    this.onWait(orderId);
    return this.inner.waitUntil(orderId, settled, timeoutMs);
  }
}

function setup(settings: OrderSettings = SETTINGS) {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const carts = new InMemoryCartsRepository(store);
  const directory = new FakeCustomerDirectory();
  const pricing = new FakeCatalogPricing();
  const reservations = new FakeOrderReservations(new FakeClock());
  const waiter = new SpyWaiter(new ImmediateSettleWaiter(orders));
  const clock = new FakeClock();
  const useCase = new PlaceOrderUseCase(
    ...[orders, carts, directory, pricing, reservations, waiter, clock, settings]
  );
  return { store, orders, carts, directory, pricing, reservations, waiter, clock, useCase };
}
type World = ReturnType<typeof setup>;

// Da de alta una variante publicada (o no) con su precio y devuelve su id.
function variant(world: World, priceCents = 35000, published = true): string {
  const variantId = randomUUID();
  const names = { sku: `SKU-${variantId.slice(0, 6)}`, productName: 'Zapatilla', size: '38' };
  world.pricing.set({ ...names, variantId, color: null, priceCents, available: 9, published });
  return variantId;
}

let sequence = 0;

// Un pedido de líneas; cada caso cambia lo que prueba.
function command(world: World, change: Partial<PlaceOrderCommand> = {}): PlaceOrderCommand {
  return {
    ...{ source: 'STAFF', customer: { phone: PHONE, name: 'Ana' }, cartCode: null },
    ...{ lines: [{ variantId: variant(world), units: 1 }], deliveryMode: 'PICKUP', ref: null },
    ...{ recipientName: null, createdBy: STAFF_ID },
    ...{ idempotencyKey: `pedido-${String(++sequence).padStart(6, '0')}` },
    ...change,
  };
}

const lineOf = (world: World, units: number) => ({ variantId: variant(world), units });

// Los campos con error de un 422 que lanza `execute`.
async function fieldsOfError(world: World, change: Partial<PlaceOrderCommand>) {
  const error = await world.useCase.execute(command(world, change)).catch((caught) => caught);
  expect(error).toBeInstanceOf(FieldValidationError);
  return (error as FieldValidationError).issues.map((item) => item.field);
}

function orderCases(): void {
  it('OL «Order from lines»: nace RESERVING con su número, su clienta y el precio del servidor', async () => {
    const world = setup();
    const first = await world.useCase.execute(command(world, { lines: [lineOf(world, 2)] }));
    const second = await world.useCase.execute(command(world));

    expect(first.replayed).toBe(false);
    expect(first.order).toMatchObject({ status: 'RESERVING', source: 'STAFF', attempt: 1 });
    expect(first.order).toMatchObject({ createdBy: STAFF_ID, totalCents: 70000 });
    expect(first.order.lines[0]).toMatchObject({ lineNo: 1, units: 2, priceCents: 35000 });
    expect(second.order.number).toBeGreaterThan(first.order.number);
    expect(world.directory.size).toBe(1);
  });

  it('OL «Agent order has no creator»: con origen AGENT createdBy es nulo', async () => {
    const world = setup();
    const result = await world.useCase.execute(
      command(world, { source: 'AGENT', createdBy: null })
    );

    expect(result.order.createdBy).toBeNull();
    expect((await world.orders.findById(result.order.id))?.createdBy).toBeNull();
  });
}

function resultCases(): void {
  it('el resultado trae el estado real de las reservas del titular', async () => {
    const world = setup();
    world.waiter.onWait = (orderId) => {
      const line = world.store.orders.get(orderId)?.lines[0];
      const expiresAt = new Date('2026-12-02T10:30:00.000Z');
      world.reservations.set(orderId, [
        snap(line?.reservationId ?? '', 1, 'ACTIVE', { expiresAt }),
      ]);
    };
    const { order } = await world.useCase.execute(command(world));

    expect(order.lines[0]).toMatchObject({ reservationStatus: 'ACTIVE', frozenUntil: null });
    expect(order.lines[0]?.expiresAt?.toISOString()).toBe('2026-12-02T10:30:00.000Z');
  });
}

function customerCases(): void {
  it('OL «Field errors»: un teléfono inválido da error en customer.phone sin pedido ni clienta', async () => {
    const world = setup();
    const customer = { phone: '70000001', name: null };

    expect(await fieldsOfError(world, { customer })).toEqual(['customer.phone']);
    expect([world.store.orders.size, world.directory.size]).toEqual([0, 0]);
  });

  it('OL «Field errors»: un nombre de 81 caracteres o vacío da error en customer.name', async () => {
    const world = setup();
    const named = (name: string) => ({ customer: { phone: PHONE, name } });

    expect(await fieldsOfError(world, named('a'.repeat(81)))).toEqual(['customer.name']);
    expect(await fieldsOfError(world, named('   '))).toEqual(['customer.name']);
    expect([world.store.orders.size, world.directory.size]).toEqual([0, 0]);
  });
}

function variantCases(): void {
  it('OL «Unavailable variant in the lines»: la segunda inactiva da error en lines[1].variantId', async () => {
    const world = setup();
    const lines = [lineOf(world, 1), { variantId: variant(world, 35000, false), units: 1 }];

    expect(await fieldsOfError(world, { lines })).toEqual(['lines[1].variantId']);
    expect(world.store.orders.size).toBe(0);
  });

  it('OL «Unknown variant in the lines»: un id desconocido da error en lines[0].variantId', async () => {
    const world = setup();
    const lines = [{ variantId: randomUUID(), units: 1 }];

    expect(await fieldsOfError(world, { lines })).toEqual(['lines[0].variantId']);
    expect(world.store.orders.size).toBe(0);
  });

  it('OL «Direct ref without a cart»: el pedido guarda el ref recibido', async () => {
    const world = setup();
    const result = await world.useCase.execute(command(world, { ref: 'live-dic' }));

    expect(result.order.ref).toBe('live-dic');
    expect((await world.orders.findById(result.order.id))?.ref?.value).toBe('live-dic');
  });
}

type Move = (order: Order, reservationId: string, now: Date) => unknown;

// Cómo lleva la prueba un pedido recién creado a cada estado.
const MOVES: Partial<Record<OrderStatus, Move>> = {
  RESERVED: (o, r, now) => o.reconcile([snap(r, 1, 'ACTIVE')], now, now, 120),
  PAID: (o, r, now) => o.reconcile([snap(r, 1, 'SOLD')], now, now, 120),
  EXPIRED: (o, r, now) => o.reconcile([snap(r, 1, 'EXPIRED')], now, now, 120),
  CANCELLED: (o, _r, now) => o.cancel([], STAFF_ID, now),
};

// Deja un pedido STAFF de `units` pares de la clienta en el estado dado.
async function staffOrder(world: World, units: number, status: OrderStatus): Promise<void> {
  const { order } = await world.useCase.execute(command(world, { lines: [lineOf(world, units)] }));
  const reservationId = world.store.orders.get(order.id)?.lines[0]?.reservationId ?? '';
  const move = MOVES[status];
  const now = world.clock.now();
  if (move) await world.orders.modify(order.id, (o) => move(o, reservationId, now), now);
}

const agent = (world: World, units: number, change: Partial<PlaceOrderCommand> = {}) =>
  command(world, { source: 'AGENT', createdBy: null, lines: [lineOf(world, units)], ...change });

function capCases(): void {
  it('OL «Cart over the limit by itself»: 3 pares del agente se rechazan sin crear nada', async () => {
    const world = setup();

    await expect(world.useCase.execute(agent(world, 3))).rejects.toBeInstanceOf(
      PairLimitExceededError
    );
    expect(world.store.orders.size).toBe(0);
  });

  it('OL «Customer kept when the order is refused by the cap»: la clienta queda registrada', async () => {
    const world = setup();
    const refused = world.useCase.execute(
      agent(world, 3, { customer: { phone: '+59170000009', name: null } })
    );

    await expect(refused).rejects.toBeInstanceOf(PairLimitExceededError);
    expect([world.store.orders.size, world.directory.size]).toEqual([0, 1]);
  });
}

function staffCases(): void {
  it('OL «Staff order is not capped»: un pedido STAFF de 3 pares se crea', async () => {
    const world = setup();
    const result = await world.useCase.execute(command(world, { lines: [lineOf(world, 3)] }));

    expect(result.order).toMatchObject({
      status: 'RESERVING',
      source: 'STAFF',
      totalCents: 105000,
    });
  });

  it('OL «Staff orders count for the cap»: un STAFF RESERVED de 2 pares cuenta para el agente', async () => {
    const world = setup();
    await staffOrder(world, 2, 'RESERVED');

    await expect(world.useCase.execute(agent(world, 1))).rejects.toBeInstanceOf(
      PairLimitExceededError
    );
  });

  it('OL «Closed orders do not count»: PAID, EXPIRED y CANCELLED de 2 pares no cuentan', async () => {
    const world = setup();
    for (const status of ['PAID', 'EXPIRED', 'CANCELLED'] as const)
      await staffOrder(world, 2, status);
    const result = await world.useCase.execute(agent(world, 2));

    expect(result.order.status).toBe('RESERVING');
  });
}

const web = (world: World, units: number, change: Partial<PlaceOrderCommand> = {}) =>
  agent(world, units, { source: 'WEB', ...change });

function webCapCases(): void {
  it('OL «Cart over the limit by itself»: 3 pares del origen WEB se rechazan sin crear nada', async () => {
    const world = setup();

    await expect(world.useCase.execute(web(world, 3))).rejects.toBeInstanceOf(
      PairLimitExceededError
    );
    expect(world.store.orders.size).toBe(0);
  });

  it('OL «Web orders count for the agent cap»: un WEB RESERVED de 2 pares frena al agente', async () => {
    const world = setup();
    const { order } = await world.useCase.execute(web(world, 2));
    const reservationId = world.store.orders.get(order.id)?.lines[0]?.reservationId ?? '';
    const now = world.clock.now();
    await world.orders.modify(order.id, (o) => MOVES.RESERVED?.(o, reservationId, now), now);

    await expect(world.useCase.execute(agent(world, 1))).rejects.toBeInstanceOf(
      PairLimitExceededError
    );
  });
}

function webHoldCases(): void {
  it('el repositorio recibe webHoldLimit solo con origen WEB', async () => {
    const world = setup();
    const create = vi.spyOn(world.orders, 'create');
    await world.useCase.execute(web(world, 1));
    await world.useCase.execute(
      agent(world, 1, { customer: { phone: '+59170000002', name: null } })
    );
    await world.useCase.execute(
      command(world, { customer: { phone: '+59170000003', name: null } })
    );

    expect(create.mock.calls.map(([, guard]) => guard.webHoldLimit)).toEqual([200, null, null]);
  });

  it('con el tope global lleno, un pedido WEB lanza el error y la clienta queda sin pedido', async () => {
    const world = setup({ ...SETTINGS, webHoldPairsLimit: 1 });
    await world.useCase.execute(web(world, 1));
    const refused = world.useCase.execute(
      web(world, 1, { customer: { phone: '+59170000009', name: null } })
    );

    await expect(refused).rejects.toBeInstanceOf(WebHoldLimitReachedError);
    expect([world.store.orders.size, world.directory.size]).toEqual([1, 2]);
  });
}

const ACCOUNT_ID = '5c1f8a3e-0000-4000-8000-000000000001';

// Lo que el repositorio recibe como `account` en cada creación, en el orden de las llamadas.
const accountsSeen = (create: { mock: { calls: unknown[][] } }) =>
  create.mock.calls.map(([, guard]) => (guard as { account: unknown }).account);

function accountGuardCases(): void {
  it('con cuenta, un pedido WEB lleva su id y el tope por clienta; sin cuenta, null', async () => {
    const world = setup();
    const create = vi.spyOn(world.orders, 'create');
    await world.useCase.execute(web(world, 1, { accountId: ACCOUNT_ID }));
    await world.useCase.execute(web(world, 1, { customer: { phone: '+59170000002', name: null } }));
    await world.useCase.execute(
      web(world, 1, { accountId: null, customer: { phone: '+59170000003', name: null } })
    );

    expect(accountsSeen(create)).toEqual([{ id: ACCOUNT_ID, pairLimit: 2 }, null, null]);
  });

  it('con origen STAFF o AGENT el tope de cuenta es null aunque llegue accountId', async () => {
    const world = setup();
    const create = vi.spyOn(world.orders, 'create');
    await world.useCase.execute(command(world, { accountId: ACCOUNT_ID }));
    await world.useCase.execute(
      agent(world, 1, { accountId: ACCOUNT_ID, customer: { phone: '+59170000002', name: null } })
    );

    expect(accountsSeen(create)).toEqual([null, null]);
  });
}

function accountLimitCases(): void {
  it('el tope de la cuenta sigue a maxPairsPerCustomer', async () => {
    const world = setup({ ...SETTINGS, maxPairsPerCustomer: 4 });
    const create = vi.spyOn(world.orders, 'create');
    await world.useCase.execute(web(world, 1, { accountId: ACCOUNT_ID }));

    expect(accountsSeen(create)).toEqual([{ id: ACCOUNT_ID, pairLimit: 4 }]);
  });
}

function guardCases(): void {
  it('el origen STAFF llega al repositorio sin tope', async () => {
    const world = setup();
    const create = vi.spyOn(world.orders, 'create');
    await world.useCase.execute(command(world));
    await world.useCase.execute(agent(world, 1));

    expect(create.mock.calls.map(([, guard]) => guard.pairLimit)).toEqual([null, 2]);
  });
}

function waitCases(): void {
  it('OL «Wait runs out»: espera hasta salir de RESERVING y devuelve el pedido en tránsito', async () => {
    const world = setup();
    const result = await world.useCase.execute(command(world));

    expect(result.order.status).toBe('RESERVING');
    expect(world.waiter.calls).toHaveLength(1);
    expect(world.waiter.calls[0]?.timeoutMs).toBe(5000);
    expect(world.waiter.calls[0]?.settled('RESERVING')).toBe(false);
    expect(world.waiter.calls[0]?.settled('REJECTED')).toBe(true);
  });

  it('OL «Shorter wait per call on create»: maxWaitMs 0 pide al waiter un plazo de 0', async () => {
    const world = setup();
    await world.useCase.execute(command(world, { maxWaitMs: 0 }));

    expect(world.waiter.calls.map((call) => call.timeoutMs)).toEqual([0]);
  });

  it('OL «Longer wait per call is capped»: maxWaitMs 60000 queda en settleWaitMs', async () => {
    const world = setup({ ...SETTINGS, settleWaitMs: 1000 });
    await world.useCase.execute(command(world, { maxWaitMs: 60000 }));

    expect(world.waiter.calls.map((call) => call.timeoutMs)).toEqual([1000]);
  });
}

function simultaneousCases(): void {
  it('OL «Third simultaneous pair from the same phone»: se crean dos y el tercero se rechaza', async () => {
    const world = setup();
    const attempts = [1, 2, 3].map(() => world.useCase.execute(agent(world, 1)));
    const settled = await Promise.allSettled(attempts);

    expect(settled.filter((entry) => entry.status === 'fulfilled')).toHaveLength(2);
    const rejected = settled.filter((entry) => entry.status === 'rejected');
    expect(rejected.map((entry) => entry.reason)).toEqual([expect.any(PairLimitExceededError)]);
    expect(world.store.orders.size).toBe(2);
  });
}

// Lleva el pedido a RESERVED, como si sus reservas hubieran quedado activas.
async function reserve(world: World, orderId: string): Promise<void> {
  const reservationId = world.store.orders.get(orderId)?.lines[0]?.reservationId ?? '';
  const now = world.clock.now();
  const run = (o: Order) => o.reconcile([snap(reservationId, 1, 'ACTIVE')], now, now, 120);
  await world.orders.modify(orderId, run, now);
}

function retryCases(): void {
  it('OL «Retry with the same key»: devuelve el pedido ya RESERVED con replayed true', async () => {
    const world = setup();
    const same = command(world);
    const first = await world.useCase.execute(same);
    await reserve(world, first.order.id);
    const again = await world.useCase.execute(same);

    expect(again.replayed).toBe(true);
    expect([again.order.id, again.order.status]).toEqual([first.order.id, 'RESERVED']);
    expect([world.store.orders.size, world.directory.size]).toEqual([1, 1]);
  });

  it('OL «Retry while the order is still in transit»: las dos respuestas son el mismo RESERVING', async () => {
    const world = setup();
    const same = command(world);
    const first = await world.useCase.execute(same);
    const again = await world.useCase.execute(same);

    expect([first.order.status, again.order.status]).toEqual(['RESERVING', 'RESERVING']);
    expect([again.order.id, again.replayed]).toEqual([first.order.id, true]);
    expect(world.waiter.calls).toHaveLength(2);
  });
}

function capRetryCases(): void {
  it('OL «Retry does not count twice for the cap»: la repetición del agente no se rechaza', async () => {
    const world = setup();
    const same = agent(world, 2);
    const first = await world.useCase.execute(same);
    const again = await world.useCase.execute(same);

    expect([again.order.id, again.replayed]).toEqual([first.order.id, true]);
    expect(world.store.orders.size).toBe(1);
  });
}

function conflictCases(): void {
  it('OL «Same key, different content»: otra variante, teléfono, modalidad, ref o quien recibe dan conflicto', async () => {
    const world = setup();
    const original = command(world);
    await world.useCase.execute(original);
    const changes: Partial<PlaceOrderCommand>[] = [
      { lines: [lineOf(world, 1)] },
      { customer: { phone: '+59170000002', name: 'Ana' } },
      { deliveryMode: 'DELIVERY' },
      { ref: 'otro' },
      { recipientName: 'Beatriz' },
    ];

    for (const change of changes) {
      const retry = world.useCase.execute({ ...original, ...change });
      await expect(retry).rejects.toBeInstanceOf(OrderIdempotencyConflictError);
    }
    expect([world.store.orders.size, world.directory.size]).toEqual([1, 1]);
  });
}

function orderingCases(): void {
  it('OL «Same lines in another order»: las líneas al revés devuelven el pedido original', async () => {
    const world = setup();
    const lines = [lineOf(world, 1), lineOf(world, 2)];
    const original = command(world, { lines });
    const first = await world.useCase.execute(original);
    const again = await world.useCase.execute({ ...original, lines: [...lines].reverse() });

    expect([again.order.id, again.replayed]).toEqual([first.order.id, true]);
  });
}

// Emite un carrito con las líneas dadas y devuelve su código.
async function issueCart(world: World, lines: PlaceOrderLine[], ref: string | null = null) {
  const limits = { maxLines: 10, maxUnits: 10, ttlSeconds: 86400 };
  const code = CartCode.generate();
  const refVo = ref === null ? null : Ref.of(ref);
  await world.carts.insert(Cart.issue({ code, lines, ref: refVo }, world.clock.now(), limits));
  return code;
}

// Un pedido con el código de un carrito de una línea.
async function withCart(world: World, change: Partial<PlaceOrderCommand> = {}, ref?: string) {
  const code = await issueCart(world, [lineOf(world, 1)], ref ?? null);
  return { code, same: command(world, { cartCode: code.value, lines: null, ...change }) };
}

const cartOrderCount = (world: World): number => world.store.orders.size;

function cartRetryCases(): void {
  it('OL «Sequential retry after the cart code was consumed»: el reintento recibe su pedido', async () => {
    const world = setup();
    const { same } = await withCart(world);
    const first = await world.useCase.execute(same);
    const again = await world.useCase.execute(same);

    expect([again.order.id, again.replayed]).toEqual([first.order.id, true]);
  });

  it('OL «Same key at the same time with the same cart code»: las dos reciben el mismo pedido', async () => {
    const world = setup();
    const { same } = await withCart(world);
    const [one, two] = await Promise.all([
      world.useCase.execute(same),
      world.useCase.execute(same),
    ]);

    expect(two.order.id).toBe(one.order.id);
    expect(cartOrderCount(world)).toBe(1);
  });
}

function cartRefCases(): void {
  it('OL «Both refs»: manda el ref del carrito', async () => {
    const world = setup();
    const { same } = await withCart(world, { ref: 'otro' }, 'live-nov');
    const result = await world.useCase.execute(same);

    expect(result.order.ref).toBe('live-nov');
  });

  it('OL «Ref from the cart»: el pedido conserva el ref de su carrito', async () => {
    const world = setup();
    const { same } = await withCart(world, {}, 'live-dic');
    const result = await world.useCase.execute(same);

    expect(result.order.ref).toBe('live-dic');
  });

  it('OL «Variant unpublished after the cart was issued»: 422 en cartLines[1].variantId sin gastar el código', async () => {
    const world = setup();
    const lines = [lineOf(world, 1), { variantId: variant(world, 35000, false), units: 1 }];
    const code = await issueCart(world, lines);

    const fields = await fieldsOfError(world, { cartCode: code.value, lines: null });
    expect(fields).toEqual(['cartLines[1].variantId']);
    expect((await world.carts.findByCode(code))?.consumedAt).toBeNull();
    expect(cartOrderCount(world)).toBe(0);
  });
}

// Una espera con el error que lanza `execute` con ese código.
async function refusedWith(world: World, cartCode: string) {
  const refused = world.useCase.execute(command(world, { cartCode, lines: null }));
  return refused.catch((error: unknown) => error);
}

function cartRefusedCases(): void {
  it('CC «Unknown code on create»: un código que no existe da CartCodeNotFoundError sin pedido', async () => {
    const world = setup();

    expect(await refusedWith(world, CartCode.generate().value)).toBeInstanceOf(
      CartCodeNotFoundError
    );
    expect([cartOrderCount(world), world.directory.size]).toEqual([0, 0]);
  });

  it('CC «Malformed code on create»: ABC da CartCodeNotFoundError sin leer la base ni registrar', async () => {
    const world = setup();
    const read = vi.spyOn(world.carts, 'findByCode');

    expect(await refusedWith(world, 'ABC')).toBeInstanceOf(CartCodeNotFoundError);
    expect(read).not.toHaveBeenCalled();
    expect([cartOrderCount(world), world.directory.size]).toEqual([0, 0]);
  });

  it('CC «Expired code (al crear)»: con 24 h exactas da CartCodeExpiredError', async () => {
    const world = setup();
    const { same } = await withCart(world);
    world.clock.advance(24 * 60 * 60 * 1000);

    await expect(world.useCase.execute(same)).rejects.toBeInstanceOf(CartCodeExpiredError);
    expect(cartOrderCount(world)).toBe(0);
  });
}

function cartConsumedCases(): void {
  it('CC «Consumed code rejected» y OL «Customer not registered when the cart code is refused»', async () => {
    const world = setup();
    const { code, same } = await withCart(world);
    await world.useCase.execute(same);
    const other = command(world, { cartCode: code.value, lines: null });
    const newPhone = { ...other, customer: { phone: '+59170000009', name: null } };

    await expect(world.useCase.execute(newPhone)).rejects.toBeInstanceOf(CartCodeConsumedError);
    expect([cartOrderCount(world), world.directory.size]).toEqual([1, 1]);
  });

  it('CC «Order refused by the pair limit»: el código sigue vigente', async () => {
    const world = setup();
    const code = await issueCart(world, [lineOf(world, 3)]);
    const refused = world.useCase.execute(
      command(world, { source: 'AGENT', createdBy: null, cartCode: code.value, lines: null })
    );

    await expect(refused).rejects.toBeInstanceOf(PairLimitExceededError);
    expect((await world.carts.findByCode(code))?.consumedAt).toBeNull();
    expect(cartOrderCount(world)).toBe(0);
  });
}

describe('PlaceOrderUseCase, crear con líneas', () => {
  orderCases();
  resultCases();
  customerCases();
  variantCases();
  capCases();
  staffCases();
  webCapCases();
  guardCases();
  accountGuardCases();
  accountLimitCases();
  webHoldCases();
  waitCases();
  simultaneousCases();
  retryCases();
  capRetryCases();
  conflictCases();
  orderingCases();
  cartRetryCases();
  cartRefCases();
  cartRefusedCases();
  cartConsumedCases();
});
