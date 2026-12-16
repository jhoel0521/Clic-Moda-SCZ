import {
  at,
  BASE_TIME,
  orderIn,
  STAFF_ID,
  type OrderOptions,
} from '../../testing/order-builders.js';
import { DeliveryAddress } from '../value-objects/delivery-address.vo.js';
import type { OrderStatus } from '../value-objects/order-values.js';
import type { Order } from './order.entity.js';

const OTHER_ID = '44444444-4444-4444-8444-444444444444';
const ADDRESS = DeliveryAddress.parse('Calle Sucre 123, Equipetrol') as DeliveryAddress;

// Un pedido `PAID` de recojo por preparar; cada prueba cambia lo que le importa.
const paid = (options: OrderOptions = {}): Order =>
  orderIn('PAID', ['SOLD'], { deliveryMode: 'PICKUP', ...options });

const prepared = (options: OrderOptions = {}): Order =>
  paid({ deliveryStatus: 'PREPARED', preparedAt: at(10), preparedBy: STAFF_ID, ...options });

const delivered = (options: OrderOptions = {}): Order =>
  prepared({ deliveryStatus: 'DELIVERED', deliveredAt: at(20), deliveredBy: OTHER_ID, ...options });

// Lo que cambia con un paso: nada más que el paso, sus horas y sus personas.
const stepOf = (order: Order) => ({
  ...{ step: order.deliveryStatus, preparedAt: order.preparedAt, preparedBy: order.preparedBy },
  ...{ deliveredAt: order.deliveredAt, deliveredBy: order.deliveredBy },
});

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
    expect(order.status).toBe('PAID');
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

function setDeliveryCases(): void {
  it('de recojo a domicilio guarda la dirección', () => {
    const order = paid();

    expect(order.setDelivery('DELIVERY', ADDRESS, at(30))).toBe('DONE');
    expect([order.deliveryMode, order.deliveryAddress]).toEqual(['DELIVERY', ADDRESS.value]);
    expect(order.updatedAt).toEqual(at(30));
  });

  it('PICKUP con una dirección la deja nula', () => {
    const order = paid({ deliveryMode: 'DELIVERY', deliveryAddress: ADDRESS.value });

    expect(order.setDelivery('PICKUP', ADDRESS, at(30))).toBe('DONE');
    expect([order.deliveryMode, order.deliveryAddress]).toEqual(['PICKUP', null]);
  });

  it('vale antes del pago y no cambia el paso', () => {
    const order = orderIn('RESERVED', ['ACTIVE'], { deliveryMode: 'PICKUP' });

    expect(order.setDelivery('DELIVERY', ADDRESS, at(30))).toBe('DONE');
    expect([order.status, order.deliveryStatus]).toEqual(['RESERVED', 'PENDING']);
  });

  it('vale con el pedido PREPARED', () => {
    const order = prepared();

    expect(order.setDelivery('DELIVERY', ADDRESS, at(30))).toBe('DONE');
    expect(order.deliveryStatus).toBe('PREPARED');
  });
}

function setDeliveryClosedCases(): void {
  it('con el pedido DELIVERED da CONFLICT y no cambia nada', () => {
    const order = delivered({ deliveryMode: 'PICKUP' });
    const before = order.snapshot();

    expect(order.setDelivery('DELIVERY', ADDRESS, at(30))).toBe('CONFLICT');
    expect(order.snapshot()).toEqual(before);
  });

  it.each<OrderStatus>(['CANCELLED', 'REJECTED'])('con el pedido %s da CONFLICT', (status) => {
    const order = orderIn(status, ['RELEASED'], { deliveryMode: 'PICKUP' });

    expect(order.setDelivery('DELIVERY', ADDRESS, at(30))).toBe('CONFLICT');
    expect(order.deliveryMode).toBe('PICKUP');
  });

  it('a domicilio sin dirección es un error de quien llama', () => {
    expect(() => paid().setDelivery('DELIVERY', null, at(30))).toThrow();
  });
}

function eventsCases(): void {
  it('ningún paso publica eventos', () => {
    const order = paid();
    order.markPrepared(STAFF_ID, at(30));
    order.markDelivered(STAFF_ID, at(40));
    order.setDelivery('DELIVERY', ADDRESS, at(50));

    expect(order.pullEvents()).toEqual([]);
  });
}

describe('Paso de entrega del pedido', () => {
  preparedCases();
  preparedAgainCases();
  deliveredCases();
  deliveredAgainCases();
  setDeliveryCases();
  setDeliveryClosedCases();
  eventsCases();
});
