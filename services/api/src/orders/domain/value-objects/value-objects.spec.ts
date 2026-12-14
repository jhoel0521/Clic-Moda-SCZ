import { InvalidRefError, InvalidUnitsError } from '../errors/order.errors.js';
import { ORDER_SOURCES, type OrderSource } from './order-values.js';
import { Ref } from './ref.vo.js';
import { Units } from './units.vo.js';

describe('Ref', () => {
  it('rechaza un ref con espacios, mayúsculas o símbolos', () => {
    expect(() => Ref.of('Live Nov!')).toThrow(InvalidRefError);
  });

  it('acepta un ref con el formato de la tienda', () => {
    expect(Ref.of('live-nov').value).toBe('live-nov');
  });

  it.each(['', 'x'.repeat(33)])('rechaza el ref de largo inválido "%s"', (raw) => {
    expect(() => Ref.of(raw)).toThrow(InvalidRefError);
  });
});

describe('Units', () => {
  it('rechaza 0', () => {
    expect(() => Units.of(0)).toThrow(InvalidUnitsError);
  });

  it.each([-1, 1.5, Number.NaN])('rechaza %s', (n) => {
    expect(() => Units.of(n)).toThrow(InvalidUnitsError);
  });

  it('acepta un entero de 1 o más', () => {
    expect(Units.of(2).value).toBe(2);
  });
});

describe('ORDER_SOURCES', () => {
  it('incluye el origen WEB', () => {
    const web: OrderSource = 'WEB';

    expect(ORDER_SOURCES).toContain(web);
  });
});
