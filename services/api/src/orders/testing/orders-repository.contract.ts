import { createHash, randomUUID } from 'node:crypto';
import { Order } from '../domain/entities/order.entity.js';
import { Cart } from '../domain/entities/cart.entity.js';
import {
  AccountPairLimitExceededError,
  CartCodeConsumedError,
  CartCodeExpiredError,
  CartCodeNotFoundError,
  OrderIdempotencyConflictError,
  OrderNotFoundError,
  PairLimitExceededError,
  WebHoldLimitReachedError,
} from '../domain/errors/order.errors.js';
import type { CartsRepository } from '../domain/carts.repository.port.js';
import type { CreateGuard, OrdersRepository } from '../domain/orders.repository.port.js';
import { CartCode } from '../domain/value-objects/cart-code.vo.js';
import { DeliveryAddress } from '../domain/value-objects/delivery-address.vo.js';
import { OrderLinkCode } from '../domain/value-objects/order-link-code.vo.js';
import type { OrderSource } from '../domain/value-objects/order-values.js';
import { at, snap, STAFF_ID } from './order-builders.js';

// Un evento guardado con el pedido: su tipo y lo que lleva.
export interface StoredEvent {
  type: string;
  payload: Record<string, unknown>;
}

// El mundo del contrato: los repositorios, ids que la base acepta (una clienta y una variante) y los
// eventos que se guardaron con un pedido.
export interface OrdersWorld {
  orders: OrdersRepository;
  carts: CartsRepository;
  newCustomer(): Promise<string>;
  newVariant(): Promise<string>;
  // Una cuenta de clienta con un id que la base acepta, y la cuenta con que quedó un pedido (o nulo).
  newAccount(): Promise<string>;
  accountOf(orderId: string): Promise<string | null>;
  eventsOf(orderId: string): Promise<StoredEvent[]>;
}
type Factory = () => Promise<OrdersWorld> | OrdersWorld;

const NOW = new Date('2026-12-02T10:00:00.000Z');
let sequence = 0;

// Una clave con el formato de idempotencia (8 a 64 caracteres) distinta cada vez.
const newKey = (): string => `pedido-${String(++sequence).padStart(6, '0')}`;
const hashOf = (text: string): string => createHash('sha256').update(text).digest('hex');

export interface PlaceSpec {
  customerId: string;
  units?: number;
  source?: OrderSource;
  cartCode?: CartCode | null;
  account?: CreateGuard['account'];
}

// Un pedido nuevo `RESERVING` de una línea, con ids que la base acepta.
export async function placed(world: OrdersWorld, spec: PlaceSpec): Promise<Order> {
  const line = {
    ...{ lineNo: 1, variantId: await world.newVariant(), sku: 'SKU-1', priceCents: 35000 },
    ...{ units: spec.units ?? 1, reservationId: randomUUID() },
  };
  return Order.place(
    {
      ...{ id: randomUUID(), customerId: spec.customerId, source: spec.source ?? 'STAFF' },
      ...{ deliveryMode: 'PICKUP', ref: null, recipientName: null, createdBy: null },
      ...{ cartCode: spec.cartCode ?? null, linkCode: OrderLinkCode.generate(), lines: [line] },
    },
    NOW
  );
}

export interface CreateSpec {
  key?: string;
  content?: string;
  pairLimit?: number | null;
  webHoldLimit?: number | null;
  cartCode?: CartCode | null;
  account?: CreateGuard['account'];
}

// `create` con la clave y el contenido dados (el contenido da la huella).
export function createWith(world: OrdersWorld, order: Order, spec: CreateSpec = {}) {
  const key = spec.key ?? newKey();
  const idempotency = { key, requestHash: hashOf(spec.content ?? key) };
  const guard = {
    ...{ idempotency, pairLimit: spec.pairLimit ?? null, account: spec.account ?? null },
    ...{ webHoldLimit: spec.webHoldLimit ?? null, cartCode: spec.cartCode ?? null },
  };
  return world.orders.create(order, guard, NOW);
}

function createCases(make: Factory): void {
  it('crea un pedido RESERVING con número', async () => {
    const world = await make();
    const order = await placed(world, { customerId: await world.newCustomer() });
    const created = await createWith(world, order);

    expect(created.replayed).toBe(false);
    expect(created.order.status).toBe('RESERVING');
    expect(created.order.number).toBeGreaterThan(0);
    const found = await world.orders.findById(order.id);
    expect(found?.number).toBe(created.order.number);
    expect(found?.lines).toHaveLength(1);
  });

  it('dos pedidos seguidos tienen números crecientes', async () => {
    const world = await make();
    const customerId = await world.newCustomer();
    const first = await createWith(world, await placed(world, { customerId }));
    const second = await createWith(world, await placed(world, { customerId }));

    expect(second.order.number).toBeGreaterThan(first.order.number as number);
  });
}

function linkCodeCases(make: Factory): void {
  it('guarda el código de enlace, lo devuelve y lo encuentra por él', async () => {
    const world = await make();
    const order = await placed(world, { customerId: await world.newCustomer() });
    const created = await createWith(world, order);

    expect(created.order.linkCode.equals(order.linkCode)).toBe(true);
    expect((await world.orders.findById(order.id))?.linkCode.value).toBe(order.linkCode.value);
    expect(await world.orders.findIdByLinkCode(order.linkCode)).toBe(order.id);
  });

  it('un código de enlace que no existe da null', async () => {
    const world = await make();
    await createWith(world, await placed(world, { customerId: await world.newCustomer() }));

    expect(await world.orders.findIdByLinkCode(OrderLinkCode.generate())).toBeNull();
  });
}

function eventCases(make: Factory): void {
  it('guarda order.placed con el cambio', async () => {
    const world = await make();
    const order = await placed(world, { customerId: await world.newCustomer() });
    const created = await createWith(world, order);

    const events = await world.eventsOf(order.id);
    expect(events.map((event) => event.type)).toEqual(['order.placed']);
    expect(events[0]?.payload).toMatchObject({ orderId: order.id, number: created.order.number });
    expect(events[0]?.payload.lines).toHaveLength(1);
  });
}

function keyCases(make: Factory): void {
  it('findByIdempotencyKey encuentra el pedido por su clave', async () => {
    const world = await make();
    const order = await placed(world, { customerId: await world.newCustomer() });
    await createWith(world, order, { key: 'clave-de-prueba-1' });

    const found = await world.orders.findByIdempotencyKey(
      'clave-de-prueba-1',
      hashOf('clave-de-prueba-1')
    );
    expect(found?.id).toBe(order.id);
    expect(await world.orders.findByIdempotencyKey('clave-de-prueba-2', hashOf('x'))).toBeNull();
  });

  it('findByIdempotencyKey con otra huella lanza OrderIdempotencyConflictError', async () => {
    const world = await make();
    const order = await placed(world, { customerId: await world.newCustomer() });
    await createWith(world, order, { key: 'clave-de-prueba-3' });
    const other = world.orders.findByIdempotencyKey('clave-de-prueba-3', hashOf('otro'));

    await expect(other).rejects.toBeInstanceOf(OrderIdempotencyConflictError);
  });
}

// LK «Same order repeated»: repetir la clave devuelve el pedido original con su mismo código.
function replayLinkCodeCases(make: Factory): void {
  it('la misma clave devuelve el pedido con su mismo código de enlace', async () => {
    const world = await make();
    const customerId = await world.newCustomer();
    const first = await placed(world, { customerId });
    await createWith(world, first, { key: 'clave-repetida-3', content: 'A' });
    const again = await placed(world, { customerId });
    const replay = await createWith(world, again, { key: 'clave-repetida-3', content: 'A' });

    expect(replay.order.linkCode.value).toBe(first.linkCode.value);
    expect(await world.orders.findIdByLinkCode(again.linkCode)).toBeNull();
  });
}

function replayCases(make: Factory): void {
  it('la misma clave con el mismo contenido devuelve el original con replayed true', async () => {
    const world = await make();
    const customerId = await world.newCustomer();
    const first = await placed(world, { customerId });
    await createWith(world, first, { key: 'clave-repetida-1', content: 'A' });
    const again = await placed(world, { customerId });
    const replay = await createWith(world, again, { key: 'clave-repetida-1', content: 'A' });

    expect(replay.replayed).toBe(true);
    expect(replay.order.id).toBe(first.id);
    expect(await world.orders.findById(again.id)).toBeNull();
  });

  it('la misma clave con otro contenido da OrderIdempotencyConflictError sin crear', async () => {
    const world = await make();
    const customerId = await world.newCustomer();
    await createWith(world, await placed(world, { customerId }), { key: 'clave-repetida-2' });
    const other = await placed(world, { customerId });
    const retry = createWith(world, other, { key: 'clave-repetida-2', content: 'otro' });

    await expect(retry).rejects.toBeInstanceOf(OrderIdempotencyConflictError);
    expect(await world.orders.findById(other.id)).toBeNull();
  });
}

// Contrato de creación de `OrdersRepository`: lo cumplen el fake y la implementación con Postgres.
// Con `replay: false` quedan fuera la búsqueda por clave, la repetición y el conflicto.
export function ordersCreateContract(
  label: string,
  make: Factory,
  options: { replay: boolean } = { replay: true }
): void {
  describe(`OrdersRepository, creación (${label})`, () => {
    createCases(make);
    linkCodeCases(make);
    eventCases(make);
    if (!options.replay) return;
    keyCases(make);
    replayCases(make);
    replayLinkCodeCases(make);
  });
}

export type SeedStatus =
  'RESERVING' | 'RESERVED' | 'CONFIRMING' | 'PAID' | 'EXPIRED' | 'CANCELLED' | 'REJECTED';

const reservationOf = (order: Order): string =>
  (order.lines[0] as Order['lines'][number]).reservationId;

// RESERVED y, con el pago anotado y las reservas congeladas, CONFIRMING.
function toConfirming(order: Order, reservationId: string): void {
  order.reconcile([snap(reservationId, 1, 'ACTIVE')], NOW, NOW, 120);
  const frozen = [snap(reservationId, 1, 'FROZEN', { frozenUntil: at(900) })];
  order.confirmPayment(STAFF_ID, frozen, NOW, () => randomUUID());
  order.completeConfirmation(true, [reservationId], STAFF_ID, frozen, NOW, () => randomUUID());
}

// Cómo lleva la prueba un pedido `RESERVING` a cada estado, solo con `modify` (vale con Postgres).
const MOVES: Partial<Record<SeedStatus, (order: Order, reservationId: string) => unknown>> = {
  RESERVED: (o, r) => o.reconcile([snap(r, 1, 'ACTIVE')], NOW, NOW, 120),
  PAID: (o, r) => o.reconcile([snap(r, 1, 'SOLD')], NOW, NOW, 120),
  EXPIRED: (o, r) => o.reconcile([snap(r, 1, 'EXPIRED')], NOW, NOW, 120),
  CANCELLED: (o) => o.cancel([], STAFF_ID, NOW),
  CONFIRMING: toConfirming,
  REJECTED: (o, r) =>
    o.reconcile([snap(r, 1, 'REJECTED', { rejectReason: 'INSUFFICIENT_STOCK' })], NOW, NOW, 120),
};

// Crea un pedido (sin tope ni código) y lo lleva a `status`.
export async function seeded(
  world: OrdersWorld,
  status: SeedStatus,
  spec: PlaceSpec
): Promise<Order> {
  const order = await placed(world, spec);
  await createWith(world, order, { account: spec.account });
  const move = MOVES[status];
  const reservationId = reservationOf(order);
  if (move) await world.orders.modify(order.id, (o) => move(o, reservationId), NOW);
  return order;
}

// Un carrito emitido `ageSeconds` antes de NOW con vida de 60 s: vence en NOW si `ageSeconds` es 60.
async function issuedCart(world: OrdersWorld, ageSeconds = 0): Promise<CartCode> {
  const code = CartCode.generate();
  const lines = [{ variantId: await world.newVariant(), units: 1 }];
  const limits = { maxLines: 10, maxUnits: 10, ttlSeconds: 60 };
  const at = new Date(NOW.getTime() - ageSeconds * 1000);
  await world.carts.insert(Cart.issue({ code, lines, ref: null }, at, limits));
  return code;
}

const exists = async (world: OrdersWorld, order: Order): Promise<boolean> =>
  (await world.orders.findById(order.id)) !== null;

// Un pedido `AGENT` de `units` pares con tope 2: el pedido y la promesa de crearlo.
async function agentCreate(world: OrdersWorld, customerId: string, units: number) {
  const order = await placed(world, { customerId, units, source: 'AGENT' });
  return { order, result: createWith(world, order, { pairLimit: 2 }) };
}

function capRejectCases(make: Factory): void {
  it('2 abiertos más 1 con límite 2 se rechaza', async () => {
    const world = await make();
    const customerId = await world.newCustomer();
    await (
      await agentCreate(world, customerId, 1)
    ).result;
    await (
      await agentCreate(world, customerId, 1)
    ).result;
    const third = await agentCreate(world, customerId, 1);

    await expect(third.result).rejects.toBeInstanceOf(PairLimitExceededError);
    expect(await exists(world, third.order)).toBe(false);
  });

  it('3 pares solos se rechazan', async () => {
    const world = await make();
    const { order, result } = await agentCreate(world, await world.newCustomer(), 3);

    await expect(result).rejects.toBeInstanceOf(PairLimitExceededError);
    expect(await exists(world, order)).toBe(false);
  });
}

function capStaffCases(make: Factory): void {
  it('un STAFF RESERVED de 2 pares cuenta', async () => {
    const world = await make();
    const customerId = await world.newCustomer();
    await seeded(world, 'RESERVED', { customerId, units: 2, source: 'STAFF' });
    const { result } = await agentCreate(world, customerId, 1);

    await expect(result).rejects.toBeInstanceOf(PairLimitExceededError);
  });
}

function capCountCases(make: Factory): void {
  it('PAID, EXPIRED y CANCELLED no cuentan (OL «Closed orders do not count»)', async () => {
    const world = await make();
    const customerId = await world.newCustomer();
    for (const status of ['PAID', 'EXPIRED', 'CANCELLED'] as const) {
      await seeded(world, status, { customerId, units: 2 });
    }
    const { order, result } = await agentCreate(world, customerId, 2);

    expect((await result).order.id).toBe(order.id);
  });

  it('pairLimit nulo no revisa', async () => {
    const world = await make();
    const order = await placed(world, { customerId: await world.newCustomer(), units: 5 });

    expect((await createWith(world, order)).order.id).toBe(order.id);
  });

  it('tres a la vez con límite 2 crean dos', async () => {
    const world = await make();
    const customerId = await world.newCustomer();
    const tries = await Promise.all([1, 2, 3].map(() => agentCreate(world, customerId, 1)));
    const settled = await Promise.allSettled(tries.map((attempt) => attempt.result));

    expect(settled.filter((entry) => entry.status === 'fulfilled')).toHaveLength(2);
    const rejected = settled.filter((entry) => entry.status === 'rejected');
    expect(rejected.map((entry) => entry.reason)).toEqual([expect.any(PairLimitExceededError)]);
  });
}

function capCases(make: Factory): void {
  capRejectCases(make);
  capStaffCases(make);
  capCountCases(make);
}

function replayCartCases(make: Factory): void {
  it('la repetición no cuenta para el tope ni toca el código', async () => {
    const world = await make();
    const customerId = await world.newCustomer();
    const cartCode = await issuedCart(world);
    const first = await placed(world, { customerId, units: 2, source: 'AGENT', cartCode });
    const spec = { key: 'clave-repetida-3', pairLimit: 2, cartCode };
    await createWith(world, first, spec);
    const again = await placed(world, { customerId, units: 2, source: 'AGENT', cartCode });
    const replay = await createWith(world, again, spec);

    expect([replay.replayed, replay.order.id]).toEqual([true, first.id]);
    expect((await world.carts.findByCode(cartCode))?.orderId).toBe(first.id);
  });

  it('la misma clave a la vez con el mismo código da el mismo pedido a las dos', async () => {
    const world = await make();
    const customerId = await world.newCustomer();
    const cartCode = await issuedCart(world);
    const spec = { key: 'clave-repetida-4', cartCode };
    const orders = await Promise.all([1, 2].map(() => placed(world, { customerId, cartCode })));
    const results = await Promise.all(orders.map((order) => createWith(world, order, spec)));

    expect(results[1]?.order.id).toBe(results[0]?.order.id);
    expect(results.map((result) => result.replayed).sort()).toEqual([false, true]);
  });
}

function consumeCases(make: Factory): void {
  it('consume el código en la misma transacción que crea el pedido', async () => {
    const world = await make();
    const cartCode = await issuedCart(world);
    const order = await placed(world, { customerId: await world.newCustomer(), cartCode });
    await createWith(world, order, { cartCode });

    const cart = await world.carts.findByCode(cartCode);
    expect([cart?.orderId, cart?.consumedAt?.getTime()]).toEqual([order.id, NOW.getTime()]);
    expect(await exists(world, order)).toBe(true);
  });

  it('un código consumido lanza CartCodeConsumedError y no crea nada', async () => {
    const world = await make();
    const customerId = await world.newCustomer();
    const cartCode = await issuedCart(world);
    await createWith(world, await placed(world, { customerId, cartCode }), { cartCode });
    const other = await placed(world, { customerId, cartCode });

    await expect(createWith(world, other, { cartCode })).rejects.toBeInstanceOf(
      CartCodeConsumedError
    );
    expect(await exists(world, other)).toBe(false);
  });
}

function refusedCodeCases(make: Factory): void {
  it('un código vencido (expires_at <= now) lanza CartCodeExpiredError y no crea nada', async () => {
    const world = await make();
    const cartCode = await issuedCart(world, 60);
    const order = await placed(world, { customerId: await world.newCustomer(), cartCode });

    await expect(createWith(world, order, { cartCode })).rejects.toBeInstanceOf(
      CartCodeExpiredError
    );
    expect(await exists(world, order)).toBe(false);
  });

  it('un código inexistente lanza CartCodeNotFoundError y no crea nada', async () => {
    const world = await make();
    const cartCode = CartCode.generate();
    const order = await placed(world, { customerId: await world.newCustomer(), cartCode });

    await expect(createWith(world, order, { cartCode })).rejects.toBeInstanceOf(
      CartCodeNotFoundError
    );
    expect(await exists(world, order)).toBe(false);
  });
}

function codeAndCapCases(make: Factory): void {
  it('con el tope rechazado el código sigue sin consumir', async () => {
    const world = await make();
    const customerId = await world.newCustomer();
    await seeded(world, 'RESERVED', { customerId, units: 2 });
    const cartCode = await issuedCart(world);
    const order = await placed(world, { customerId, source: 'AGENT', cartCode });

    const result = createWith(world, order, { pairLimit: 2, cartCode });
    await expect(result).rejects.toBeInstanceOf(PairLimitExceededError);
    expect((await world.carts.findByCode(cartCode))?.consumedAt).toBeNull();
  });

  it('dos claves distintas con el mismo código a la vez: una se crea y la otra no', async () => {
    const world = await make();
    const customerId = await world.newCustomer();
    const cartCode = await issuedCart(world);
    const orders = await Promise.all([1, 2].map(() => placed(world, { customerId, cartCode })));
    const settled = await Promise.allSettled(
      orders.map((order) => createWith(world, order, { cartCode }))
    );

    expect(settled.filter((entry) => entry.status === 'fulfilled')).toHaveLength(1);
    const rejected = settled.filter((entry) => entry.status === 'rejected');
    expect(rejected.map((entry) => entry.reason)).toEqual([expect.any(CartCodeConsumedError)]);
  });
}

// Un pedido WEB de `units` pares con el tope global dado: el pedido y la promesa de crearlo.
async function webCreate(world: OrdersWorld, units: number, spec: CreateSpec) {
  const customerId = await world.newCustomer();
  const order = await placed(world, { customerId, units, source: 'WEB' });
  return { order, result: createWith(world, order, spec) };
}

function webHoldRejectCases(make: Factory): void {
  it('WC «Global limit reached»: con 4 pares WEB RESERVED y tope 4, uno más se rechaza', async () => {
    const world = await make();
    await seeded(world, 'RESERVED', {
      customerId: await world.newCustomer(),
      units: 4,
      source: 'WEB',
    });
    const { order, result } = await webCreate(world, 1, { webHoldLimit: 4 });

    await expect(result).rejects.toBeInstanceOf(WebHoldLimitReachedError);
    expect(await exists(world, order)).toBe(false);
  });

  it('webHoldLimit nulo no cuenta', async () => {
    const world = await make();
    await seeded(world, 'RESERVED', {
      customerId: await world.newCustomer(),
      units: 9,
      source: 'WEB',
    });
    const { order, result } = await webCreate(world, 5, {});

    expect((await result).order.id).toBe(order.id);
  });
}

function webHoldCountCases(make: Factory): void {
  it('WC «Other orders do not count»: solo cuentan los WEB en RESERVING o RESERVED', async () => {
    const world = await make();
    await seeded(world, 'PAID', { customerId: await world.newCustomer(), units: 2, source: 'WEB' });
    await seeded(world, 'RESERVED', {
      customerId: await world.newCustomer(),
      units: 2,
      source: 'STAFF',
    });
    await seeded(world, 'RESERVED', {
      customerId: await world.newCustomer(),
      units: 2,
      source: 'WEB',
    });
    const { order, result } = await webCreate(world, 2, { webHoldLimit: 4 });

    expect((await result).order.id).toBe(order.id);
  });
}

function webHoldReplayCases(make: Factory): void {
  it('WC «Retry while the limit is full»: la misma clave y huella devuelven el pedido', async () => {
    const world = await make();
    const spec = { key: 'clave-repetida-web', webHoldLimit: 4 };
    const first = await webCreate(world, 1, spec);
    await first.result;
    await seeded(world, 'RESERVED', {
      customerId: await world.newCustomer(),
      units: 3,
      source: 'WEB',
    });
    const again = await webCreate(world, 1, spec);

    const replay = await again.result;
    expect([replay.replayed, replay.order.id]).toEqual([true, first.order.id]);
  });
}

function webHoldCases(make: Factory): void {
  webHoldRejectCases(make);
  webHoldCountCases(make);
  webHoldReplayCases(make);
}

// Una cuenta con su tope de 2 pares.
const accountOf = (id: string) => ({ id, pairLimit: 2 });

// Crea un pedido WEB de `units` pares de una clienta, con la cuenta y su tope; da el pedido y la promesa.
async function accountCreate(world: OrdersWorld, account: string, units: number, key?: string) {
  const order = await placed(world, {
    ...{ customerId: await world.newCustomer(), units, source: 'WEB' },
  });
  return { order, result: createWith(world, order, { account: accountOf(account), key }) };
}

function accountRejectCases(make: Factory): void {
  it('WC «Third pair of one account»: 2 pares apartados con un teléfono y 1 más con otro se rechaza', async () => {
    const world = await make();
    const account = await world.newAccount();
    await (
      await accountCreate(world, account, 2)
    ).result;
    const third = await accountCreate(world, account, 1);

    await expect(third.result).rejects.toBeInstanceOf(AccountPairLimitExceededError);
    expect(await exists(world, third.order)).toBe(false);
  });

  it('un tercer par de una cuenta se rechaza y otra cuenta no lo nota', async () => {
    const world = await make();
    const [account, other] = [await world.newAccount(), await world.newAccount()];
    await (
      await accountCreate(world, account, 2)
    ).result;
    const mine = await accountCreate(world, account, 1);
    // Se atiende el rechazo en el acto: mientras se crea el otro pedido no queda sin dueño.
    const mineSettled = expect(mine.result).rejects.toBeInstanceOf(AccountPairLimitExceededError);
    const theirs = await accountCreate(world, other, 2);

    await mineSettled;
    expect((await theirs.result).order.id).toBe(theirs.order.id);
  });
}

function accountCountCases(make: Factory): void {
  it('un pedido PAID de la cuenta no cuenta', async () => {
    const world = await make();
    const account = await world.newAccount();
    await seeded(world, 'PAID', {
      customerId: await world.newCustomer(),
      units: 2,
      source: 'WEB',
      account: accountOf(account),
    });
    const { order, result } = await accountCreate(world, account, 2);

    expect((await result).order.id).toBe(order.id);
  });
}

function accountOtherCases(make: Factory): void {
  it('un pedido sin cuenta no cuenta para ninguna cuenta', async () => {
    const world = await make();
    const account = await world.newAccount();
    await seeded(world, 'RESERVED', {
      customerId: await world.newCustomer(),
      units: 2,
      source: 'WEB',
    });
    const { order, result } = await accountCreate(world, account, 2);

    expect((await result).order.id).toBe(order.id);
  });
}

function accountRaceCases(make: Factory): void {
  it('tres a la vez de una cuenta con tope 2 crean dos', async () => {
    const world = await make();
    const account = await world.newAccount();
    const tries = await Promise.all([1, 2, 3].map(() => accountCreate(world, account, 1)));
    const settled = await Promise.allSettled(tries.map((attempt) => attempt.result));

    expect(settled.filter((entry) => entry.status === 'fulfilled')).toHaveLength(2);
    const rejected = settled.filter((entry) => entry.status === 'rejected');
    expect(rejected.map((entry) => entry.reason)).toEqual([
      expect.any(AccountPairLimitExceededError),
    ]);
  });
}

function accountReplayCases(make: Factory): void {
  it('WC «Retry while the account is full»: la misma clave devuelve el pedido original sin lanzar', async () => {
    const world = await make();
    const account = await world.newAccount();
    const first = await accountCreate(world, account, 2, 'clave-cuenta-llena');
    await first.result;
    const again = await accountCreate(world, account, 2, 'clave-cuenta-llena');

    const replay = await again.result;
    expect([replay.replayed, replay.order.id]).toEqual([true, first.order.id]);
    expect(await world.accountOf(first.order.id)).toBe(account);
  });

  it('el pedido creado guarda su cuenta y uno sin cuenta guarda null', async () => {
    const world = await make();
    const account = await world.newAccount();
    const withAccount = await accountCreate(world, account, 1);
    const plain = await placed(world, { customerId: await world.newCustomer() });
    await createWith(world, plain);

    expect((await withAccount.result).order.id).toBe(withAccount.order.id);
    expect(await world.accountOf(withAccount.order.id)).toBe(account);
    expect(await world.accountOf(plain.id)).toBeNull();
  });
}

function accountCases(make: Factory): void {
  accountRejectCases(make);
  accountCountCases(make);
  accountOtherCases(make);
  accountRaceCases(make);
  accountReplayCases(make);
}

function cartCases(make: Factory): void {
  replayCartCases(make);
  consumeCases(make);
  refusedCodeCases(make);
  codeAndCapCases(make);
}

// Contrato de las guardas de `create` (D8): el tope de pares, el de la cuenta, el tope global de la web y el código.
export function ordersGuardContract(label: string, make: Factory): void {
  describe(`OrdersRepository, guardas de creación (${label})`, () => {
    capCases(make);
    accountCases(make);
    webHoldCases(make);
    cartCases(make);
  });
}

// Una reserva `ACTIVE` de la única línea del pedido.
const activeOf = (order: Order) => snap(reservationOf(order), 1, 'ACTIVE');

// Un pedido nuevo `RESERVING` ya creado.
async function created(world: OrdersWorld): Promise<Order> {
  return seeded(world, 'RESERVING', { customerId: await world.newCustomer() });
}

const statusOf = async (world: OrdersWorld, order: Order) =>
  (await world.orders.findById(order.id))?.status;

const typesOf = async (world: OrdersWorld, order: Order) =>
  (await world.eventsOf(order.id)).map((event) => event.type);

function modifyApplyCases(make: Factory): void {
  it('modify aplica fn, guarda, publica y devuelve el resultado de fn', async () => {
    const world = await make();
    const order = await created(world);
    const run = (o: Order) => {
      o.reconcile([activeOf(o)], NOW, NOW, 120);
      return 'resultado de fn';
    };
    const done = await world.orders.modify(order.id, run, NOW);

    expect([done.result, done.order.status]).toEqual(['resultado de fn', 'RESERVED']);
    expect(await statusOf(world, order)).toBe('RESERVED');
    expect(await typesOf(world, order)).toEqual(['order.placed', 'order.reserved']);
  });

  it('modify de un id inexistente lanza OrderNotFoundError', async () => {
    const world = await make();
    const missing = world.orders.modify(randomUUID(), (o) => o.status, NOW);

    await expect(missing).rejects.toBeInstanceOf(OrderNotFoundError);
  });
}

function modifyFailureCases(make: Factory): void {
  it('si fn lanza no se guarda nada', async () => {
    const world = await make();
    const order = await created(world);
    const fails = world.orders.modify(
      order.id,
      (o) => {
        o.cancel([], STAFF_ID, NOW);
        throw new Error('fn falla');
      },
      NOW
    );

    await expect(fails).rejects.toThrow('fn falla');
    expect(await statusOf(world, order)).toBe('RESERVING');
    expect(await typesOf(world, order)).toEqual(['order.placed']);
  });
}

function modifySavedCases(make: Factory): void {
  it('modify guarda aunque el caso de uso lance después', async () => {
    const world = await make();
    const order = await created(world);
    const useCase = async () => {
      const cancel = (o: Order) => o.cancel([], STAFF_ID, NOW);
      const done = await world.orders.modify(order.id, cancel, NOW);
      if (done.result === 'DONE') throw new Error('el caso de uso falla después');
    };

    await expect(useCase()).rejects.toThrow('el caso de uso falla después');
    expect(await statusOf(world, order)).toBe('CANCELLED');
  });
}

function modifyClockCases(make: Factory): void {
  it('statusSince cambia solo en cada cambio de estado', async () => {
    const world = await make();
    const order = await created(world);
    const run = async (seconds: number, fn: (o: Order) => unknown) =>
      (await world.orders.modify(order.id, fn, at(seconds))).order.statusSince.getTime();
    const reserve = (o: Order) => o.reconcile([activeOf(o)], at(10), at(10), 120);

    expect(await run(10, reserve)).toBe(at(10).getTime());
    expect(await run(20, (o) => o.reconcile([activeOf(o)], at(20), at(20), 120))).toBe(
      at(10).getTime()
    );
    expect(await run(30, (o) => o.cancel([], STAFF_ID, at(30)))).toBe(at(30).getTime());
  });
}

function modifyUpdatedCases(make: Factory): void {
  it('updatedAt se guarda tal como lo deja el pedido', async () => {
    const world = await make();
    const order = await created(world);
    const run = async (seconds: number, fn: (o: Order) => unknown) =>
      (await world.orders.modify(order.id, fn, at(seconds))).order.updatedAt.getTime();

    expect(await run(10, (o) => o.reconcile([activeOf(o)], at(10), at(10), 120))).toBe(
      at(10).getTime()
    );
    expect(await run(20, (o) => o.reconcile([activeOf(o)], at(20), at(20), 120))).toBe(
      at(10).getTime()
    );
  });
}

function modifyCases(make: Factory): void {
  modifyApplyCases(make);
  modifyFailureCases(make);
  modifySavedCases(make);
  modifyClockCases(make);
  modifyUpdatedCases(make);
}

function readOneCases(make: Factory): void {
  it('findById devuelve el pedido con sus líneas', async () => {
    const world = await make();
    const order = await created(world);
    const found = await world.orders.findById(order.id);

    expect(found?.lines.map((line) => line.snapshot())).toEqual(
      order.lines.map((line) => line.snapshot())
    );
    expect(found?.lines[0]).toMatchObject({ lineNo: 1, status: 'REQUESTED', units: 1 });
  });

  it('lo devuelto es una copia', async () => {
    const world = await make();
    const order = await created(world);
    const found = (await world.orders.findById(order.id)) as Order;
    found.cancel([], STAFF_ID, NOW);

    expect(found.status).toBe('CANCELLED');
    expect(await statusOf(world, order)).toBe('RESERVING');
  });

  it('findIdByReservationId encuentra el pedido por la reserva vigente y da null con otra', async () => {
    const world = await make();
    const order = await created(world);

    expect(await world.orders.findIdByReservationId(reservationOf(order))).toBe(order.id);
    expect(await world.orders.findIdByReservationId(randomUUID())).toBeNull();
  });
}

const OPEN: SeedStatus[] = ['RESERVING', 'RESERVED', 'CONFIRMING'];
const CLOSED: SeedStatus[] = ['PAID', 'EXPIRED', 'CANCELLED', 'REJECTED'];

function reconciliationCasesA(make: Factory): void {
  it('findForReconciliation trae solo los abiertos, por id desde afterId y hasta el límite', async () => {
    const world = await make();
    const customerId = await world.newCustomer();
    const made = new Map<SeedStatus, Order>();
    for (const status of [...OPEN, ...CLOSED]) {
      made.set(status, await seeded(world, status, { customerId }));
    }
    const open = OPEN.map((status) => (made.get(status) as Order).id).sort();

    expect(await world.orders.findForReconciliation(null, 100)).toEqual(open);
    expect(await world.orders.findForReconciliation(open[0] as string, 100)).toEqual(open.slice(1));
    expect(await world.orders.findForReconciliation(null, 2)).toEqual(open.slice(0, 2));
    expect(await world.orders.findForReconciliation(open[2] as string, 100)).toEqual([]);
  });
}

function reconciliationCasesB(make: Factory): void {
  it('findForReconciliation trae también los cerrados con una línea ACTIVE, no los demás', async () => {
    const world = await make();
    const customerId = await world.newCustomer();
    for (const status of [...CLOSED, 'RESERVED'] as SeedStatus[]) {
      await seeded(world, status, { customerId });
    }
    const held = await seeded(world, 'RESERVED', { customerId });
    const read = [snap(reservationOf(held), 1, 'ACTIVE')];
    await world.orders.modify(held.id, (o) => o.cancel(read, STAFF_ID, NOW), NOW);
    const ids = await world.orders.findForReconciliation(null, 100);

    expect(ids).toContain(held.id);
    expect(ids).toHaveLength(2);
  });
}

function reconciliationCases(make: Factory): void {
  reconciliationCasesA(make);
  reconciliationCasesB(make);
}

function raceCases(make: Factory): void {
  it('carrera entre una conciliación y Confirmar pago: se conservan los dos efectos', async () => {
    const world = await make();
    const order = await seeded(world, 'RESERVED', { customerId: await world.newCustomer() });
    const expired = snap(reservationOf(order), 1, 'EXPIRED');
    const claim = world.orders.modify(order.id, (o) => o.claimPayment(STAFF_ID, NOW), NOW);
    const reconcile = world.orders.modify(
      order.id,
      (o) => o.reconcile([expired], NOW, NOW, 120),
      NOW
    );
    await Promise.all([claim, reconcile]);

    const found = (await world.orders.findById(order.id)) as Order;
    expect([found.status, found.lines[0]?.status]).toEqual(['EXPIRED', 'EXPIRED']);
    expect(found.paymentClaimedAt?.getTime()).toBe(NOW.getTime());
    expect(found.paymentClaimedBy).toBe(STAFF_ID);
  });
}

function readCases(make: Factory): void {
  readOneCases(make);
  reconciliationCases(make);
  raceCases(make);
}

const ADDRESS = DeliveryAddress.parse('Calle Sucre 123, Equipetrol') as DeliveryAddress;
const OTHER_ID = '44444444-4444-4444-8444-444444444444';

// Pasa el pedido a domicilio, con su dirección, o a recojo (que la borra aunque llegue una).
const toHome = (o: Order, now: Date) =>
  o.setDelivery({ mode: 'DELIVERY', address: ADDRESS }, STAFF_ID, now);
const toPickup = (o: Order, address: DeliveryAddress | null, now: Date) =>
  o.setDelivery({ mode: 'PICKUP', address }, STAFF_ID, now);

const NO_DELIVERY = {
  ...{ deliveryStatus: 'PENDING', preparedAt: null, preparedBy: null },
  ...{ deliveredAt: null, deliveredBy: null, deliveryAddress: null },
};

// Los seis campos de entrega de un pedido leído.
const deliveryOf = (order: Order) => ({
  ...{ deliveryStatus: order.deliveryStatus, preparedAt: order.preparedAt },
  ...{ preparedBy: order.preparedBy, deliveredAt: order.deliveredAt },
  ...{ deliveredBy: order.deliveredBy, deliveryAddress: order.deliveryAddress },
});

// Un pedido `PAID` de recojo por preparar ya creado.
async function paidOrder(world: OrdersWorld): Promise<Order> {
  return seeded(world, 'PAID', { customerId: await world.newCustomer() });
}

function deliveryReadCases(make: Factory): void {
  it('DL «New order»: un pedido nuevo se lee por preparar y sin datos de entrega', async () => {
    const world = await make();
    const order = await created(world);
    const found = (await world.orders.findById(order.id)) as Order;

    expect(deliveryOf(found)).toEqual(NO_DELIVERY);
  });

  it('un pedido PAID creado también empieza por preparar', async () => {
    const world = await make();
    const order = await paidOrder(world);
    const found = (await world.orders.findById(order.id)) as Order;

    expect([found.status, deliveryOf(found)]).toEqual(['PAID', NO_DELIVERY]);
  });
}

// Un PAID a domicilio con dirección ya preparado por `STAFF_ID` a las 2 h.
async function preparedHome(world: OrdersWorld): Promise<Order> {
  const order = await paidOrder(world);
  await world.orders.modify(order.id, (o) => toHome(o, at(60)), at(60));
  await world.orders.modify(order.id, (o) => o.markPrepared(STAFF_ID, at(120)), at(120));
  return order;
}

function deliveryStepCases(make: Factory): void {
  it('un PAID a domicilio con dirección, marcado preparado, se lee igual', async () => {
    const world = await make();
    const order = await preparedHome(world);
    const found = (await world.orders.findById(order.id)) as Order;

    expect(deliveryOf(found)).toEqual({
      ...NO_DELIVERY,
      ...{ deliveryStatus: 'PREPARED', preparedAt: at(120), preparedBy: STAFF_ID },
      deliveryAddress: ADDRESS.value,
    });
  });

  it('y marcado salió y entregado, se lee igual con las dos personas', async () => {
    const world = await make();
    const order = await preparedHome(world);
    await world.orders.modify(order.id, (o) => o.markSent(STAFF_ID, at(150)), at(150));
    await world.orders.modify(order.id, (o) => o.markDelivered(OTHER_ID, at(180)), at(180));
    const found = (await world.orders.findById(order.id)) as Order;

    expect(deliveryOf(found)).toMatchObject({
      ...{ deliveryStatus: 'DELIVERED', deliveredAt: at(180), deliveredBy: OTHER_ID },
      preparedBy: STAFF_ID,
    });
  });
}

function deliverySaveCases(make: Factory): void {
  it('modify de PICKUP a DELIVERY con dirección se lee igual, también antes del pago', async () => {
    const world = await make();
    const order = await seeded(world, 'RESERVED', { customerId: await world.newCustomer() });
    await world.orders.modify(order.id, (o) => toHome(o, NOW), NOW);
    const found = (await world.orders.findById(order.id)) as Order;

    expect([found.status, found.deliveryMode, found.deliveryAddress]).toEqual([
      ...['RESERVED', 'DELIVERY', ADDRESS.value],
    ]);
  });

  it('modify a PICKUP borra la dirección guardada', async () => {
    const world = await make();
    const order = await paidOrder(world);
    await world.orders.modify(order.id, (o) => toHome(o, NOW), NOW);
    await world.orders.modify(order.id, (o) => toPickup(o, ADDRESS, NOW), NOW);
    const found = (await world.orders.findById(order.id)) as Order;

    expect([found.deliveryMode, found.deliveryAddress]).toEqual(['PICKUP', null]);
  });
}

function deliveryRaceCases(make: Factory): void {
  it('DL «Delivered twice at the same time»: una sola persona queda como quien entregó', async () => {
    const world = await make();
    const order = await paidOrder(world);
    await world.orders.modify(order.id, (o) => o.markPrepared(STAFF_ID, at(60)), at(60));
    const deliver = (by: string) =>
      world.orders.modify(order.id, (o) => o.markDelivered(by, at(120)), at(120));
    const done = await Promise.all([deliver(STAFF_ID), deliver(OTHER_ID)]);

    expect(done.map((d) => d.result).sort()).toEqual(['DONE', 'SAME']);
    const found = (await world.orders.findById(order.id)) as Order;
    const winner = done.find((d) => d.result === 'DONE');
    expect([found.deliveryStatus, found.deliveredBy]).toEqual([
      'DELIVERED',
      winner?.order.deliveredBy,
    ]);
  });
}

function deliveryPickupRaceCases(make: Factory): void {
  it('preparar y pasar a recojo a la vez nunca deja un paso imposible', async () => {
    const world = await make();
    const order = await paidOrder(world);
    await world.orders.modify(order.id, (o) => toHome(o, NOW), NOW);
    const prepare = world.orders.modify(order.id, (o) => o.markPrepared(STAFF_ID, at(60)), at(60));
    const pickup = world.orders.modify(order.id, (o) => toPickup(o, null, at(60)), at(60));
    await Promise.all([prepare, pickup]);
    const found = (await world.orders.findById(order.id)) as Order;

    expect([found.deliveryStatus, found.deliveryMode, found.deliveryAddress]).toEqual([
      ...['PREPARED', 'PICKUP', null],
    ]);
  });
}

function deliveryCases(make: Factory): void {
  deliveryReadCases(make);
  deliveryStepCases(make);
  deliverySaveCases(make);
  deliveryRaceCases(make);
  deliveryPickupRaceCases(make);
}

// Contrato de `modify` y de las lecturas de `OrdersRepository` (D6 «Acciones directas»).
export function ordersModifyContract(label: string, make: Factory): void {
  describe(`OrdersRepository, modify y lecturas (${label})`, () => {
    modifyCases(make);
    readCases(make);
    deliveryCases(make);
  });
}
