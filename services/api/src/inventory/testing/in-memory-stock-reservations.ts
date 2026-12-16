import { StockReservation } from '../domain/entities/stock-reservation.entity.js';
import type {
  DueReservation,
  HolderReservationRow,
  StockReservationsRepository,
} from '../domain/stock-reservations.repository.port.js';
import { InMemoryStockStore } from './in-memory-stock-store.js';

// Fake en memoria del puerto, sobre `InMemoryStockStore.reservations`. La prueba de contrato garantiza
// que se comporta igual que la implementación con Postgres.
export class InMemoryStockReservations implements StockReservationsRepository {
  constructor(private readonly store: InMemoryStockStore = new InMemoryStockStore()) {}

  // Todas o ninguna (D3): se congela sobre copias y solo se guardan si todas se pudieron congelar.
  async freezeAll(holderRef: string, reservationIds: string[], now: Date): Promise<boolean> {
    const requested = [...new Set(reservationIds)].map((id) => this.ofHolder(id, holderRef));
    if (requested.some((reservation) => !reservation?.canFreeze(now))) return false;
    for (const reservation of requested as StockReservation[]) {
      reservation.freeze(now);
      this.store.reservations.set(reservation.id.value, reservation);
    }
    return true;
  }

  async holdForCollection(holderRef: string, now: Date, capSeconds: number): Promise<number> {
    return this.change(holderRef, (r) => r.holdForCollection(now, capSeconds));
  }

  async releaseCollectionHold(holderRef: string, now: Date, ttlSeconds: number): Promise<number> {
    return this.change(holderRef, (r) => r.releaseCollectionHold(now, ttlSeconds));
  }

  async extendForAttachment(
    holderRef: string,
    now: Date,
    extension: { seconds: number; capSeconds: number }
  ): Promise<number> {
    return this.change(holderRef, (r) =>
      r.extendForAttachment(now, extension.seconds, extension.capSeconds)
    );
  }

  // Aplica el cambio a una copia de cada reserva del titular y guarda las que cambiaron.
  private change(holderRef: string, apply: (reservation: StockReservation) => boolean): number {
    let changed = 0;
    for (const found of [...this.store.reservations.values()]) {
      if (found.holderRef?.value !== holderRef) continue;
      const copy = StockReservation.restore({ ...found.snapshot });
      if (!apply(copy)) continue;
      this.store.reservations.set(copy.id.value, copy);
      changed++;
    }
    return changed;
  }

  async findByHolder(holderRef: string): Promise<HolderReservationRow[]> {
    return [...this.store.reservations.values()]
      .filter((reservation) => reservation.holderRef?.value === holderRef)
      .sort(
        (a, b) => (a.lineNo ?? 0) - (b.lineNo ?? 0) || a.createdAt.getTime() - b.createdAt.getTime()
      )
      .map((reservation) => ({
        reservationId: reservation.id.value,
        lineNo: reservation.lineNo as number,
        status: reservation.status,
        rejectReason: reservation.rejectReason,
        expiresAt: reservation.expiresAt,
        frozenUntil: reservation.frozenUntil,
        saleFailed: reservation.saleFailed,
        salePending: this.salePending(reservation),
      }));
  }

  // Vencidas sin EXPIRE pendiente y sin espera por delante, por hora de vencimiento (D4, paso 1).
  async findDue(now: Date, limit: number): Promise<DueReservation[]> {
    return [...this.store.reservations.values()]
      .filter((reservation) => reservation.isDue(now) && this.mayEnqueue(reservation, now))
      .sort((a, b) => (a.dueAt() as Date).getTime() - (b.dueAt() as Date).getTime())
      .slice(0, limit)
      .map((reservation) => ({
        reservationId: reservation.id.value,
        variantId: reservation.variantId.value,
        units: reservation.units,
        dueAt: reservation.dueAt() as Date,
        generation: reservation.expireAttempts,
      }));
  }

  async deferExpiry(reservationId: string, until: Date): Promise<void> {
    const found = this.store.reservations.get(reservationId);
    if (!found) return;
    const props = { ...found.snapshot, expireRetryAt: until, updatedAt: new Date() };
    this.store.reservations.set(reservationId, StockReservation.restore(props));
  }

  // Retenidas (D4 «Vigilancia»): las ACTIVE vencidas hace 60 s o más, o las vivas con un RELEASE
  // agotado. Una FROZEN no vence, así que no cuenta por su hora.
  async overdueCount(now: Date): Promise<number> {
    const limit = new Date(now.getTime() - 60_000);
    return [...this.store.reservations.values()].filter(
      (reservation) =>
        reservation.isLive && (reservation.isDue(limit) || this.releaseExhausted(reservation))
    ).length;
  }

  // Existe un SELL PENDING de la reserva: su venta sigue en camino.
  private salePending(reservation: StockReservation): boolean {
    return [...this.store.reservationCommands.values()].some(
      (command) =>
        command.type === 'SELL' &&
        command.status === 'PENDING' &&
        command.reservationId.equals(reservation.id)
    );
  }

  private releaseExhausted(reservation: StockReservation): boolean {
    return [...this.store.reservationCommands.values()].some(
      (command) =>
        command.type === 'RELEASE' &&
        command.status === 'REJECTED' &&
        command.rejectReason === 'PROCESSING_FAILED' &&
        command.reservationId.equals(reservation.id)
    );
  }

  private mayEnqueue(reservation: StockReservation, now: Date): boolean {
    const retryAt = reservation.expireRetryAt;
    if (retryAt && retryAt.getTime() > now.getTime()) return false;
    return ![...this.store.reservationCommands.values()].some(
      (command) =>
        command.type === 'EXPIRE' &&
        command.status === 'PENDING' &&
        command.reservationId.equals(reservation.id)
    );
  }

  // Una copia de la reserva si existe y es de ese titular.
  private ofHolder(id: string, holderRef: string): StockReservation | null {
    const found = this.store.reservations.get(id);
    if (!found || found.holderRef?.value !== holderRef) return null;
    return StockReservation.restore({ ...found.snapshot });
  }
}
