import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { StockReservation } from '../../domain/entities/stock-reservation.entity.js';
import { ReservationId, VariantId } from '../../domain/value-objects/ids.vo.js';
import { HolderRef } from '../../domain/value-objects/reservation-values.js';
import { InMemoryStockReservations } from '../../testing/in-memory-stock-reservations.js';
import { InMemoryStockStore } from '../../testing/in-memory-stock-store.js';
import type { CollectionHoldSettings } from '../ports/inventory.ports.js';
import {
  ExtendReservationsForAttachmentUseCase,
  HoldReservationsForCollectionUseCase,
  ReleaseCollectionHoldUseCase,
} from './collection-hold.use-cases.js';

const HOLDER = 'pedido-1';
const SETTINGS: CollectionHoldSettings = {
  capSeconds: 86_400,
  ttlSeconds: 1_800,
  extensionSeconds: 900,
};
const HOUR = 3_600_000;

function setup() {
  const store = new InMemoryStockStore();
  const repository = new InMemoryStockReservations(store);
  const clock = new FakeClock();
  const args = [repository, SETTINGS, clock] as const;
  const input = {
    ...{ id: ReservationId.generate(), holderRef: HolderRef.of(HOLDER), lineNo: 1 },
    ...{ variantId: VariantId.generate(), units: 1 },
  };
  const reservation = StockReservation.activate(input, clock.now(), SETTINGS.ttlSeconds);
  store.reservations.set(reservation.id.value, reservation);
  return {
    clock,
    start: clock.now(),
    hold: new HoldReservationsForCollectionUseCase(...args),
    release: new ReleaseCollectionHoldUseCase(...args),
    extend: new ExtendReservationsForAttachmentUseCase(...args),
    expiresAt: () => store.reservations.get(reservation.id.value)?.expiresAt?.getTime(),
  };
}

const plus = (date: Date, seconds: number): number => date.getTime() + seconds * 1000;

describe('«en cobro»: casos de uso con la hora del reloj y las variables', () => {
  it('tomar alarga hasta el tope desde ahora y devuelve cuántas cambió', async () => {
    const world = setup();

    expect(await world.hold.execute({ holderRef: HOLDER })).toBe(1);

    expect(world.expiresAt()).toBe(plus(world.start, SETTINGS.capSeconds));
  });

  it('tomar otra hora más tarde no corre el tope', async () => {
    const world = setup();
    await world.hold.execute({ holderRef: HOLDER });
    world.clock.advance(HOUR);

    await world.hold.execute({ holderRef: HOLDER });

    expect(world.expiresAt()).toBe(plus(world.start, SETTINGS.capSeconds));
  });
});

describe('«en cobro»: devolver y adjuntar', () => {
  it('devolver deja el plazo normal desde la hora de devolver', async () => {
    const world = setup();
    await world.hold.execute({ holderRef: HOLDER });
    world.clock.advance(HOUR);

    expect(await world.release.execute({ holderRef: HOLDER })).toBe(1);

    expect(world.expiresAt()).toBe(plus(world.clock.now(), SETTINGS.ttlSeconds));
  });

  it('un adjunto suma lo configurado, una sola vez', async () => {
    const world = setup();

    expect(await world.extend.execute({ holderRef: HOLDER })).toBe(1);
    expect(await world.extend.execute({ holderRef: HOLDER })).toBe(0);

    expect(world.expiresAt()).toBe(
      plus(world.start, SETTINGS.ttlSeconds + SETTINGS.extensionSeconds)
    );
  });
});

describe('«en cobro»: adjunto con el caso tomado y casos vacíos', () => {
  it('un adjunto con el caso tomado en el tope no cambia nada', async () => {
    const world = setup();
    await world.hold.execute({ holderRef: HOLDER });

    expect(await world.extend.execute({ holderRef: HOLDER })).toBe(0);

    expect(world.expiresAt()).toBe(plus(world.start, SETTINGS.capSeconds));
  });

  it('un titular sin reservas da 0 en las tres', async () => {
    const world = setup();

    expect(await world.hold.execute({ holderRef: 'otro' })).toBe(0);
    expect(await world.release.execute({ holderRef: 'otro' })).toBe(0);
    expect(await world.extend.execute({ holderRef: 'otro' })).toBe(0);
  });
});
