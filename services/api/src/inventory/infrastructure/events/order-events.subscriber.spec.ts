import { randomUUID } from 'node:crypto';
import {
  OrderCancelled,
  OrderExpired,
  OrderPaymentConfirmed,
  OrderPlaced,
  OrderRejected,
  type OrderEventFields,
} from '../../../orders/domain/events/order-events.js';
import type { DomainEventRecord } from '../../../shared/application/events/event.types.js';
import { EventSubscriberRegistry } from '../../../shared/application/events/event-subscriber.registry.js';
import type { EnqueueReservationCommands } from '../../application/dtos/reservation.dtos.js';
import type { EnqueueReservationCommandUseCase } from '../../application/use-cases/enqueue-reservation-command.use-case.js';
import { OrderEventReader } from './order-event.reader.js';
import { OrderEventsSubscriber } from './order-events.subscriber.js';

const NOW = new Date('2026-11-12T10:00:00Z');
const ORDER_ID = randomUUID();
const FIELDS: OrderEventFields = {
  ...{ orderId: ORDER_ID, number: 7, customerId: randomUUID(), attempt: 2 },
  status: 'RESERVING',
};
const line = (lineNo: number) => ({
  ...{ reservationId: randomUUID(), variantId: randomUUID(), units: 1, lineNo },
});
const ref = () => ({ reservationId: randomUUID(), variantId: randomUUID(), units: 1 });

// El evento tal como lo entrega el despachador: el payload pasa por JSON, como en la base.
function recordOf(event: {
  type: string;
  aggregateId: string;
  occurredAt: Date;
  toPayload(): object;
}): DomainEventRecord {
  const payload = JSON.parse(JSON.stringify(event.toPayload())) as Record<string, unknown>;
  const { type, aggregateId, occurredAt } = event;
  return { id: randomUUID(), seq: 1, type, aggregateId, payload, occurredAt };
}

function setup() {
  const calls: EnqueueReservationCommands[] = [];
  const enqueue = {
    execute: async (input: EnqueueReservationCommands) => {
      calls.push(input);
      return { created: input.commands.length };
    },
  } as unknown as EnqueueReservationCommandUseCase;
  const registry = new EventSubscriberRegistry();
  const subscriber = new OrderEventsSubscriber(registry, enqueue);
  return { calls, registry, subscriber };
}

function readerCases(): void {
  it('lee el payload real de order.placed', () => {
    const [l1, r1] = [line(1), ref()];
    const view = OrderEventReader.read(recordOf(new OrderPlaced(FIELDS, [l1], [r1], NOW)));
    expect(view).toEqual({ kind: 'PLACED', orderId: ORDER_ID, lines: [l1], release: [r1] });
  });

  it('lee el payload real de order.payment_confirmed', () => {
    const l1 = line(1);
    const event = new OrderPaymentConfirmed(FIELDS, [l1], 'u-9', NOW);
    const view = OrderEventReader.read(recordOf(event));
    expect(view).toEqual({ kind: 'PAYMENT_CONFIRMED', number: 7, confirmedBy: 'u-9', lines: [l1] });
  });
}

function readerReleaseCases(): void {
  it('lee el payload real de order.cancelled, order.rejected y order.expired', () => {
    const r1 = ref();
    const events = [
      new OrderCancelled(FIELDS, [r1], NOW),
      new OrderRejected(FIELDS, [r1], NOW),
      new OrderExpired(FIELDS, [r1], 'TTL', NOW),
    ];
    for (const event of events) {
      expect(OrderEventReader.read(recordOf(event))).toEqual({ kind: 'RELEASE', release: [r1] });
    }
  });

  it('otro tipo da null', () => {
    const record = { ...recordOf(new OrderCancelled(FIELDS, [], NOW)), type: 'stock.applied' };
    expect(OrderEventReader.read(record)).toBeNull();
  });
}

function placedCases(): void {
  it('se registra con su nombre', () => {
    const { registry, subscriber } = setup();
    expect(registry.find('inventory.order-events')).toBe(subscriber);
  });

  it('order.placed encola los RELEASE antes que los RESERVE, en una sola llamada', async () => {
    const { calls, subscriber } = setup();
    const [l1, l2, r1] = [line(1), line(2), ref()];
    await subscriber.handle(recordOf(new OrderPlaced(FIELDS, [l1, l2], [r1], NOW)));

    expect(calls).toHaveLength(1);
    expect(calls[0]!.commands).toEqual([
      { type: 'RELEASE', ...r1 },
      { type: 'RESERVE', ...l1, holderRef: ORDER_ID },
      { type: 'RESERVE', ...l2, holderRef: ORDER_ID },
    ]);
  });
}

function otherCases(): void {
  it('order.payment_confirmed encola un SELL por línea, sin titular ni línea', async () => {
    const { calls, subscriber } = setup();
    const [l1, l2] = [line(1), line(2)];
    await subscriber.handle(recordOf(new OrderPaymentConfirmed(FIELDS, [l1, l2], 'u-9', NOW)));

    const sell = (l: typeof l1) => ({
      ...{ type: 'SELL', reservationId: l.reservationId, variantId: l.variantId, units: 1 },
      ...{ orderNumber: 7, confirmedBy: 'u-9' },
    });
    expect(calls).toEqual([{ commands: [sell(l1), sell(l2)] }]);
  });

  it('order.expired encola los RELEASE de su release', async () => {
    const { calls, subscriber } = setup();
    const r1 = ref();
    await subscriber.handle(recordOf(new OrderExpired(FIELDS, [r1], 'TTL', NOW)));
    expect(calls).toEqual([{ commands: [{ type: 'RELEASE', ...r1 }] }]);
  });

  it('SR «Unknown event type»: stock.applied termina sin error y sin encolar', async () => {
    const { calls, subscriber } = setup();
    const record = { ...recordOf(new OrderCancelled(FIELDS, [ref()], NOW)), type: 'stock.applied' };
    await expect(subscriber.handle(record)).resolves.toBeUndefined();
    expect(calls).toEqual([]);
  });
}

describe('OrderEventsSubscriber (inventario)', () => {
  describe('lector', readerCases);
  describe('lector de liberaciones', readerReleaseCases);
  describe('order.placed', placedCases);
  describe('otros eventos', otherCases);
});
