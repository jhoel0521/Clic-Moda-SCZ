import { createHash, randomUUID } from 'node:crypto';
import { Order } from '../domain/entities/order.entity.js';
import { OrderIdempotencyConflictError } from '../domain/errors/order.errors.js';
import type { CartsRepository } from '../domain/carts.repository.port.js';
import type { OrdersRepository } from '../domain/orders.repository.port.js';
import type { CartCode } from '../domain/value-objects/cart-code.vo.js';
import type { OrderSource } from '../domain/value-objects/order-values.js';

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
  eventsOf(orderId: string): Promise<StoredEvent[]>;
}
type Factory = () => Promise<OrdersWorld> | OrdersWorld;

const NOW = new Date('2026-12-02T10:00:00.000Z');
let sequence = 0;

// Una clave con el formato de idempotencia (8 a 64 caracteres) distinta cada vez.
const newKey = (): string => `pedido-${String(++sequence).padStart(6, '0')}`;
const hashOf = (text: string): string => createHash('sha256').update(text).digest('hex');

interface PlaceSpec {
  customerId: string;
  units?: number;
  source?: OrderSource;
  cartCode?: CartCode | null;
}

// Un pedido nuevo `RESERVING` de una línea, con ids que la base acepta.
async function placed(world: OrdersWorld, spec: PlaceSpec): Promise<Order> {
  const line = {
    ...{ lineNo: 1, variantId: await world.newVariant(), sku: 'SKU-1', priceCents: 35000 },
    ...{ units: spec.units ?? 1, reservationId: randomUUID() },
  };
  return Order.place(
    {
      ...{ id: randomUUID(), customerId: spec.customerId, source: spec.source ?? 'STAFF' },
      ...{ deliveryMode: 'PICKUP', ref: null, recipientName: null, createdBy: null },
      ...{ cartCode: spec.cartCode ?? null, lines: [line] },
    },
    NOW
  );
}

interface CreateSpec {
  key?: string;
  content?: string;
  pairLimit?: number | null;
  cartCode?: CartCode | null;
}

// `create` con la clave y el contenido dados (el contenido da la huella).
function createWith(world: OrdersWorld, order: Order, spec: CreateSpec = {}) {
  const key = spec.key ?? newKey();
  const idempotency = { key, requestHash: hashOf(spec.content ?? key) };
  const guard = { idempotency, pairLimit: spec.pairLimit ?? null, cartCode: spec.cartCode ?? null };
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

    expect((await world.orders.findByIdempotencyKey('clave-de-prueba-1'))?.id).toBe(order.id);
    expect(await world.orders.findByIdempotencyKey('clave-de-prueba-2')).toBeNull();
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
export function ordersCreateContract(label: string, make: Factory): void {
  describe(`OrdersRepository, creación (${label})`, () => {
    createCases(make);
    eventCases(make);
    keyCases(make);
    replayCases(make);
  });
}
