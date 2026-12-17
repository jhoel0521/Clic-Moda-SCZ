import { describe, expect, it } from 'vitest';
import {
  ORDER_STATUSES,
  ORDER_STATUS_TEXT,
  holdUntil,
  isFinalOrder,
  orderStatusText,
} from './order-status';

describe('ORDER_STATUS_TEXT', () => {
  it.each([
    ['RESERVING', 'Estamos apartando tus pares'],
    ['RESERVED', 'Apartado'],
    ['CONFIRMING', 'Pago recibido, lo estamos confirmando'],
    ['PAID', 'Pagado'],
    ['EXPIRED', 'Venció el apartado'],
    ['REJECTED', 'No pudimos apartar tus pares'],
    ['CANCELLED', 'Cancelado'],
  ] as const)('%s dice «%s»', (status, title) => {
    expect(ORDER_STATUS_TEXT[status].title).toBe(title);
  });
});

describe('pasos siguientes', () => {
  it('cada estado tiene su paso siguiente', () => {
    for (const status of ORDER_STATUSES) {
      expect(ORDER_STATUS_TEXT[status].next.length).toBeGreaterThan(0);
    }
  });

  it('PAID, EXPIRED y REJECTED dicen lo que pide su escenario', () => {
    expect(ORDER_STATUS_TEXT.PAID.next).toContain('WhatsApp');
    expect(ORDER_STATUS_TEXT.PAID.next).toMatch(/entrega o el recojo/);
    expect(ORDER_STATUS_TEXT.EXPIRED.next).toMatch(/otra vez/);
    expect(ORDER_STATUS_TEXT.EXPIRED.next).toMatch(/pagaste.*código/);
    expect(ORDER_STATUS_TEXT.REJECTED.next).toMatch(/No se te cobró nada/);
  });
});

describe('isFinalOrder', () => {
  it.each([
    ['RESERVING', undefined, false],
    ['RESERVED', undefined, false],
    ['CONFIRMING', undefined, false],
    ['EXPIRED', undefined, false],
    ['REJECTED', undefined, true],
    ['CANCELLED', undefined, true],
    ['PAID', undefined, false],
    ['PAID', 'PENDING', false],
    ['PAID', 'PREPARED', false],
    ['PAID', 'DELIVERED', true],
  ] as const)('%s con paso %s: final %s', (status, step, expected) => {
    expect(isFinalOrder(status, step)).toBe(expected);
  });

  it('un estado desconocido no es final, ni siquiera con paso entregado', () => {
    expect(isFinalOrder('NUEVO', 'DELIVERED')).toBe(false);
  });
});

describe('holdUntil', () => {
  it('da la hora de La Paz con reloj de 24 horas', () => {
    expect(holdUntil('2026-12-08T19:40:00Z')).toBe('15:40');
    expect(holdUntil('2026-12-09T03:05:00Z')).toBe('23:05');
  });
});

function pendingAndPreparedCases(): void {
  it('un PAID por preparar dice lo de siempre, con las dos modalidades', () => {
    for (const mode of ['PICKUP', 'DELIVERY'] as const) {
      expect(orderStatusText('PAID', 'PENDING', mode)).toEqual(ORDER_STATUS_TEXT.PAID);
    }
  });

  it('un PAID preparado de recojo dice «Listo para recoger»', () => {
    expect(orderStatusText('PAID', 'PREPARED', 'PICKUP')).toEqual({
      title: 'Listo para recoger',
      next: 'Ya puedes recogerlo en el showroom. Muestra tu código al llegar.',
    });
  });

  it('un PAID preparado a domicilio dice «Listo para enviar»', () => {
    expect(orderStatusText('PAID', 'PREPARED', 'DELIVERY')).toEqual({
      title: 'Listo para enviar',
      next: 'Te escribimos por WhatsApp cuando salga.',
    });
  });
}

function deliveredAndOtherCases(): void {
  it('un PAID entregado dice «Entregado» en las dos modalidades', () => {
    for (const mode of ['PICKUP', 'DELIVERY'] as const) {
      const text = orderStatusText('PAID', 'DELIVERED', mode);
      expect(text.title).toBe('Entregado');
      expect(text.next).toBe(
        'Ya tienes tu pedido. Gracias por tu compra. Si algo no está bien, escríbenos por WhatsApp con tu código.'
      );
    }
  });

  it('sin deliveryStatus un PAID se lee como por preparar', () => {
    expect(orderStatusText('PAID', undefined, 'PICKUP')).toEqual(ORDER_STATUS_TEXT.PAID);
  });

  it.each(ORDER_STATUSES.filter((status) => status !== 'PAID'))(
    '%s no cambia con el paso de entrega',
    (status) => {
      for (const step of ['PENDING', 'PREPARED', 'DELIVERED', undefined] as const) {
        expect(orderStatusText(status, step, 'DELIVERY')).toEqual(ORDER_STATUS_TEXT[status]);
      }
    }
  );
}

describe('orderStatusText: por preparar y preparado', pendingAndPreparedCases);
describe('orderStatusText: entregado y otros estados', deliveredAndOtherCases);
