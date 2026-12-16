import type { OrderReservationsPort } from '../application/ports/order-reservations.port.js';
import type { ReservationRef } from '../domain/events/order-events.js';
import type { ReservationSnapshot } from '../domain/reservation-snapshot.js';
import type { FakeClock } from '../../shared/testing/fake-clock.js';

type FreezeCallback = () => void | Promise<void>;

// Lo que registra cada llamada de escritura: el titular, lo pedido y la hora.
export interface HolderCall<T> {
  holderRef: string;
  items: T[];
  now: Date;
}

const copyOf = (snapshot: ReservationSnapshot): ReservationSnapshot => ({ ...snapshot });
const before = (date: Date | null, now: Date): boolean =>
  date === null || date.getTime() > now.getTime();

// Congelable (D1): una ACTIVE que no venció, o cualquier FROZEN (no tiene plazo). Una fecha ausente
// cuenta como vigente: las pruebas arman filas sin vencimiento cuando no les importa.
const canFreeze = (row: ReservationSnapshot, now: Date): boolean =>
  (row.status === 'ACTIVE' && before(row.expiresAt, now)) || row.status === 'FROZEN';

// Fake del puerto: las reservas por titular las fija la prueba con `set` y las hace avanzar volviendo
// a llamar a `set`. El contrato garantiza que se comporta como el adaptador real.
export class FakeOrderReservations implements OrderReservationsPort {
  // El titular de cada llamada a `listByHolder`, en orden.
  readonly reads: string[] = [];
  // Cada llamada de escritura, en orden.
  readonly freezes: HolderCall<string>[] = [];
  readonly blocks: HolderCall<ReservationRef>[] = [];
  readonly releases: HolderCall<ReservationRef>[] = [];
  private readonly byHolder = new Map<string, ReservationSnapshot[]>();
  private readonly failing = new Set<string>();
  private readonly blocked = new Set<string>();
  private readonly released = new Map<string, number>();
  // «En cobro»: las reservas tomadas ahora, las que tuvieron su prórroga por adjunto y cada llamada.
  private readonly held = new Set<string>();
  private readonly everHeld = new Set<string>();
  private readonly extended = new Set<string>();
  readonly collections: { kind: 'HOLD' | 'RELEASE' | 'ATTACHMENT'; holderRef: string }[] = [];
  private freezeCallback: FreezeCallback | null = null;
  private blockCallback: FreezeCallback | null = null;

  constructor(private readonly clock: FakeClock) {}

  set(holderRef: string, snapshots: readonly ReservationSnapshot[]): void {
    this.byHolder.set(holderRef, snapshots.map(copyOf));
  }

  // Desde ahora `listByHolder` lanza con ese titular.
  failFor(holderRef: string): void {
    this.failing.add(holderRef);
  }

  // Corre después de cada `freezeAll`, congele o no, y antes de que devuelva: así una prueba cambia
  // el pedido entre el congelamiento y el segundo guardado.
  onFreeze(callback: FreezeCallback): void {
    this.freezeCallback = callback;
  }

  // Corre después de cada `blockSales` y antes de que devuelva: así una prueba aplica una venta justo
  // después de bloquear.
  onBlock(callback: FreezeCallback): void {
    this.blockCallback = callback;
  }

  // Siembra un SELL pendiente para la reserva: su lectura trae `salePending`.
  pendingSale(reservationId: string): void {
    const row = this.find(reservationId);
    if (row) row.salePending = true;
  }

  // Encola el SELL de la reserva como el suscriptor: no crea nada si sus ventas están bloqueadas o ya
  // tiene uno. Devuelve cuántos comandos creó.
  enqueueSale(reservationId: string): number {
    const row = this.find(reservationId);
    if (this.blocked.has(reservationId) || row?.salePending) return 0;
    if (row) row.salePending = true;
    return 1;
  }

  // Cuántos RELEASE se pidieron para la reserva.
  releasesOf(reservationId: string): number {
    return this.released.get(reservationId) ?? 0;
  }

  async listByHolder(holderRef: string): Promise<ReservationSnapshot[]> {
    this.reads.push(holderRef);
    if (this.failing.has(holderRef)) throw new Error(`La lectura de ${holderRef} falló (prueba)`);
    return (this.byHolder.get(holderRef) ?? []).map(copyOf);
  }

  async freezeAll(holderRef: string, reservationIds: string[], now: Date): Promise<boolean> {
    this.freezes.push({ holderRef, items: [...reservationIds], now });
    const frozen = this.freeze(holderRef, reservationIds, now);
    await this.freezeCallback?.();
    return frozen;
  }

  // Todo o nada, como la transacción de Postgres: con un SELL pendiente no bloquea ninguna.
  async blockSales(holderRef: string, refs: ReservationRef[], now: Date): Promise<boolean> {
    this.blocks.push({ holderRef, items: [...refs], now });
    const frozen = refs.filter((ref) => this.rowOf(holderRef, ref)?.status === 'FROZEN');
    if (frozen.some((ref) => this.rowOf(holderRef, ref)?.salePending)) return false;
    for (const ref of frozen) this.blocked.add(ref.reservationId);
    await this.blockCallback?.();
    return true;
  }

  // Una reserva viva se libera una sola vez: la clave `RELEASE:<reserva>` no se repite.
  async releaseAll(holderRef: string, refs: ReservationRef[], now: Date): Promise<void> {
    this.releases.push({ holderRef, items: [...refs], now });
    for (const ref of refs) {
      const status = this.rowOf(holderRef, ref)?.status;
      if (status !== 'ACTIVE' && status !== 'FROZEN') continue;
      this.released.set(ref.reservationId, Math.max(1, this.releasesOf(ref.reservationId)));
    }
  }

  async holdForCollection(holderRef: string): Promise<number> {
    this.collections.push({ kind: 'HOLD', holderRef });
    const rows = this.alive(holderRef);
    for (const row of rows) {
      this.held.add(row.reservationId);
      this.everHeld.add(row.reservationId);
    }
    return rows.length;
  }

  // Solo cambian las que alguna vez se tomaron (conservan la primera toma, como en inventario).
  async releaseCollectionHold(holderRef: string): Promise<number> {
    this.collections.push({ kind: 'RELEASE', holderRef });
    const rows = this.alive(holderRef).filter((row) => this.everHeld.has(row.reservationId));
    for (const row of rows) this.held.delete(row.reservationId);
    return rows.length;
  }

  // Una tomada ya está en el tope y no cambia; las demás, una sola vez.
  async extendForAttachment(holderRef: string): Promise<number> {
    this.collections.push({ kind: 'ATTACHMENT', holderRef });
    const ids = this.alive(holderRef).map((row) => row.reservationId);
    const changed = ids.filter((id) => !this.held.has(id) && !this.extended.has(id));
    for (const id of changed) this.extended.add(id);
    return changed.length;
  }

  // Las ACTIVE que no vencieron: lo único que «en cobro» puede alargar.
  private alive(holderRef: string): ReservationSnapshot[] {
    const now = this.clock.now();
    return (this.byHolder.get(holderRef) ?? []).filter(
      (row) => row.status === 'ACTIVE' && before(row.expiresAt, now)
    );
  }

  private find(reservationId: string): ReservationSnapshot | undefined {
    for (const rows of this.byHolder.values()) {
      const row = rows.find((candidate) => candidate.reservationId === reservationId);
      if (row) return row;
    }
    return undefined;
  }

  private rowOf(holderRef: string, ref: ReservationRef): ReservationSnapshot | undefined {
    return this.byHolder.get(holderRef)?.find((row) => row.reservationId === ref.reservationId);
  }

  // Todas o ninguna (D3): los ids repetidos cuentan una vez y una lista vacía da true.
  private freeze(holderRef: string, reservationIds: string[], now: Date): boolean {
    const rows = this.byHolder.get(holderRef) ?? [];
    const wanted = [...new Set(reservationIds)].map((id) =>
      rows.find((row) => row.reservationId === id)
    );
    if (wanted.some((row) => !row || !canFreeze(row, now))) return false;
    for (const row of wanted as ReservationSnapshot[]) {
      if (row.status === 'ACTIVE') Object.assign(row, { status: 'FROZEN', frozenUntil: null });
    }
    return true;
  }
}
