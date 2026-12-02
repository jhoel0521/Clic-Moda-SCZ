import { Order } from '../domain/entities/order.entity.js';
import {
  OrderIdempotencyConflictError,
  OrderNotFoundError,
} from '../domain/errors/order.errors.js';
import type { CreateGuard, OrdersRepository } from '../domain/orders.repository.port.js';
import { OPEN_STATUSES } from '../domain/value-objects/order-values.js';
import { InMemoryOrdersStore } from './in-memory-orders-store.js';

// `Order` cambia sus líneas por dentro: el fake guarda y devuelve copias, así lo que una prueba o un
// caso de uso haga con un pedido devuelto no cambia lo guardado.
const copyOf = (order: Order): Order => Order.restore(order.snapshot());

// Fake en memoria del puerto, sobre `InMemoryOrdersStore`. El contrato garantiza que se comporta
// igual que la implementación con Postgres. Cada operación guarda sin esperar nada a mitad, así dos
// llamadas a la vez se ejecutan una detrás de otra, como con el bloqueo de la fila.
export class InMemoryOrdersRepository implements OrdersRepository {
  private modifyCalls = 0;
  private failOnCall: number | null = null;

  constructor(private readonly store: InMemoryOrdersStore = new InMemoryOrdersStore()) {}

  // Hace que la llamada número `n` a `modify`, contada desde ahora, lance después de `fn` sin
  // guardar nada (la usa la prueba de una caída entre dos `modify` de un mismo caso de uso).
  failModifyOnCall(n: number): void {
    this.modifyCalls = 0;
    this.failOnCall = n;
  }

  async create(order: Order, guard: CreateGuard): Promise<{ order: Order; replayed: boolean }> {
    const { key, requestHash } = guard.idempotency;
    const known = this.store.idempotency.get(key);
    if (known) return this.replay(known, requestHash);
    order.assignNumber(this.store.nextNumber());
    this.save(order);
    this.store.idempotency.set(key, { orderId: order.id, requestHash });
    return { order: copyOf(order), replayed: false };
  }

  async findByIdempotencyKey(key: string): Promise<Order | null> {
    const known = this.store.idempotency.get(key);
    return known ? this.findById(known.orderId) : null;
  }

  async modify<T>(id: string, fn: (order: Order) => T): Promise<{ order: Order; result: T }> {
    const failing = this.countsAsFailure();
    const stored = this.store.orders.get(id);
    if (!stored) throw new OrderNotFoundError();
    const working = copyOf(stored);
    const result = fn(working);
    if (failing) throw new Error('modify falló a propósito (prueba)');
    this.save(working);
    return { order: copyOf(working), result };
  }

  async findById(id: string): Promise<Order | null> {
    const stored = this.store.orders.get(id);
    return stored ? copyOf(stored) : null;
  }

  async findIdByReservationId(reservationId: string): Promise<string | null> {
    const found = [...this.store.orders.values()].find((order) =>
      order.lines.some((line) => line.reservationId === reservationId)
    );
    return found?.id ?? null;
  }

  async findForReconciliation(afterId: string | null, limit: number): Promise<string[]> {
    return [...this.store.orders.values()]
      .filter((order) => (OPEN_STATUSES as readonly string[]).includes(order.status))
      .map((order) => order.id)
      .filter((id) => afterId === null || id > afterId)
      .sort()
      .slice(0, limit);
  }

  // Guarda una copia del pedido y publica los eventos que acumuló.
  private save(order: Order): void {
    this.store.published.push(...order.pullEvents());
    this.store.orders.set(order.id, copyOf(order));
  }

  private replay(
    known: { orderId: string; requestHash: string },
    requestHash: string
  ): { order: Order; replayed: boolean } {
    if (known.requestHash !== requestHash) throw new OrderIdempotencyConflictError();
    const original = this.store.orders.get(known.orderId) as Order;
    return { order: copyOf(original), replayed: true };
  }

  private countsAsFailure(): boolean {
    this.modifyCalls += 1;
    return this.failOnCall !== null && this.modifyCalls === this.failOnCall;
  }
}
