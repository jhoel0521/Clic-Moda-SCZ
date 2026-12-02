import type { OrderReservationsPort } from '../application/ports/order-reservations.port.js';
import type { ReservationSnapshot } from '../domain/reservation-snapshot.js';
import type { FakeClock } from '../../shared/testing/fake-clock.js';

type FreezeCallback = () => void | Promise<void>;

const copyOf = (snapshot: ReservationSnapshot): ReservationSnapshot => ({ ...snapshot });
const after = (date: Date | null, now: Date): boolean =>
  date === null || date.getTime() > now.getTime();

// Congelable (D3): ACTIVE que no venció, o FROZEN con el plazo vigente. Una fecha ausente cuenta como
// vigente: las pruebas arman filas sin vencimiento cuando no les importa.
const canFreeze = (row: ReservationSnapshot, now: Date): boolean =>
  (row.status === 'ACTIVE' && after(row.expiresAt, now)) ||
  (row.status === 'FROZEN' && after(row.frozenUntil, now));

// Fake del puerto: las reservas por titular las fija la prueba con `set` y las hace avanzar volviendo
// a llamar a `set`. El contrato garantiza que `freezeAll` se comporta como el adaptador real.
export class FakeOrderReservations implements OrderReservationsPort {
  // El titular de cada llamada a `listByHolder`, en orden.
  readonly reads: string[] = [];
  private readonly byHolder = new Map<string, ReservationSnapshot[]>();
  private readonly failing = new Set<string>();
  private freezeCallback: FreezeCallback | null = null;

  constructor(
    private readonly clock: FakeClock,
    private readonly holdSeconds = 900
  ) {}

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

  async listByHolder(holderRef: string): Promise<ReservationSnapshot[]> {
    this.reads.push(holderRef);
    if (this.failing.has(holderRef)) throw new Error(`La lectura de ${holderRef} falló (prueba)`);
    return (this.byHolder.get(holderRef) ?? []).map(copyOf);
  }

  async freezeAll(holderRef: string, reservationIds: string[], now: Date): Promise<boolean> {
    const frozen = this.freeze(holderRef, reservationIds, now);
    await this.freezeCallback?.();
    return frozen;
  }

  // Todas o ninguna (D3): los ids repetidos cuentan una vez y una lista vacía da true.
  private freeze(holderRef: string, reservationIds: string[], now: Date): boolean {
    const rows = this.byHolder.get(holderRef) ?? [];
    const wanted = [...new Set(reservationIds)].map((id) =>
      rows.find((row) => row.reservationId === id)
    );
    if (wanted.some((row) => !row || !canFreeze(row, now))) return false;
    const until = new Date(now.getTime() + this.holdSeconds * 1000);
    for (const row of wanted as ReservationSnapshot[]) {
      if (row.status === 'ACTIVE') Object.assign(row, { status: 'FROZEN', frozenUntil: until });
    }
    return true;
  }
}
