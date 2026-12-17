import { toOrderResult } from '../../application/dtos/order.dtos.js';
import type { OrderStatus } from '../../domain/value-objects/order-values.js';
import { orderIn } from '../../testing/order-builders.js';
import { createStatusCode, toOrderResponse } from './orders.dto.js';

const staff = (status: OrderStatus, replayed: boolean) => ({
  order: { status, id: 'x', code: 'A-0001', lines: [] },
  replayed,
});
const web = (status: OrderStatus, replayed: boolean) => ({
  order: { status, id: 'x', code: 'B-0001', totalCents: 0 },
  replayed,
});

describe('createStatusCode', () => {
  it.each(['RESERVING', 'CONFIRMING'] as const)('da 202 con el pedido en %s', (status) => {
    expect(createStatusCode(staff(status, false))).toBe(202);
    expect(createStatusCode(staff(status, true))).toBe(202);
    expect(createStatusCode(web(status, false))).toBe(202);
    expect(createStatusCode(web(status, true))).toBe(202);
  });

  it('da 200 al repetir una clave con el pedido estable, del personal o web', () => {
    expect(createStatusCode(staff('RESERVED', true))).toBe(200);
    expect(createStatusCode(web('REJECTED', true))).toBe(200);
  });

  it('da 201 al crear un pedido estable, del personal o web', () => {
    expect(createStatusCode(staff('RESERVED', false))).toBe(201);
    expect(createStatusCode(web('RESERVED', false))).toBe(201);
    expect(createStatusCode(web('REJECTED', false))).toBe(201);
  });
});

describe('toOrderResponse', () => {
  it('LK Order read by the team: la respuesta del personal no trae el código de enlace', () => {
    const order = orderIn('RESERVED', ['ACTIVE'], { source: 'WEB' });
    const result = toOrderResult(order, []);
    const contact = { customerPhone: '+59170000001', customerName: null, recipientName: null };
    const response = toOrderResponse(result, { ...contact, deliveryAddress: null }, new Map());

    expect(result.linkCode).toBe(order.linkCode.value);
    expect(response).not.toHaveProperty('linkCode');
    expect(JSON.stringify(response)).not.toContain(order.linkCode.value);
  });
});
