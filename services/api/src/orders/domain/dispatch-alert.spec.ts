import { dispatchAlert, type AlertSubject } from './dispatch-alert.js';

const at = (iso: string): Date => new Date(`2026-12-17T${iso}:00Z`);
const MINUTE = 60_000;

const subject = (change: Partial<AlertSubject> = {}): AlertSubject => ({
  deliveryMode: 'PICKUP',
  deliveryStatus: 'PREPARED',
  pickupAt: null,
  sentAt: null,
  problem: null,
  ...change,
});

const pickup = (change: Partial<AlertSubject> = {}) =>
  subject({ pickupAt: at('15:00'), ...change });
const yango = (change: Partial<AlertSubject> = {}) =>
  subject({ deliveryMode: 'DELIVERY', deliveryStatus: 'SENT', sentAt: at('10:00'), ...change });
const terminalSent = (days: number, minutes = 0): AlertSubject =>
  subject({
    deliveryMode: 'TERMINAL',
    deliveryStatus: 'SENT',
    sentAt: new Date(at('10:00').getTime() - days * 86_400_000 - minutes * MINUTE),
  });

function pickupCases(): void {
  it('DB «Missed appointment»: a las 16:59 es null y a las 17:00 es PICKUP_MISSED', () => {
    expect(dispatchAlert(pickup(), at('16:59'))).toBeNull();
    expect(dispatchAlert(pickup(), at('17:00'))).toBe('PICKUP_MISSED');
  });

  it('sigue siendo PICKUP_MISSED horas después, también con el pedido por preparar', () => {
    expect(dispatchAlert(pickup({ deliveryStatus: 'PENDING' }), at('20:00'))).toBe('PICKUP_MISSED');
  });

  it('un recojo sin cita, o ya entregado, no tiene aviso', () => {
    expect(dispatchAlert(subject(), at('23:00'))).toBeNull();
    expect(dispatchAlert(pickup({ deliveryStatus: 'DELIVERED' }), at('23:00'))).toBeNull();
  });
}

function yangoCases(): void {
  it('DB «Yango without news»: a las 12:59 es null y a las 13:00 es NOT_CONFIRMED', () => {
    expect(dispatchAlert(yango(), at('12:59'))).toBeNull();
    expect(dispatchAlert(yango(), at('13:00'))).toBe('NOT_CONFIRMED');
  });

  it('un pedido a domicilio que todavía no salió no tiene aviso', () => {
    const waiting = yango({ deliveryStatus: 'PREPARED', sentAt: null });

    expect(dispatchAlert(waiting, at('23:00'))).toBeNull();
  });

  it('un SENT sin hora de salida no tiene aviso', () => {
    expect(dispatchAlert(yango({ sentAt: null }), at('23:00'))).toBeNull();
  });
}

function terminalCases(): void {
  it('DB «Terminal without news»: salió hace 4 días es null y hace 5 es NOT_CONFIRMED', () => {
    const now = at('10:00');

    expect(dispatchAlert(terminalSent(4), now)).toBeNull();
    expect(dispatchAlert(terminalSent(5), now)).toBe('NOT_CONFIRMED');
  });

  it('un minuto antes de los 5 días es null y justo a los 5 días es NOT_CONFIRMED', () => {
    const now = at('10:00');

    expect(dispatchAlert(terminalSent(5, -1), now)).toBeNull();
    expect(dispatchAlert(terminalSent(5, 0), now)).toBe('NOT_CONFIRMED');
  });
}

function problemCases(): void {
  it('DB «Problem first»: un recojo con la cita pasada hace 3 horas y un problema da PROBLEM', () => {
    const troubled = pickup({ problem: { kind: 'PAIR_MISSING' } });

    expect(dispatchAlert(troubled, at('18:00'))).toBe('PROBLEM');
  });

  it('un problema da PROBLEM aunque no haya ningún plazo vencido', () => {
    expect(dispatchAlert(yango({ problem: { kind: 'OTHER' } }), at('10:01'))).toBe('PROBLEM');
  });

  it('ningún aviso depende de la zona del servidor: se calcula con instantes', () => {
    const now = new Date('2026-12-17T21:00:00-04:00');

    expect(dispatchAlert(pickup({ pickupAt: new Date('2026-12-17T19:00:00-04:00') }), now)).toBe(
      'PICKUP_MISSED'
    );
  });
}

describe('dispatchAlert', () => {
  pickupCases();
  yangoCases();
  terminalCases();
  problemCases();
});
