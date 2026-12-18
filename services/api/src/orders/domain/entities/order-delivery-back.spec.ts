import {
  at,
  orderIn,
  refundOf,
  STAFF_ID,
  type OrderOptions,
} from '../../testing/order-builders.js';
import { Order } from './order.entity.js';

const OTHER_ID = '44444444-4444-4444-8444-444444444444';

// Un pedido `PAID` en el paso dado, con las horas y personas de los pasos que ya hizo.
function stepped(options: OrderOptions): Order {
  return orderIn('PAID', ['SOLD'], { preparedAt: at(10), preparedBy: STAFF_ID, ...options });
}

const pickupDelivered = (): Order =>
  stepped({
    deliveryMode: 'PICKUP',
    deliveryStatus: 'DELIVERED',
    deliveredAt: at(30),
    deliveredBy: OTHER_ID,
  });

const homeDelivered = (options: OrderOptions = {}): Order =>
  stepped({
    deliveryMode: 'DELIVERY',
    deliveryAddress: 'Calle Sucre 123',
    deliveryStatus: 'DELIVERED',
    sentAt: at(20),
    sentBy: OTHER_ID,
    deliveredAt: at(30),
    deliveredBy: OTHER_ID,
    ...options,
  });

const sentOrder = (options: OrderOptions = {}): Order =>
  stepped({
    deliveryMode: 'DELIVERY',
    deliveryAddress: 'Calle Sucre 123',
    deliveryStatus: 'SENT',
    sentAt: at(20),
    sentBy: OTHER_ID,
    tracking: 'TB-88123',
    ...options,
  });

function backFromEachCases(): void {
  it('un recojo DELIVERED vuelve dos veces y queda PENDING sin horas de entrega', () => {
    const order = pickupDelivered();

    expect(order.stepBack('DELIVERED', at(30), STAFF_ID, at(40))).toBe('DONE');
    expect(order.deliveryStatus).toBe('PREPARED');
    expect(order.stepBack('PREPARED', at(10), STAFF_ID, at(50))).toBe('DONE');
    expect([order.deliveryStatus, order.preparedAt, order.preparedBy]).toEqual([
      'PENDING',
      null,
      null,
    ]);
    expect([order.deliveredAt, order.deliveredBy]).toEqual([null, null]);
  });

  it('un pedido a domicilio DELIVERED vuelve a SENT y conserva su salida y su guía', () => {
    const order = homeDelivered({ tracking: 'TB-88123' });

    expect(order.stepBack('DELIVERED', at(30), STAFF_ID, at(40))).toBe('DONE');
    expect([order.deliveryStatus, order.sentAt, order.tracking]).toEqual([
      'SENT',
      at(20),
      'TB-88123',
    ]);
    expect([order.deliveredAt, order.deliveredBy]).toEqual([null, null]);
  });
}

function backFromSentCases(): void {
  it('de SENT vuelve a PREPARED, borra la salida y el seguimiento', () => {
    const order = sentOrder();

    expect(order.stepBack('SENT', at(20), STAFF_ID, at(40))).toBe('DONE');
    expect([order.deliveryStatus, order.sentAt, order.sentBy, order.tracking]).toEqual([
      'PREPARED',
      null,
      null,
      null,
    ]);
    expect(order.preparedAt).toEqual(at(10));
  });
}

function beforeThisChangeCases(): void {
  it('OD «Order delivered before this change»: DELIVERED sin sentAt vuelve a PREPARED sin guía', () => {
    const order = homeDelivered({ sentAt: null, sentBy: null, tracking: 'TB-88123' });

    expect(order.stepBack('DELIVERED', at(30), STAFF_ID, at(40))).toBe('DONE');
    expect([order.deliveryStatus, order.tracking]).toEqual(['PREPARED', null]);
  });

  it('OD «Back from each step»: con el problema abierto, vuelve y el problema sigue abierto', () => {
    const order = sentOrder({
      problemKind: 'NOT_RECEIVED',
      problemAt: at(25),
      problemBy: STAFF_ID,
    });

    expect(order.stepBack('SENT', at(20), STAFF_ID, at(40))).toBe('DONE');
    expect([order.deliveryStatus, order.problemKind]).toEqual(['PREPARED', 'NOT_RECEIVED']);
  });
}

function sameAndConflictCases(): void {
  it('OD «Repeated»: ya en el anterior da SAME, sin historial ni cambios', () => {
    const order = stepped({ deliveryMode: 'PICKUP', preparedAt: null, preparedBy: null });
    const before = order.snapshot();

    expect(order.stepBack('PREPARED', at(10), STAFF_ID, at(40))).toBe('SAME');
    expect(order.snapshot()).toEqual(before);
    expect(order.pullLog()).toEqual([]);
  });

  it('OD «Retry after someone redid the step»: otra hora da CONFLICT y se queda la de Luis', () => {
    const order = stepped({
      deliveryMode: 'PICKUP',
      deliveryStatus: 'PREPARED',
      preparedAt: at(60),
    });

    expect(order.stepBack('PREPARED', at(10), STAFF_ID, at(70))).toBe('CONFLICT');
    expect([order.deliveryStatus, order.preparedAt]).toEqual(['PREPARED', at(60)]);
  });

  it('la hora se compara al milisegundo', () => {
    const order = stepped({ deliveryMode: 'PICKUP', deliveryStatus: 'PREPARED' });
    const late = new Date(at(10).getTime() + 1);

    expect(order.stepBack('PREPARED', late, STAFF_ID, at(40))).toBe('CONFLICT');
    expect(order.stepBack('PREPARED', at(10), STAFF_ID, at(40))).toBe('DONE');
  });
}

function movedMeanwhileCases(): void {
  it('OD «Someone moved it meanwhile»: SENT con from PREPARED da CONFLICT', () => {
    const order = sentOrder();

    expect(order.stepBack('PREPARED', at(10), STAFF_ID, at(40))).toBe('CONFLICT');
    expect(order.deliveryStatus).toBe('SENT');
  });

  it('un recojo no tiene el paso SENT: from SENT da CONFLICT', () => {
    const order = pickupDelivered();

    expect(order.stepBack('SENT', at(20), STAFF_ID, at(40))).toBe('CONFLICT');
    expect(order.deliveryStatus).toBe('DELIVERED');
  });

  it('un pedido cerrado con devolución no vuelve: CONFLICT', () => {
    const order = stepped({ deliveryMode: 'PICKUP', deliveryStatus: 'RETURNED' });

    expect(order.stepBack('PREPARED', at(10), STAFF_ID, at(40))).toBe('CONFLICT');
  });

  it('un pedido que no está PAID da CONFLICT', () => {
    const order = orderIn('RESERVED', ['ACTIVE'], { deliveryMode: 'PICKUP' });

    expect(order.stepBack('PREPARED', at(10), STAFF_ID, at(40))).toBe('CONFLICT');
  });
}

function stepBackLogCases(): void {
  it('anota STEP_BACK con el paso que se dejó, la persona y la hora', () => {
    const order = pickupDelivered();
    order.stepBack('DELIVERED', at(30), OTHER_ID, at(40));

    expect(order.pullLog()).toEqual([
      { kind: 'STEP_BACK', detail: 'DELIVERED', by: OTHER_ID, at: at(40) },
    ]);
  });

  it('un CONFLICT no anota nada y no toca updatedAt', () => {
    const order = sentOrder();
    order.stepBack('PREPARED', at(10), STAFF_ID, at(40));

    expect(order.pullLog()).toEqual([]);
    expect(order.updatedAt).toEqual(new Date('2026-12-02T10:00:00.000Z'));
  });

  it('volver un paso no publica eventos', () => {
    const order = pickupDelivered();
    order.stepBack('DELIVERED', at(30), STAFF_ID, at(40));

    expect(order.pullEvents()).toEqual([]);
  });
}

// Un recojo entregado de dos pares con el par 2 apartado, antes o después de la entrega.
const deliveredWithPairOut = (afterDelivery: boolean): Order =>
  orderIn('PAID', ['SOLD', 'SOLD'], {
    ...{
      deliveryMode: 'PICKUP' as const,
      deliveryStatus: 'DELIVERED' as const,
      preparedAt: at(10),
    },
    ...{ preparedBy: STAFF_ID, deliveredAt: at(30), deliveredBy: OTHER_ID },
    refunds: [
      refundOf({
        ...{ kind: 'PAIRS' as const, note: null, afterDelivery },
        lines: [{ lineNo: 2, units: 1, restock: false }],
      }),
    ],
  });

function returnedPairCases(): void {
  it('OD «Delivered with a returned pair»: REFUND_CONFLICT y sigue DELIVERED; quitada, vuelve', () => {
    const order = deliveredWithPairOut(true);

    expect(order.stepBack('DELIVERED', at(30), STAFF_ID, at(40))).toBe('REFUND_CONFLICT');
    expect([order.deliveryStatus, order.pullLog()]).toEqual(['DELIVERED', []]);
    const key = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    expect(order.voidRefund(1, { note: 'Era de otro pedido', key }, STAFF_ID, at(50)).result).toBe(
      'DONE'
    );
    expect(order.stepBack('DELIVERED', at(30), STAFF_ID, at(60))).toBe('DONE');
    expect(order.deliveryStatus).toBe('PREPARED');
  });

  it('OD «Pair taken out before the delivery»: vuelve como cualquier otro y el par sigue en devolución', () => {
    const order = deliveredWithPairOut(false);

    expect(order.stepBack('DELIVERED', at(30), STAFF_ID, at(40))).toBe('DONE');
    expect([order.deliveryStatus, order.refunds[0]?.status]).toEqual(['PREPARED', 'DUE']);
  });
}

function returnedPairOrderCases(): void {
  it('la hora y el paso se miran antes que la devolución: CONFLICT, no REFUND_CONFLICT', () => {
    const order = deliveredWithPairOut(true);

    expect(order.stepBack('DELIVERED', at(31), STAFF_ID, at(40))).toBe('CONFLICT');
    expect(order.stepBack('PREPARED', at(10), STAFF_ID, at(40))).toBe('CONFLICT');
  });

  it('ya en el anterior es SAME aunque tenga un par devuelto', () => {
    const delivered = deliveredWithPairOut(true).snapshot();
    const order = Order.restore({ ...delivered, deliveryStatus: 'PREPARED', deliveredAt: null });

    expect(order.stepBack('DELIVERED', at(30), STAFF_ID, at(40))).toBe('SAME');
  });
}

describe('stepBackChange, un par devuelto', () => {
  returnedPairCases();
  returnedPairOrderCases();
});

describe('stepBackChange, volver un paso', () => {
  backFromEachCases();
  backFromSentCases();
  beforeThisChangeCases();
  sameAndConflictCases();
});

describe('stepBackChange, lo que no vuelve', () => {
  movedMeanwhileCases();
  stepBackLogCases();
});
