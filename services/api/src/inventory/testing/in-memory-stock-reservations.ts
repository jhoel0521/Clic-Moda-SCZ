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
  async freezeAll(
    holderRef: string,
    reservationIds: string[],
    now: Date,
    holdSeconds: number
  ): Promise<boolean> {
    const requested = [...new Set(reservationIds)].map((id) => this.ofHolder(id, holderRef));
    if (requested.some((reservation) => !reservation?.canFreeze(now))) return false;
    for (const reservation of requested as StockReservation[]) {
      reservation.freeze(now, holdSeconds);
      this.store.reservations.set(reservation.id.value, reservation);
    }
    return true;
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

  // Retenidas (D4 «Vigilancia»): vivas vencidas hace 60 s o más, o con un RELEASE agotado.
  async overdueCount(now: Date): Promise<number> {
    const limit = new Date(now.getTime() - 60_000);
    return [...this.store.reservations.values()].filter(
      (reservation) =>
        reservation.isLive && (reservation.isDue(limit) || this.releaseExhausted(reservation))
    ).length;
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
