import { Order } from '../domain/entities/order.entity.js';
import {
  CartCodeConsumedError,
  CartCodeExpiredError,
  CartCodeNotFoundError,
  OrderIdempotencyConflictError,
  AccountPairLimitExceededError,
  OrderNotFoundError,
  PairLimitExceededError,
  WebHoldLimitReachedError,
} from '../domain/errors/order.errors.js';
import type { CreateGuard, OrdersRepository } from '../domain/orders.repository.port.js';
import type { CartCode } from '../domain/value-objects/cart-code.vo.js';
import type { OrderLinkCode } from '../domain/value-objects/order-link-code.vo.js';
import { OPEN_STATUSES } from '../domain/value-objects/order-values.js';
import { InMemoryOrdersStore } from './in-memory-orders-store.js';

// `Order` cambia sus líneas por dentro: el fake guarda y devuelve copias, así lo que una prueba o un
// caso de uso haga con un pedido devuelto no cambia lo guardado.
const copyOf = (order: Order): Order => Order.restore(order.snapshot());

const HELD_STATUSES: readonly string[] = ['CANCELLED', 'EXPIRED', 'REJECTED'];

// D8: los abiertos, y los cerrados con una línea ACTIVE (una reserva ACTIVE o FROZEN que retienen).
function walkedForReconciliation(order: Order): boolean {
  if ((OPEN_STATUSES as readonly string[]).includes(order.status)) return true;
  return HELD_STATUSES.includes(order.status) && order.lines.some((l) => l.status === 'ACTIVE');
}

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

  // Los pasos de D8, en su orden: la clave, el tope de pares, el de la cuenta, el global de la web, el código y el guardado. Una
  // falla en un paso no deja nada de los siguientes.
  async create(
    order: Order,
    guard: CreateGuard,
    now: Date
  ): Promise<{ order: Order; replayed: boolean }> {
    const { key, requestHash } = guard.idempotency;
    const known = this.store.idempotency.get(key);
    if (known) return this.replay(known, requestHash);
    if (guard.pairLimit !== null) this.checkPairLimit(order, guard.pairLimit);
    if (guard.account) this.checkAccountPairLimit(order, guard.account);
    if (guard.webHoldLimit !== null) this.checkWebHold(order, guard.webHoldLimit);
    if (guard.cartCode) this.consumeCode(guard.cartCode, order.id, now);
    order.assignNumber(this.store.nextNumber());
    this.save(order);
    if (guard.account) this.store.accounts.set(order.id, guard.account.id);
    this.store.idempotency.set(key, { orderId: order.id, requestHash });
    return { order: copyOf(order), replayed: false };
  }

  async findByIdempotencyKey(key: string, requestHash: string): Promise<Order | null> {
    const known = this.store.idempotency.get(key);
    if (!known) return null;
    return this.replay(known, requestHash).order;
  }

  async modify<T>(
    id: string,
    fn: (order: Order) => T,
    _now?: Date
  ): Promise<{ order: Order; result: T }> {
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

  async findIdByLinkCode(code: OrderLinkCode): Promise<string | null> {
    const found = [...this.store.orders.values()].find((order) => order.linkCode.equals(code));
    return found?.id ?? null;
  }

  async findForReconciliation(afterId: string | null, limit: number): Promise<string[]> {
    return [...this.store.orders.values()]
      .filter((order) => walkedForReconciliation(order))
      .map((order) => order.id)
      .filter((id) => afterId === null || id > afterId)
      .sort()
      .slice(0, limit);
  }

  // Guarda una copia del pedido, publica los eventos que acumuló y anota su historial de entrega.
  private save(order: Order): void {
    this.store.published.push(...order.pullEvents());
    const log = order.pullLog().map((entry) => ({ ...entry, orderId: order.id }));
    this.store.deliveryLog.push(...log);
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

  // Cuenta las unidades de la clienta en pedidos abiertos de cualquier origen, más las del nuevo.
  private checkPairLimit(order: Order, limit: number): void {
    const units = (list: Order) => list.lines.reduce((total, line) => total + line.units, 0);
    const held = [...this.store.orders.values()]
      .filter((other) => other.customerId === order.customerId)
      .filter((other) => (OPEN_STATUSES as readonly string[]).includes(other.status))
      .reduce((total, other) => total + units(other), 0);
    if (held + units(order) > limit) throw new PairLimitExceededError();
  }

  // Pares de los pedidos abiertos de la cuenta, más los del nuevo, contra el tope de la cuenta (D11).
  private checkAccountPairLimit(order: Order, account: { id: string; pairLimit: number }): void {
    const units = (list: Order) => list.lines.reduce((total, line) => total + line.units, 0);
    const held = [...this.store.orders.values()]
      .filter((other) => this.store.accounts.get(other.id) === account.id)
      .filter((other) => (OPEN_STATUSES as readonly string[]).includes(other.status))
      .reduce((total, other) => total + units(other), 0);
    if (held + units(order) > account.pairLimit) throw new AccountPairLimitExceededError();
  }

  // Pares de pedidos WEB en RESERVING o RESERVED, más los del nuevo, contra el tope global (D4).
  private checkWebHold(order: Order, limit: number): void {
    const units = (list: Order) => list.lines.reduce((total, line) => total + line.units, 0);
    const held = [...this.store.orders.values()]
      .filter((other) => other.source === 'WEB')
      .filter((other) => other.status === 'RESERVING' || other.status === 'RESERVED')
      .reduce((total, other) => total + units(other), 0);
    if (held + units(order) > limit) throw new WebHoldLimitReachedError();
  }

  // Un código consumido o vencido (`expires_at <= now`) o inexistente lanza su error.
  private consumeCode(code: CartCode, orderId: string, now: Date): void {
    const cart = this.store.carts.get(code.value);
    if (!cart) throw new CartCodeNotFoundError();
    const status = cart.statusAt(now);
    if (status === 'CONSUMED') throw new CartCodeConsumedError();
    if (status === 'EXPIRED') throw new CartCodeExpiredError();
    this.store.consume(code, orderId, now);
  }

  private countsAsFailure(): boolean {
    this.modifyCalls += 1;
    return this.failOnCall !== null && this.modifyCalls === this.failOnCall;
  }
}
