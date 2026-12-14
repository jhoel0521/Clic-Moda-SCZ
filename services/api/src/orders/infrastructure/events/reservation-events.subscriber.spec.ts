import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import {
  ReservationActivated,
  ReservationExpired,
  ReservationRejected,
  ReservationReleased,
  ReservationSaleRejected,
  ReservationSold,
  type ReservationEventInput,
} from '../../../inventory/domain/events/reservation-events.js';
import type { DomainEventRecord } from '../../../shared/application/events/event.types.js';
import { EventSubscriberRegistry } from '../../../shared/application/events/event-subscriber.registry.js';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import type { OrderSettings } from '../../application/ports/order-settings.js';
import { ReconcileOrderUseCase } from '../../application/use-cases/reconcile-order.use-case.js';
import { FakeOrderReservations } from '../../testing/fake-order-reservations.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import { BASE_TIME, ORDER_ID, orderIn, resOf } from '../../testing/order-builders.js';
import { ReservationEventReader } from './reservation-event.reader.js';
import { ReservationEventsSubscriber } from './reservation-events.subscriber.js';

const SETTINGS: OrderSettings = {
  ...{ maxPairsPerCustomer: 2, settleWaitMs: 5000, settlePollMs: 100 },
  ...{ reservingTimeoutSeconds: 120, cartMaxLines: 10, cartMaxUnits: 10, cartTtlSeconds: 86400 },
  ...{ holdSeconds: 1800, webHoldPairsLimit: 200 },
};

const INPUT: ReservationEventInput = {
  ...{ reservationId: randomUUID(), holderRef: ORDER_ID, lineNo: 1 },
  ...{ variantId: randomUUID(), units: 1, status: 'ACTIVE' },
};

// El evento tal como lo entrega el despachador: el payload pasa por JSON, como en la base.
function recordOf(event: { type: string; aggregateId: string; toPayload(): object }) {
  const payload = JSON.parse(JSON.stringify(event.toPayload())) as Record<string, unknown>;
  const { type, aggregateId } = event;
  return { id: randomUUID(), seq: 1, type, aggregateId, payload, occurredAt: BASE_TIME };
}

function setup() {
  const store = new InMemoryOrdersStore();
  const clock = new FakeClock(BASE_TIME);
  const reservations = new FakeOrderReservations(clock);
  const orders = new InMemoryOrdersRepository(store);
  const reconcile = new ReconcileOrderUseCase(orders, reservations, clock, SETTINGS);
  const registry = new EventSubscriberRegistry();
  const subscriber = new ReservationEventsSubscriber(registry, reconcile);
  return { store, reconcile, registry, subscriber };
}

function readerCases(): void {
  it('lee el payload real de los seis avisos de reserva', () => {
    const events = [
      ...[
        ReservationActivated.of(INPUT, 0, BASE_TIME),
        ReservationRejected.of(INPUT, 0, BASE_TIME),
      ],
      ...[ReservationReleased.of(INPUT, 1, BASE_TIME), ReservationExpired.of(INPUT, 1, BASE_TIME)],
      ...[ReservationSold.of(INPUT, 0, BASE_TIME), ReservationSaleRejected.of(INPUT, 0, BASE_TIME)],
    ];
    const expected = { reservationId: INPUT.reservationId, holderRef: ORDER_ID };
    for (const event of events)
      expect(ReservationEventReader.read(recordOf(event))).toEqual(expected);
  });

  it('sin holderRef, o con holderRef nulo, lee la reserva con el titular nulo', () => {
    const base = recordOf(ReservationActivated.of(INPUT, 0, BASE_TIME));
    const { holderRef: _ignored, ...withoutHolder } = base.payload;
    const expected = { reservationId: INPUT.reservationId, holderRef: null };
    expect(ReservationEventReader.read({ ...base, payload: withoutHolder })).toEqual(expected);
    const nullHolder = { ...base.payload, holderRef: null };
    expect(ReservationEventReader.read({ ...base, payload: nullHolder })).toEqual(expected);
  });
}

function readerShapeCases(): void {
  it('un aviso sin reservationId lanza; otro tipo da null', () => {
    const base = recordOf(ReservationActivated.of(INPUT, 0, BASE_TIME));
    expect(() =>
      ReservationEventReader.read({ ...base, payload: { holderRef: ORDER_ID } })
    ).toThrow();
    expect(ReservationEventReader.read({ ...base, type: 'stock.applied' })).toBeNull();
  });
}

function subscriberCases(): void {
  afterEach(() => vi.restoreAllMocks());

  it('se registra con su nombre', () => {
    const { registry, subscriber } = setup();
    expect(registry.find('orders.reservation-events')).toBe(subscriber);
  });

  it('OL «Notice without an order»: termina sin error y registra un aviso con la reserva', async () => {
    const { subscriber } = setup();
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const input = { ...INPUT, holderRef: randomUUID() };

    await expect(
      subscriber.handle(recordOf(ReservationActivated.of(input, 0, BASE_TIME)))
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(input.reservationId));
  });
}

function noticeCases(): void {
  afterEach(() => vi.restoreAllMocks());

  it('SE «Unknown event type is ignored»: stock.applied termina sin error y ningún pedido cambia', async () => {
    const { store, reconcile, subscriber } = setup();
    const order = orderIn('RESERVING', ['REQUESTED']);
    store.orders.set(order.id, order);
    const spy = vi.spyOn(reconcile, 'execute');
    const event: DomainEventRecord = {
      ...{ id: randomUUID(), seq: 1, type: 'stock.applied', aggregateId: randomUUID() },
      ...{ payload: { reservationId: resOf(1), holderRef: ORDER_ID }, occurredAt: BASE_TIME },
    };

    await expect(subscriber.handle(event)).resolves.toBeUndefined();
    expect(spy).not.toHaveBeenCalled();
    expect(store.orders.get(order.id)!.status).toBe('RESERVING');
    expect(store.published).toEqual([]);
  });
}

describe('ReservationEventsSubscriber (pedidos)', () => {
  describe('lector', readerCases);
  describe('forma del aviso', readerShapeCases);
  describe('suscriptor', subscriberCases);
  describe('avisos', noticeCases);
});
