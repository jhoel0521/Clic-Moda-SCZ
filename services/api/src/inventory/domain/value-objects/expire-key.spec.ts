import { expireKey, parseExpireKey } from './expire-key.js';
import { ReservationId } from './ids.vo.js';
import { IdempotencyKey } from './stock-values.vo.js';

const DUE = new Date(1767225600000);
const ID = ReservationId.generate().value;

describe('expireKey', () => {
  it('SCQ «Key shapes»: la generación 0 no lleva sufijo y las siguientes sí', () => {
    expect(expireKey(ID, DUE, 0)).toBe(`EXPIRE:${ID}:1767225600000`);
    expect(expireKey(ID, DUE, 1)).toBe(`EXPIRE:${ID}:1767225600000:1`);
  });

  it('la generación 999999 da una clave de 64 caracteres que IdempotencyKey acepta', () => {
    const key = expireKey(ID, DUE, 999999);
    expect(key).toHaveLength(64);
    expect(IdempotencyKey.of(key).value).toBe(key);
  });
});

describe('parseExpireKey', () => {
  it('devuelve las tres partes, con generación 0 si no hay sufijo', () => {
    expect(parseExpireKey(expireKey(ID, DUE, 0))).toEqual({
      reservationId: ID,
      dueAtMs: 1767225600000,
      generation: 0,
    });
    expect(parseExpireKey(expireKey(ID, DUE, 7))?.generation).toBe(7);
  });

  it('da null si la clave no tiene la forma de EXPIRE', () => {
    expect(parseExpireKey(`RESERVE:${ID}`)).toBeNull();
    expect(parseExpireKey(`EXPIRE:${ID}`)).toBeNull();
    expect(parseExpireKey('EXPIRE:x:123')).toBeNull();
  });
});
