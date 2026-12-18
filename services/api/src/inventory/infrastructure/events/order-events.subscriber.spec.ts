import { randomUUID } from 'node:crypto';
import {
  OrderCancelled,
  OrderExpired,
  OrderPairsReturned,
  OrderPaymentConfirmed,
  OrderPlaced,
  OrderRejected,
  OrderReturned,
  type OrderEventFields,
} from '../../../orders/domain/events/order-events.js';
import type { DomainEventRecord } from '../../../shared/application/events/event.types.js';
import { EventSubscriberRegistry } from '../../../shared/application/events/event-subscriber.registry.js';
import type { EnqueueReservationCommands } from '../../application/dtos/reservation.dtos.js';
import type { EnqueueReservationCommandUseCase } from '../../application/use-cases/enqueue-reservation-command.use-case.js';
import type {
  EnqueueOrderReturn,
  EnqueueOrderReturnUseCase,
} from '../../application/use-cases/enqueue-order-return.use-case.js';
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
  const returns: EnqueueOrderReturn[] = [];
  const enqueueReturn = {
    execute: async (input: EnqueueOrderReturn) => {
      returns.push(input);
      return { created: input.lines.length };
    },
  } as unknown as EnqueueOrderReturnUseCase;
  const registry = new EventSubscriberRegistry();
  const subscriber = new OrderEventsSubscriber(registry, enqueue, enqueueReturn);
  return { calls, returns, registry, subscriber };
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

const returnedLine = (lineNo: number) => ({ lineNo, variantId: randomUUID(), units: 2 });

function returnedCases(): void {
  it('lee el payload real de order.returned, sin reservationId', () => {
    const l1 = returnedLine(1);
    const view = OrderEventReader.read(recordOf(new OrderReturned(FIELDS, 'u-3', [l1], NOW)));
    expect(view).toEqual({
      ...{ kind: 'RETURNED', orderId: ORDER_ID, number: 7, returnedBy: 'u-3' },
      refundNo: null,
      lines: [l1],
    });
  });

  it('un order.returned guardado antes de este cambio, sin refundNo, se lee con refundNo null', () => {
    const l1 = returnedLine(1);
    const record = recordOf(new OrderReturned(FIELDS, 'u-3', [l1], NOW));
    const { refundNo, ...payload } = record.payload;

    expect(refundNo).toBeUndefined();
    expect(OrderEventReader.read({ ...record, payload })).toMatchObject({
      ...{ kind: 'RETURNED', refundNo: null, returnedBy: 'u-3' },
      lines: [l1],
    });
  });
}

function pairsReturnedReadCases(): void {
  it('lee el payload real de order.pairs_returned con su refundNo', () => {
    const l1 = returnedLine(1);
    const view = OrderEventReader.read(
      recordOf(new OrderPairsReturned(FIELDS, 2, 'u-4', [l1], NOW))
    );
    expect(view).toEqual({
      ...{ kind: 'RETURNED', orderId: ORDER_ID, number: 7, refundNo: 2, returnedBy: 'u-4' },
      lines: [l1],
    });
  });

  it('un order.pairs_returned sin refundNo lanza', () => {
    const record = recordOf(new OrderPairsReturned(FIELDS, 2, 'u-4', [returnedLine(1)], NOW));
    const { refundNo: _omitted, ...payload } = record.payload;
    expect(() => OrderEventReader.read({ ...record, payload })).toThrow();
  });

  it('un payload de order.returned mal formado lanza, como el de los otros eventos', () => {
    const record = recordOf(new OrderReturned(FIELDS, 'u-3', [returnedLine(1)], NOW));
    const broken = { ...record, payload: { ...record.payload, lines: 'no es una lista' } };
    expect(() => OrderEventReader.read(broken)).toThrow();
  });
}

function returnedHandleCases(): void {
  it('order.returned va al caso de uso de devoluciones y no al de reservas', async () => {
    const { calls, returns, subscriber } = setup();
    const [l1, l2] = [returnedLine(1), returnedLine(2)];
    await subscriber.handle(recordOf(new OrderReturned(FIELDS, 'u-3', [l1, l2], NOW)));

    expect(calls).toEqual([]);
    expect(returns).toEqual([
      { ...{ orderId: ORDER_ID, number: 7, refundNo: null, returnedBy: 'u-3' }, lines: [l1, l2] },
    ]);
  });

  it('order.pairs_returned va al mismo caso de uso, con su refundNo', async () => {
    const { calls, returns, subscriber } = setup();
    const l1 = returnedLine(1);
    await subscriber.handle(recordOf(new OrderPairsReturned(FIELDS, 3, 'u-4', [l1], NOW)));

    expect(calls).toEqual([]);
    expect(returns).toEqual([
      { ...{ orderId: ORDER_ID, number: 7, refundNo: 3, returnedBy: 'u-4' }, lines: [l1] },
    ]);
  });
}

function returnedEmptyCases(): void {
  it('order.returned sin líneas llega al caso de uso con la lista vacía, sin error', async () => {
    const { calls, returns, subscriber } = setup();
    await subscriber.handle(recordOf(new OrderReturned(FIELDS, 'u-3', [], NOW)));

    expect(calls).toEqual([]);
    expect(returns).toHaveLength(1);
    expect(returns[0]!.lines).toEqual([]);
  });
}

function returnedBrokenCases(): void {
  it('un order.returned mal formado no encola nada y la entrega falla', async () => {
    const { calls, returns, subscriber } = setup();
    const record = recordOf(new OrderReturned(FIELDS, 'u-3', [returnedLine(1)], NOW));
    const broken = { ...record, payload: { ...record.payload, returnedBy: undefined } };

    await expect(subscriber.handle(broken)).rejects.toThrow();
    expect([calls, returns]).toEqual([[], []]);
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

  it('los demás eventos no tocan el caso de uso de devoluciones', async () => {
    const { returns, subscriber } = setup();
    await subscriber.handle(recordOf(new OrderPlaced(FIELDS, [line(1)], [], NOW)));
    await subscriber.handle(recordOf(new OrderExpired(FIELDS, [ref()], 'TTL', NOW)));
    expect(returns).toEqual([]);
  });
}

function expiredCases(): void {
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
  describe('order.returned', returnedCases);
  describe('order.pairs_returned', pairsReturnedReadCases);
  describe('order.returned: encolado', returnedHandleCases);
  describe('order.returned: sin líneas', returnedEmptyCases);
  describe('order.returned: mal formado', returnedBrokenCases);
  describe('order.placed', placedCases);
  describe('otros eventos', otherCases);
  describe('vencidos y desconocidos', expiredCases);
});
