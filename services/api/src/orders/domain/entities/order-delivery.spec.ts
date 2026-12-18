import {
  at,
  BASE_TIME,
  CUSTOMER_ID,
  ORDER_ID,
  orderIn,
  STAFF_ID,
  type OrderOptions,
} from '../../testing/order-builders.js';
import { DeliveryAddress } from '../value-objects/delivery-address.vo.js';
import { DestinationCity } from '../value-objects/destination-city.vo.js';
import { DispatchText, RECIPIENT_NAME_MAX } from '../value-objects/dispatch-text.vo.js';
import { OrderLinkCode } from '../value-objects/order-link-code.vo.js';
import type { DeliveryMode, DeliveryStatus, OrderStatus } from '../value-objects/order-values.js';
import { PickupTime } from '../value-objects/pickup-time.vo.js';
import { RecipientPhone } from '../value-objects/recipient-phone.vo.js';
import { Order } from './order.entity.js';

const OTHER_ID = '44444444-4444-4444-8444-444444444444';
const ADDRESS = DeliveryAddress.parse('Calle Sucre 123, Equipetrol') as DeliveryAddress;
const NEW_ADDRESS = DeliveryAddress.parse('Avenida Banzer 456') as DeliveryAddress;
const CITY = DestinationCity.parse('Cochabamba') as DestinationCity;
const OTHER_CITY = DestinationCity.parse('Tarija') as DestinationCity;
const NAME = DispatchText.parse('Luis Rojas', RECIPIENT_NAME_MAX) as DispatchText;
const PHONE = RecipientPhone.parse('+59170000001') as RecipientPhone;
const FUTURE = new Date('2026-12-03T16:00:00Z');
const PAST = new Date('2026-12-01T16:00:00Z');
const pickupAt = (value: Date): PickupTime => PickupTime.parse(value, BASE_TIME) as PickupTime;

// Un pedido `PAID` de recojo por preparar; cada prueba cambia lo que le importa.
const paid = (options: OrderOptions = {}): Order =>
  orderIn('PAID', ['SOLD'], { deliveryMode: 'PICKUP', ...options });

const prepared = (options: OrderOptions = {}): Order =>
  paid({ deliveryStatus: 'PREPARED', preparedAt: at(10), preparedBy: STAFF_ID, ...options });

const delivered = (options: OrderOptions = {}): Order =>
  prepared({ deliveryStatus: 'DELIVERED', deliveredAt: at(20), deliveredBy: OTHER_ID, ...options });

const terminal = (options: OrderOptions = {}): Order =>
  paid({
    deliveryMode: 'TERMINAL',
    deliveryCity: CITY.value,
    recipientName: NAME.value,
    ...options,
  });

// Un pedido a domicilio ya en camino, con su guía.
const onTheRoad = (): Order =>
  paid({
    deliveryMode: 'DELIVERY',
    deliveryAddress: ADDRESS.value,
    deliveryStatus: 'SENT',
    preparedAt: at(10),
    preparedBy: STAFF_ID,
    sentAt: at(15),
    sentBy: OTHER_ID,
    tracking: 'TB-88123',
  });

// Lo que cambia con un paso: nada más que el paso, sus horas y sus personas.
const stepOf = (order: Order) => ({
  ...{ step: order.deliveryStatus, preparedAt: order.preparedAt, preparedBy: order.preparedBy },
  ...{ deliveredAt: order.deliveredAt, deliveredBy: order.deliveredBy },
});

const to = (mode: DeliveryMode, extra: object = {}) => ({ mode, ...extra });
const toAddress = (mode: DeliveryMode) => to(mode, { address: ADDRESS });

function newOrderCases(): void {
  it('OD «New order»: un pedido WEB nace por preparar, sin horas ni personas de entrega', () => {
    const line = { lineNo: 1, variantId: 'v1', sku: 'S1', units: 1, priceCents: 1000 };
    const order = Order.place(
      {
        ...{ id: ORDER_ID, customerId: CUSTOMER_ID, source: 'WEB' as const },
        deliveryMode: 'PICKUP',
        ...{ ref: null, recipientName: null, cartCode: null, createdBy: null },
        ...{ linkCode: OrderLinkCode.generate(), lines: [{ ...line, reservationId: 'r1' }] },
      },
      BASE_TIME
    );

    expect(stepOf(order)).toEqual({
      ...{ step: 'PENDING', preparedAt: null, preparedBy: null },
      ...{ deliveredAt: null, deliveredBy: null },
    });
    expect([order.sentAt, order.sentBy]).toEqual([null, null]);
  });
}

function pickupRoadCases(): void {
  it('OD «Prepared then delivered»: el recojo sigue PAID y guarda sus dos horas y personas', () => {
    const order = paid();
    const ten = new Date('2026-12-02T10:00:00Z');
    const three = new Date('2026-12-02T15:00:00Z');

    expect(order.markPrepared(STAFF_ID, ten)).toBe('DONE');
    expect(order.markDelivered(OTHER_ID, three)).toBe('DONE');
    expect(stepOf(order)).toEqual({
      ...{ step: 'DELIVERED', preparedAt: ten, preparedBy: STAFF_ID },
      ...{ deliveredAt: three, deliveredBy: OTHER_ID },
    });
    expect(order.status).toBe('PAID');
  });
}

function homeRoadCases(): void {
  it('OD «Home delivery goes through the road»: preparado, salió y entregado con sus horas', () => {
    const order = paid({ deliveryMode: 'DELIVERY', deliveryAddress: ADDRESS.value });
    const ten = new Date('2026-12-02T10:00:00Z');
    const eleven = new Date('2026-12-02T11:00:00Z');
    const twelve = new Date('2026-12-02T12:00:00Z');

    expect(order.markPrepared(STAFF_ID, ten)).toBe('DONE');
    expect(order.markSent(OTHER_ID, eleven)).toBe('DONE');
    expect(order.markDelivered(STAFF_ID, twelve)).toBe('DONE');
    expect([order.deliveryStatus, order.preparedAt, order.sentAt, order.deliveredAt]).toEqual([
      'DELIVERED',
      ten,
      eleven,
      twelve,
    ]);
    expect([order.sentBy, order.status]).toEqual([OTHER_ID, 'PAID']);
  });

  it('un pedido por terminal también sale antes de entregarse', () => {
    const order = paid({ deliveryMode: 'TERMINAL', deliveryCity: CITY.value });

    expect(order.markDelivered(STAFF_ID, at(5))).toBe('CONFLICT');
    expect(order.markPrepared(STAFF_ID, at(10))).toBe('DONE');
    expect(order.markSent(STAFF_ID, at(20))).toBe('DONE');
  });
}

function preparedCases(): void {
  it('un pedido PAID de recojo pasa a PREPARED con la hora y la persona', () => {
    const order = paid();

    expect(order.markPrepared(STAFF_ID, at(30))).toBe('DONE');
    expect(stepOf(order)).toMatchObject({ step: 'PREPARED', preparedAt: at(30) });
    expect(order.preparedBy).toBe(STAFF_ID);
    expect([order.status, order.updatedAt]).toEqual(['PAID', at(30)]);
  });

  it('a domicilio con dirección también se prepara', () => {
    const order = paid({ deliveryMode: 'DELIVERY', deliveryAddress: ADDRESS.value });

    expect(order.markPrepared(STAFF_ID, at(30))).toBe('DONE');
    expect(order.deliveryStatus).toBe('PREPARED');
  });

  it('a domicilio sin dirección da ADDRESS_MISSING y no cambia nada', () => {
    const order = paid({ deliveryMode: 'DELIVERY' });
    const before = order.snapshot();

    expect(order.markPrepared(STAFF_ID, at(30))).toBe('ADDRESS_MISSING');
    expect(order.snapshot()).toEqual(before);
    expect(order.pullLog()).toEqual([]);
  });
}

function preparedAgainCases(): void {
  it('PREPARED da SAME: la primera persona se queda y updatedAt no cambia', () => {
    const order = prepared();

    expect(order.markPrepared(OTHER_ID, at(40))).toBe('SAME');
    expect(order.preparedBy).toBe(STAFF_ID);
    expect(order.preparedAt).toEqual(at(10));
    expect(order.updatedAt).toEqual(BASE_TIME);
  });

  it('DELIVERED da SAME y no toca ninguna hora ni persona', () => {
    const order = delivered();
    const before = stepOf(order);

    expect(order.markPrepared(OTHER_ID, at(40))).toBe('SAME');
    expect(stepOf(order)).toEqual(before);
    expect(order.updatedAt).toEqual(BASE_TIME);
  });
}

function preparedConflictCases(): void {
  it.each<OrderStatus>(['RESERVING', 'RESERVED', 'CONFIRMING', 'CANCELLED', 'EXPIRED', 'REJECTED'])(
    'un pedido %s da CONFLICT sin cambios',
    (status) => {
      const order = orderIn(status, ['ACTIVE'], { deliveryMode: 'PICKUP' });
      const before = order.snapshot();

      expect(order.markPrepared(STAFF_ID, at(30))).toBe('CONFLICT');
      expect(order.snapshot()).toEqual(before);
    }
  );
}

function deliveredCases(): void {
  it('desde PREPARED pasa a DELIVERED con la hora y la persona de la entrega', () => {
    const order = prepared();

    expect(order.markDelivered(OTHER_ID, at(50))).toBe('DONE');
    expect(stepOf(order)).toEqual({
      ...{ step: 'DELIVERED', preparedAt: at(10), preparedBy: STAFF_ID },
      ...{ deliveredAt: at(50), deliveredBy: OTHER_ID },
    });
  });

  it('desde PENDING da CONFLICT: no se salta un paso', () => {
    const order = paid();

    expect(order.markDelivered(STAFF_ID, at(50))).toBe('CONFLICT');
    expect(order.deliveryStatus).toBe('PENDING');
  });
}

function deliveredAgainCases(): void {
  it('desde DELIVERED da SAME y la primera entrega se queda', () => {
    const order = delivered();

    expect(order.markDelivered(STAFF_ID, at(60))).toBe('SAME');
    expect([order.deliveredAt, order.deliveredBy]).toEqual([at(20), OTHER_ID]);
    expect(order.updatedAt).toEqual(BASE_TIME);
  });

  it('un pedido que no está PAID da CONFLICT', () => {
    const order = orderIn('CONFIRMING', ['ACTIVE'], { deliveryMode: 'PICKUP' });

    expect(order.markDelivered(STAFF_ID, at(50))).toBe('CONFLICT');
  });
}

describe('Paso de entrega del pedido', () => {
  newOrderCases();
  pickupRoadCases();
  homeRoadCases();
  preparedCases();
  preparedAgainCases();
  preparedConflictCases();
  deliveredCases();
  deliveredAgainCases();
});

// ---- La tabla: 3 modalidades × 5 pasos × 3 acciones, sin problema y con problema abierto ----

type Action = 'prepared' | 'sent' | 'delivered';
type Expected = 'DONE' | 'SAME' | 'CONFLICT';

const STEPS: DeliveryStatus[] = ['PENDING', 'PREPARED', 'SENT', 'DELIVERED', 'RETURNED'];
const ACTIONS: Action[] = ['prepared', 'sent', 'delivered'];
const ROAD_TABLE: Record<DeliveryStatus, Expected[]> = {
  PENDING: ['DONE', 'CONFLICT', 'CONFLICT'],
  PREPARED: ['SAME', 'DONE', 'CONFLICT'],
  SENT: ['SAME', 'SAME', 'DONE'],
  DELIVERED: ['SAME', 'SAME', 'SAME'],
  RETURNED: ['CONFLICT', 'CONFLICT', 'CONFLICT'],
};
// El recojo no pasa por «salió»; su paso `SENT` no existe y todo da CONFLICT.
const PICKUP_TABLE: Record<DeliveryStatus, Expected[]> = {
  PENDING: ['DONE', 'CONFLICT', 'CONFLICT'],
  PREPARED: ['SAME', 'CONFLICT', 'DONE'],
  SENT: ['CONFLICT', 'CONFLICT', 'CONFLICT'],
  DELIVERED: ['SAME', 'CONFLICT', 'SAME'],
  RETURNED: ['CONFLICT', 'CONFLICT', 'CONFLICT'],
};
const TABLES: Record<DeliveryMode, Record<DeliveryStatus, Expected[]>> = {
  PICKUP: PICKUP_TABLE,
  DELIVERY: ROAD_TABLE,
  TERMINAL: ROAD_TABLE,
};

function orderAt(mode: DeliveryMode, step: DeliveryStatus, problem: boolean): Order {
  const place = { deliveryAddress: mode === 'DELIVERY' ? ADDRESS.value : null };
  const city = { deliveryCity: mode === 'TERMINAL' ? CITY.value : null };
  const open = problem ? { problemKind: 'PAIR_MISSING' as const, problemAt: at(5) } : {};
  return paid({ deliveryMode: mode, deliveryStatus: step, ...place, ...city, ...open });
}

const RUN: Record<Action, (order: Order) => string> = {
  prepared: (order) => order.markPrepared(STAFF_ID, at(60)),
  sent: (order) => order.markSent(STAFF_ID, at(60)),
  delivered: (order) => order.markDelivered(STAFF_ID, at(60)),
};

function rowsOf(mode: DeliveryMode, step: DeliveryStatus) {
  return ACTIONS.flatMap((action, index) =>
    [false, true].map((problem) => {
      const base = TABLES[mode][step][index];
      const expected = problem && base === 'DONE' ? 'PROBLEM_OPEN' : base;
      return [mode, step, action, problem ? 'con problema' : 'sin problema', expected] as const;
    })
  );
}

const MODES: DeliveryMode[] = ['PICKUP', 'DELIVERY', 'TERMINAL'];
const ROWS = MODES.flatMap((mode) => STEPS.flatMap((step) => rowsOf(mode, step)));
const DONE_ROWS = ROWS.filter((row) => row[4] === 'DONE');
const OTHER_ROWS = ROWS.filter((row) => row[4] !== 'DONE');

describe('Avanzar, salir y entregar: la tabla de D1', () => {
  it.each(ROWS)('%s en %s, «%s» %s: %s', (mode, step, action, withProblem, expected) => {
    const order = orderAt(mode, step, withProblem === 'con problema');
    const before = order.snapshot();

    expect(RUN[action](order)).toBe(expected);
    if (expected !== 'DONE') expect(order.snapshot()).toEqual(before);
  });

  it.each(DONE_ROWS)('%s en %s, «%s» %s: anota una sola entrada', (mode, step, action) => {
    const order = orderAt(mode, step, false);
    RUN[action](order);

    expect(order.pullLog()).toEqual([
      { kind: action.toUpperCase(), detail: null, by: STAFF_ID, at: at(60) },
    ]);
  });

  it.each(OTHER_ROWS)('%s en %s, «%s» %s: %s no agrega historial', (mode, step, action, p) => {
    const order = orderAt(mode, step, p === 'con problema');
    RUN[action](order);

    expect(order.pullLog()).toEqual([]);
  });
});

describe('Avanzar de paso: el orden de las comprobaciones', () => {
  it('repetir un paso no agrega una segunda anotación', () => {
    const order = paid();
    order.markPrepared(STAFF_ID, at(10));
    order.markPrepared(OTHER_ID, at(20));

    expect(order.pullLog()).toHaveLength(1);
  });

  it('a domicilio sin dirección y con problema abierto da PROBLEM_OPEN, que se mira primero', () => {
    const order = paid({ deliveryMode: 'DELIVERY', problemKind: 'OTHER', problemNote: 'x' });

    expect(order.markPrepared(STAFF_ID, at(10))).toBe('PROBLEM_OPEN');
  });

  it('SAME gana a PROBLEM_OPEN: repetir un paso ya hecho no se queja del problema', () => {
    const order = prepared({ problemKind: 'PAIR_DAMAGED' });

    expect(order.markPrepared(OTHER_ID, at(40))).toBe('SAME');
  });

  it('CONFLICT gana a SAME: «salió» en un recojo entregado no es 200', () => {
    expect(delivered().markSent(STAFF_ID, at(40))).toBe('CONFLICT');
  });
});

// ---- Modalidad y datos de la entrega ----

function setDeliveryCases(): void {
  it('de recojo a domicilio guarda la dirección y anota modalidad y dirección', () => {
    const order = paid();

    const outcome = order.setDelivery(toAddress('DELIVERY'), STAFF_ID, at(30));

    expect(outcome).toEqual({ result: 'DONE', fields: [] });
    expect([order.deliveryMode, order.deliveryAddress]).toEqual(['DELIVERY', ADDRESS.value]);
    expect(order.pullLog()).toEqual([
      { kind: 'DELIVERY_CHANGED', detail: 'mode,address', by: STAFF_ID, at: at(30) },
    ]);
  });

  it('PICKUP con una dirección la deja nula', () => {
    const order = paid({ deliveryMode: 'DELIVERY', deliveryAddress: ADDRESS.value });

    order.setDelivery(toAddress('PICKUP'), STAFF_ID, at(30));

    expect([order.deliveryMode, order.deliveryAddress]).toEqual(['PICKUP', null]);
  });

  it('vale antes del pago y no cambia el paso', () => {
    const order = orderIn('RESERVED', ['ACTIVE'], { deliveryMode: 'PICKUP' });

    expect(order.setDelivery(toAddress('DELIVERY'), STAFF_ID, at(30)).result).toBe('DONE');
    expect([order.status, order.deliveryStatus]).toEqual(['RESERVED', 'PENDING']);
  });
}

function setDeliveryHistoryCases(): void {
  it('guardar lo mismo no anota historial ni toca updatedAt', () => {
    const order = paid({ deliveryMode: 'DELIVERY', deliveryAddress: ADDRESS.value });

    const outcome = order.setDelivery(toAddress('DELIVERY'), STAFF_ID, at(30));

    expect(outcome.result).toBe('DONE');
    expect(order.pullLog()).toEqual([]);
    expect(order.updatedAt).toEqual(BASE_TIME);
  });

  it('cambiar solo la ciudad anota `city` y ninguna de las dos ciudades', () => {
    const order = terminal();

    order.setDelivery(to('TERMINAL', { city: OTHER_CITY }), STAFF_ID, at(30));

    const [entry, ...rest] = order.pullLog();
    expect(rest).toEqual([]);
    expect(entry).toEqual({ kind: 'DELIVERY_CHANGED', detail: 'city', by: STAFF_ID, at: at(30) });
    expect(entry.detail).not.toMatch(/Cochabamba|Tarija/);
  });
}

function setDeliveryRoadCases(): void {
  it('corregir la dirección con el pedido en camino conserva la hora, la persona y la guía', () => {
    const order = onTheRoad();

    const outcome = order.setDelivery(to('DELIVERY', { address: NEW_ADDRESS }), STAFF_ID, at(30));

    expect(outcome.result).toBe('DONE');
    expect([order.deliveryAddress, order.deliveryStatus]).toEqual([NEW_ADDRESS.value, 'SENT']);
    expect([order.sentAt, order.sentBy, order.tracking]).toEqual([at(15), OTHER_ID, 'TB-88123']);
  });

  it('cambiar la modalidad de un pedido SENT da CONFLICT y no cambia nada', () => {
    const order = onTheRoad();
    const before = order.snapshot();

    expect(order.setDelivery(to('PICKUP'), STAFF_ID, at(30)).result).toBe('CONFLICT');
    expect(order.snapshot()).toEqual(before);
    expect(order.pullLog()).toEqual([]);
  });
}

function setDeliveryClosedCases(): void {
  it('con el pedido DELIVERED da CONFLICT y no cambia nada', () => {
    const order = delivered({ deliveryMode: 'PICKUP' });
    const before = order.snapshot();

    expect(order.setDelivery(toAddress('DELIVERY'), STAFF_ID, at(30)).result).toBe('CONFLICT');
    expect(order.snapshot()).toEqual(before);
  });

  it('con el pedido RETURNED da CONFLICT', () => {
    const order = paid({ deliveryStatus: 'RETURNED' });

    expect(order.setDelivery(toAddress('DELIVERY'), STAFF_ID, at(30)).result).toBe('CONFLICT');
  });

  it.each<OrderStatus>(['CANCELLED', 'REJECTED'])('con el pedido %s da CONFLICT', (status) => {
    const order = orderIn(status, ['RELEASED'], { deliveryMode: 'PICKUP' });

    expect(order.setDelivery(toAddress('DELIVERY'), STAFF_ID, at(30)).result).toBe('CONFLICT');
    expect(order.deliveryMode).toBe('PICKUP');
  });
}

function setDeliveryAddressInvalidCases(): void {
  it('INVALID con `address` null en un PREPARED a domicilio con dirección, sin cambiar nada', () => {
    const order = prepared({ deliveryMode: 'DELIVERY', deliveryAddress: ADDRESS.value });
    const before = order.snapshot();

    const outcome = order.setDelivery(to('DELIVERY', { address: null }), STAFF_ID, at(30));

    expect(outcome).toEqual({ result: 'INVALID', fields: ['address'] });
    expect(order.snapshot()).toEqual(before);
    expect(order.pullLog()).toEqual([]);
  });

  it('INVALID si el pedido no tiene dirección y no llega ninguna', () => {
    const outcome = paid().setDelivery(to('DELIVERY'), STAFF_ID, at(30));

    expect(outcome).toEqual({ result: 'INVALID', fields: ['address'] });
  });
}

function setDeliveryTerminalInvalidCases(): void {
  it('INVALID con ciudad y nombre faltantes a la vez en TERMINAL, antes de mirar el paso', () => {
    const order = delivered({ recipientName: null });

    const outcome = order.setDelivery(to('TERMINAL'), STAFF_ID, at(30));

    expect(outcome).toEqual({ result: 'INVALID', fields: ['city', 'recipientName'] });
    expect(order.deliveryMode).toBe('PICKUP');
  });

  it('un null en la ciudad o en el nombre de TERMINAL es INVALID y no un borrado', () => {
    const input = to('TERMINAL', { city: null, recipientName: null });

    const outcome = terminal().setDelivery(input, STAFF_ID, at(30));

    expect(outcome).toEqual({ result: 'INVALID', fields: ['city', 'recipientName'] });
  });

  it('TERMINAL con ciudad y nombre ya guardados vale sin enviarlos', () => {
    const order = paid({ recipientName: NAME.value, deliveryCity: CITY.value });

    expect(order.setDelivery(to('TERMINAL'), STAFF_ID, at(30)).result).toBe('DONE');
    expect([order.deliveryMode, order.deliveryCity]).toEqual(['TERMINAL', CITY.value]);
  });
}

function setDeliveryKeepCases(): void {
  it('lo ausente no se toca: cambiar solo el nombre deja la cita y el teléfono', () => {
    const order = paid({ pickupAt: FUTURE, recipientPhone: PHONE.value, recipientName: 'Ana' });

    order.setDelivery(to('PICKUP', { recipientName: NAME }), STAFF_ID, at(30));

    expect([order.recipientName, order.pickupAt, order.recipientPhone]).toEqual([
      NAME.value,
      FUTURE,
      PHONE.value,
    ]);
    expect(order.pullLog()[0].detail).toBe('recipientName');
  });

  it('null borra la cita y el teléfono de quien recibe', () => {
    const order = paid({ pickupAt: FUTURE, recipientPhone: PHONE.value });

    order.setDelivery(to('PICKUP', { pickupAt: null, recipientPhone: null }), STAFF_ID, at(30));

    expect([order.pickupAt, order.recipientPhone]).toEqual([null, null]);
    expect(order.pullLog()[0].detail).toBe('recipientPhone,pickupAt');
  });
}

function setDeliveryPickupCases(): void {
  it('una cita nueva y futura se guarda', () => {
    const order = paid();

    order.setDelivery(to('PICKUP', { pickupAt: pickupAt(FUTURE) }), STAFF_ID, at(30));

    expect(order.pickupAt).toEqual(FUTURE);
  });

  it('una cita nueva que ya pasó es INVALID en pickupAt', () => {
    const order = paid();

    const input = to('PICKUP', { pickupAt: pickupAt(PAST) });

    expect(order.setDelivery(input, STAFF_ID, at(30))).toEqual({
      ...{ result: 'INVALID', fields: ['pickupAt'] },
    });
    expect(order.pickupAt).toBeNull();
  });

  it('la misma cita ya guardada se acepta aunque haya pasado', () => {
    const order = paid({ pickupAt: PAST });

    const input = to('PICKUP', { pickupAt: pickupAt(PAST), recipientName: NAME });

    expect(order.setDelivery(input, STAFF_ID, at(30)).result).toBe('DONE');
    expect(order.pickupAt).toEqual(PAST);
  });
}

function setDeliveryPackedCases(): void {
  it('cambiar un recojo PREPARED a TERMINAL conserva el paso y quita la cita', () => {
    const order = prepared({ pickupAt: FUTURE });

    const input = to('TERMINAL', { city: CITY, recipientName: NAME });

    expect(order.setDelivery(input, STAFF_ID, at(30)).result).toBe('DONE');
    expect([order.deliveryStatus, order.deliveryMode, order.pickupAt]).toEqual([
      'PREPARED',
      'TERMINAL',
      null,
    ]);
  });

  it('ningún paso ni cambio de entrega publica eventos', () => {
    const order = paid();
    order.markPrepared(STAFF_ID, at(30));
    order.markDelivered(STAFF_ID, at(40));
    order.setDelivery(toAddress('DELIVERY'), STAFF_ID, at(50));

    expect(order.pullEvents()).toEqual([]);
  });
}

describe('Modalidad y datos de la entrega', () => {
  setDeliveryCases();
  setDeliveryHistoryCases();
  setDeliveryRoadCases();
  setDeliveryClosedCases();
});

describe('Modalidad y datos de la entrega: lo inválido y lo ausente', () => {
  setDeliveryAddressInvalidCases();
  setDeliveryTerminalInvalidCases();
  setDeliveryKeepCases();
  setDeliveryPickupCases();
  setDeliveryPackedCases();
});
