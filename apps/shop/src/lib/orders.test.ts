import { describe, expect, it } from 'vitest';
import { refundOf, stubApi } from '../test/api-stub';
import {
  OrdersUnavailableError,
  getPublicOrder,
  placeWebOrder,
  type PublicOrder,
  type WebOrderBody,
} from './orders';

const BODY: WebOrderBody = {
  customer: { phone: '+59171234567', name: 'Ana' },
  lines: [{ sku: 'SAN-37-BEI', units: 1 }],
  deliveryMode: 'PICKUP',
};

const ORDER: PublicOrder = {
  id: 'abc',
  code: 'A-0012',
  linkCode: '7K3M9QX2AB',
  status: 'RESERVED',
  deliveryMode: 'PICKUP',
  totalCents: 28000,
  expiresAt: '2026-12-08T19:40:00.000Z',
  createdAt: '2026-12-08T19:10:00.000Z',
  lines: [],
};

describe('placeWebOrder', () => {
  it('manda Idempotency-Key, X-Forwarded-For y el cuerpo', async () => {
    const sent = stubApi({ placeOrder: { status: 201, body: ORDER } });
    const reply = await placeWebOrder(BODY, 'clave-1', '203.0.113.7');
    expect(reply).toEqual({ ok: true, status: 201, order: ORDER });
    expect(sent[0]?.method).toBe('POST');
    expect(sent[0]?.headers['idempotency-key']).toBe('clave-1');
    expect(sent[0]?.headers['x-forwarded-for']).toBe('203.0.113.7');
    expect(sent[0]?.body).toEqual(BODY);
  });

  it('un 409 vuelve como { ok: false, status, body }', async () => {
    const body = { code: 'PAIR_LIMIT_EXCEEDED' };
    stubApi({ placeOrder: { status: 409, body } });
    expect(await placeWebOrder(BODY, 'k', null)).toEqual({ ok: false, status: 409, body });
  });

  it('SK Unknown IP: con clientIp nulo no manda X-Forwarded-For', async () => {
    const sent = stubApi({ placeOrder: { status: 202, body: ORDER } });
    await placeWebOrder(BODY, 'k', null);
    expect(sent[0]?.headers).not.toHaveProperty('x-forwarded-for');
  });

  it('una API caída lanza OrdersUnavailableError', async () => {
    stubApi({ placeOrder: new Error('caída') });
    await expect(placeWebOrder(BODY, 'k', null)).rejects.toBeInstanceOf(OrdersUnavailableError);
  });
});

describe('placeWebOrder con sesión', () => {
  it('SK Order sent with the session: con sesión manda la cookie de clienta', async () => {
    const sent = stubApi({ placeOrder: { status: 201, body: ORDER } });
    await placeWebOrder(BODY, 'k', null, 'abc');
    expect(sent[0]?.headers['cookie']).toBe('clic_customer_sid=abc');
  });

  it('sin sesión no manda cookie', async () => {
    const sent = stubApi({ placeOrder: { status: 201, body: ORDER } });
    await placeWebOrder(BODY, 'k', null);
    expect(sent[0]?.headers).not.toHaveProperty('cookie');
  });
});

describe('getPublicOrder', () => {
  it('manda X-Forwarded-For con la IP', async () => {
    const sent = stubApi({ orders: { abc: ORDER } });
    const reply = await getPublicOrder('abc', '203.0.113.7');
    expect(reply).toEqual({ ok: true, status: 200, order: ORDER });
    expect(sent[0]?.pathname).toBe('/public/orders/abc');
    expect(sent[0]?.headers['x-forwarded-for']).toBe('203.0.113.7');
  });

  it('sin IP no manda la cabecera', async () => {
    const sent = stubApi({ orders: { abc: ORDER } });
    await getPublicOrder('abc', null);
    expect(sent[0]?.headers).not.toHaveProperty('x-forwarded-for');
  });

  it('un 404 devuelve null', async () => {
    stubApi({ orders: {} });
    expect(await getPublicOrder('nada', null)).toBeNull();
  });

  it('una API caída lanza OrdersUnavailableError', async () => {
    stubApi({ orders: { abc: new Error('caída') } });
    await expect(getPublicOrder('abc', null)).rejects.toBeInstanceOf(OrdersUnavailableError);
  });
});

describe('getPublicOrder con devoluciones', () => {
  it('SK API without refunds: la vista trae `refunds` tal cual y sin ellas no inventa ninguna', async () => {
    const refunds = [refundOf(28000, '2026-12-17T15:00:00Z'), refundOf()];
    stubApi({ orders: { abc: { ...ORDER, refunds }, sin: ORDER } });
    const withRefunds = await getPublicOrder('abc', null);
    expect(withRefunds?.ok && withRefunds.order.refunds).toEqual(refunds);
    const without = await getPublicOrder('sin', null);
    expect(without?.ok && without.order.refunds).toBeUndefined();
  });
});
