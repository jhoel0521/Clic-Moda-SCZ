import { InvalidOrderNumberError } from '../errors/order.errors.js';
import { OrderCode } from './order-code.vo.js';

const code = (n: number) => OrderCode.fromNumber(n).toString();

describe('OrderCode.fromNumber', () => {
  it('primeros pedidos de la primera serie', () => {
    expect([1, 12, 9999].map(code)).toEqual(['A-0001', 'A-0012', 'A-9999']);
  });

  it('la serie siguiente', () => {
    expect([10000, 19998].map(code)).toEqual(['B-0001', 'B-9999']);
  });

  it('las letras saltan la I y la O', () => {
    expect([79992, 79993].map(code)).toEqual(['H-9999', 'J-0001']);
  });

  it('después de Z viene AA', () => {
    expect([239976, 239977, 249976].map(code)).toEqual(['Z-9999', 'AA-0001', 'AB-0001']);
  });

  it('después de ZZ vienen tres letras', () => {
    expect([5999400, 5999401].map(code)).toEqual(['ZZ-9999', 'AAA-0001']);
    expect(OrderCode.parse('AAA-0001')).toBeNull();
  });

  it.each([0, -1, 1.5, Number.NaN])('rechaza %s', (n) => {
    expect(() => OrderCode.fromNumber(n)).toThrow(InvalidOrderNumberError);
  });
});

describe('OrderCode.parse', () => {
  it.each(['a12', 'A 12', 'a-0012', ' A-0012 ', 'A0012'])('"%s" es A-0012', (raw) => {
    expect(OrderCode.parse(raw)?.toString()).toBe('A-0012');
  });

  it('una serie de dos letras', () => {
    expect(OrderCode.parse('ab-7')?.toString()).toBe('AB-0007');
  });

  it.each(['A-0000', 'A12345', 'I-0001', 'O7', 'ABC-12', 'BOT-38', '12', ''])(
    '"%s" no es un código',
    (raw) => {
      expect(OrderCode.parse(raw)).toBeNull();
    }
  );

  it.each([1, 9999, 10000, 239977, 5999400])('ida y vuelta de %i', (n) => {
    expect(OrderCode.parse(code(n))?.toNumber()).toBe(n);
  });
});
