import { describe, expect, it } from 'vitest';
import { ORDER_STATUSES, ORDER_STATUS_TEXT, OPEN_STATUSES, holdUntil } from './order-status';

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

  it('los estados abiertos son los que se releen', () => {
    expect(OPEN_STATUSES).toEqual(['RESERVING', 'RESERVED', 'CONFIRMING']);
  });
});

describe('holdUntil', () => {
  it('da la hora de La Paz con reloj de 24 horas', () => {
    expect(holdUntil('2026-12-08T19:40:00Z')).toBe('15:40');
    expect(holdUntil('2026-12-09T03:05:00Z')).toBe('23:05');
  });
});
