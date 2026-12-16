import { randomUUID } from 'node:crypto';
import type { ReservationSnapshot } from '../domain/reservation-snapshot.js';
import { snap } from './order-builders.js';
import type { ReservationsWorld } from './order-reservations.contract.js';

type Factory = () => Promise<ReservationsWorld> | ReservationsWorld;

const FAR = new Date('2100-01-01T00:00:00.000Z');
const PAST = new Date('2000-01-01T00:00:00.000Z');

// Una reserva ACTIVE de la línea que vence muy lejos, salvo lo que se cambie.
const active = (lineNo: number, change: Partial<ReservationSnapshot> = {}): ReservationSnapshot =>
  snap(randomUUID(), lineNo, 'ACTIVE', { expiresAt: FAR, ...change });

const frozen = (lineNo: number): ReservationSnapshot =>
  snap(randomUUID(), lineNo, 'FROZEN', { expiresAt: FAR, frozenUntil: null });

function holdCases(make: Factory): void {
  it('tomar cambia las ACTIVE vigentes del titular y cuenta las que cambió', async () => {
    const world = await make();
    await world.seed('cobro-1', [active(1), active(2)]);

    expect(await world.port.holdForCollection('cobro-1')).toBe(2);
  });

  it('no toca una FROZEN, una vencida ni las de otro titular', async () => {
    const world = await make();
    await world.seed('cobro-2', [frozen(1), active(2, { expiresAt: PAST })]);
    await world.seed('cobro-3', [active(1)]);

    expect(await world.port.holdForCollection('cobro-2')).toBe(0);
    expect(await world.port.releaseCollectionHold('cobro-2')).toBe(0);
    expect(await world.port.extendForAttachment('cobro-2')).toBe(0);
  });
}

function releaseCases(make: Factory): void {
  it('devolver solo cambia las que se tomaron antes', async () => {
    const world = await make();
    await world.seed('cobro-4', [active(1)]);

    expect(await world.port.releaseCollectionHold('cobro-4')).toBe(0);
    await world.port.holdForCollection('cobro-4');
    expect(await world.port.releaseCollectionHold('cobro-4')).toBe(1);
  });
}

function attachmentCases(make: Factory): void {
  it('un adjunto alarga una sola vez por reserva', async () => {
    const world = await make();
    await world.seed('cobro-5', [active(1, { expiresAt: new Date('2099-01-01T00:00:00.000Z') })]);

    expect(await world.port.extendForAttachment('cobro-5')).toBe(1);
    expect(await world.port.extendForAttachment('cobro-5')).toBe(0);
  });

  it('con el caso tomado la reserva está en el tope y el adjunto no cambia nada', async () => {
    const world = await make();
    await world.seed('cobro-6', [active(1)]);
    await world.port.holdForCollection('cobro-6');

    expect(await world.port.extendForAttachment('cobro-6')).toBe(0);
  });
}

// Casos de «en cobro» del puerto de reservas: los cumplen el fake y el adaptador sobre inventario.
export function collectionCases(make: Factory): void {
  holdCases(make);
  releaseCases(make);
  attachmentCases(make);
}
