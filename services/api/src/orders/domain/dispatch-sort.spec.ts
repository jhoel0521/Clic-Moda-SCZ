import { sortDispatch, type SortSubject } from './dispatch-sort.js';

const at = (iso: string): Date => new Date(`2026-12-17T${iso}:00Z`);
const NOW = at('10:00');

const item = (number: number, change: Partial<SortSubject> = {}): SortSubject => ({
  number,
  alert: null,
  deliveryMode: 'DELIVERY',
  deliveryStatus: 'PENDING',
  paidAt: at('08:00'),
  preparedAt: null,
  sentAt: null,
  pickupAt: null,
  ...change,
});

const pickupAt = (number: number, time: string, change: Partial<SortSubject> = {}) =>
  item(number, { deliveryMode: 'PICKUP', paidAt: at('09:30'), pickupAt: at(time), ...change });

const numbersOf = (items: readonly SortSubject[], now = NOW): number[] =>
  sortDispatch(items, now).map((subject) => subject.number);

function urgencyCases(): void {
  it('DB «Appointment soon»: el recojo con cita a las 11:00 va antes que el pagado a las 8:00', () => {
    expect(numbersOf([item(1), pickupAt(2, '11:00')])).toEqual([2, 1]);
  });

  it('DB «Appointment tomorrow»: la cita de mañana va después del pagado a las 8:00', () => {
    const tomorrow = new Date('2026-12-18T15:00:00Z');

    expect(numbersOf([pickupAt(2, '11:00', { pickupAt: tomorrow }), item(1)])).toEqual([1, 2]);
  });

  it('una cita dentro de 2 horas justas es cercana y a 2 horas y un minuto no', () => {
    expect(numbersOf([item(1), pickupAt(2, '12:00')])).toEqual([2, 1]);
    expect(numbersOf([item(1), pickupAt(2, '12:01')])).toEqual([1, 2]);
  });

  it('una cita que ya pasó sin aviso también va antes del resto', () => {
    expect(numbersOf([item(1), pickupAt(2, '09:00')])).toEqual([2, 1]);
  });
}

function alertCases(): void {
  it('DB «Two alerts»: el problema va antes que el envío sin noticias', () => {
    const lost = item(1, { alert: 'NOT_CONFIRMED', deliveryStatus: 'SENT', sentAt: at('01:00') });
    const troubled = item(2, { alert: 'PROBLEM', paidAt: at('09:50') });

    expect(numbersOf([lost, troubled])).toEqual([2, 1]);
  });

  it('los avisos van en el orden PROBLEM, PICKUP_MISSED y NOT_CONFIRMED, antes de las citas', () => {
    const items = [
      pickupAt(1, '11:00'),
      item(2, { alert: 'NOT_CONFIRMED' }),
      pickupAt(3, '07:00', { alert: 'PICKUP_MISSED' }),
      item(4, { alert: 'PROBLEM' }),
    ];

    expect(numbersOf(items)).toEqual([4, 3, 2, 1]);
  });

  it('dentro de un aviso va primero el que entró antes a su paso', () => {
    const items = [
      item(1, { alert: 'PROBLEM', paidAt: at('09:00') }),
      item(2, { alert: 'PROBLEM', paidAt: at('08:00') }),
    ];

    expect(numbersOf(items)).toEqual([2, 1]);
  });
}

function stepClockCases(): void {
  it('cada pedido se mide por la hora de su paso: pagado, preparado o salido', () => {
    const items = [
      item(1, { deliveryStatus: 'PREPARED', preparedAt: at('09:00') }),
      item(2, { deliveryStatus: 'SENT', sentAt: at('08:30') }),
      item(3, { deliveryStatus: 'PENDING', paidAt: at('08:45') }),
    ];

    expect(numbersOf(items)).toEqual([2, 3, 1]);
  });

  it('las citas cercanas van por hora de cita', () => {
    expect(numbersOf([pickupAt(1, '11:30'), pickupAt(2, '10:30')])).toEqual([2, 1]);
  });

  it('el empate lo desempata el número de pedido, de menor a mayor', () => {
    const items = [item(5), item(3), item(4)];

    expect(numbersOf(items)).toEqual([3, 4, 5]);
  });

  it('no cambia la lista que recibe', () => {
    const items = [item(2, { paidAt: at('09:00') }), item(1)];

    sortDispatch(items, NOW);

    expect(items.map((subject) => subject.number)).toEqual([2, 1]);
  });
}

describe('sortDispatch', () => {
  urgencyCases();
  alertCases();
  stepClockCases();
});
