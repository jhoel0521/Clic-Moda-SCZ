import { at, orderIn, type OrderOptions } from '../../testing/order-builders.js';
import { DispatchText, NOTE_MAX, TRACKING_MAX } from '../value-objects/dispatch-text.vo.js';
import type { Order } from './order.entity.js';
import { kindDetail } from './order-texts.js';

const text = (raw: string, max = NOTE_MAX): DispatchText =>
  DispatchText.parse(raw, max) as DispatchText;

const paid = (options: OrderOptions = {}): Order =>
  orderIn('PAID', ['SOLD'], {
    deliveryMode: 'DELIVERY',
    deliveryAddress: 'Calle Sucre 123',
    ...options,
  });

const sent = (): Order =>
  paid({
    deliveryStatus: 'SENT',
    preparedAt: at(10),
    preparedBy: 'u',
    sentAt: at(20),
    sentBy: 'u',
  });

function noteCases(): void {
  it('guarda la nota limpia y toca updatedAt', () => {
    const order = paid();

    expect(order.setNote(text('  llamar   antes '), at(30))).toBe('DONE');
    expect([order.warehouseNote, order.updatedAt]).toEqual(['llamar antes', at(30)]);
  });

  it('OD «Note before payment»: vale con el pedido RESERVED y sigue ahí al pagarse', () => {
    const order = orderIn('RESERVED', ['ACTIVE'], { deliveryMode: 'PICKUP' });

    expect(order.setNote(text('llamar antes'), at(30))).toBe('DONE');
    expect(order.warehouseNote).toBe('llamar antes');
  });

  it('null la borra y repetir la misma nota da SAME sin tocar updatedAt', () => {
    const order = paid({ warehouseNote: 'llamar antes' });

    expect(order.setNote(text('llamar antes'), at(30))).toBe('SAME');
    expect(order.updatedAt).not.toEqual(at(30));
    expect(order.setNote(null, at(40))).toBe('DONE');
    expect(order.warehouseNote).toBeNull();
  });
}

function trackingCases(): void {
  it('OD «Tracking after the terminal»: guarda la guía de un pedido SENT', () => {
    const order = sent();

    expect(order.setTracking(text('TB-88123', TRACKING_MAX), at(30))).toBe('DONE');
    expect(order.tracking).toBe('TB-88123');
  });

  it('también en un pedido DELIVERED', () => {
    const order = paid({ deliveryStatus: 'DELIVERED', sentAt: at(20), sentBy: 'u' });

    expect(order.setTracking(text('TB-88123', TRACKING_MAX), at(30))).toBe('DONE');
  });

  it('null borra la guía y repetir la misma da SAME', () => {
    const order = sent();
    order.setTracking(text('TB-88123', TRACKING_MAX), at(30));

    expect(order.setTracking(text('TB-88123', TRACKING_MAX), at(40))).toBe('SAME');
    expect(order.setTracking(null, at(50))).toBe('DONE');
    expect(order.tracking).toBeNull();
  });
}

function trackingRefusedCases(): void {
  it('OD «Tracking before leaving»: un pedido PREPARED da CONFLICT', () => {
    const order = paid({ deliveryStatus: 'PREPARED', preparedAt: at(10), preparedBy: 'u' });

    expect(order.setTracking(text('TB-88123', TRACKING_MAX), at(30))).toBe('CONFLICT');
    expect(order.tracking).toBeNull();
  });

  it('un recojo da CONFLICT en cualquier paso', () => {
    const order = orderIn('PAID', ['SOLD'], {
      deliveryMode: 'PICKUP',
      deliveryStatus: 'DELIVERED',
    });

    expect(order.setTracking(text('TB-88123', TRACKING_MAX), at(30))).toBe('CONFLICT');
  });

  it('un pedido que no está PAID da CONFLICT', () => {
    const order = orderIn('RESERVED', ['ACTIVE'], { deliveryMode: 'DELIVERY' });

    expect(order.setTracking(text('TB-88123', TRACKING_MAX), at(30))).toBe('CONFLICT');
  });
}

describe('setNoteChange', () => {
  noteCases();
});

describe('setTrackingChange', () => {
  trackingCases();
  trackingRefusedCases();
});

describe('kindDetail', () => {
  it('sin nota es el tipo y con nota es «tipo: nota»', () => {
    expect(kindDetail('OTHER', null)).toBe('OTHER');
    expect(kindDetail('OTHER', 'se mojó')).toBe('OTHER: se mojó');
  });
});
