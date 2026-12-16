import {
  InvalidCommandTypeError,
  InvalidHolderRefError,
  InvalidLineNoError,
  InvalidIdempotencyKeyError,
  InvalidInventoryIdError,
  InvalidLocationError,
  InvalidOperatorError,
  InvalidQuantityError,
  InvalidReasonError,
  InvalidReorderLevelError,
} from '../errors/inventory.errors.js';
import {
  isReservationCommandType,
  parseCommandType,
  RETRY_POLICY,
  retryPolicyOf,
} from './command-values.js';
import { CommandId, MovementId, ReservationId, VariantId } from './ids.vo.js';
import { assertLineNo, HolderRef } from './reservation-values.js';
import {
  IdempotencyKey,
  Location,
  Operator,
  Quantity,
  Reason,
  ReorderLevel,
} from './stock-values.vo.js';

describe('Quantity', () => {
  it('positive acepta de 1 a 1000000 y count acepta además el 0', () => {
    expect(Quantity.positive(1).units).toBe(1);
    expect(Quantity.positive(1_000_000).units).toBe(1_000_000);
    expect(Quantity.count(0).units).toBe(0);
  });

  it.each([0, -1, 1.5, 1_000_001, Number.NaN])('positive rechaza %s', (units) => {
    expect(() => Quantity.positive(units)).toThrow(InvalidQuantityError);
  });

  it.each([-1, 2.5, 1_000_001])('count rechaza %s', (units) => {
    expect(() => Quantity.count(units)).toThrow(InvalidQuantityError);
  });
});

describe('Reason, Operator y Location', () => {
  it('Reason normaliza espacios y exige de 3 a 200 caracteres', () => {
    expect(Reason.of('  Compra   proveedor ').value).toBe('Compra proveedor');
    for (const raw of ['', 'ab', '  a ', 'x'.repeat(201)]) {
      expect(() => Reason.of(raw)).toThrow(InvalidReasonError);
    }
  });

  it('Operator exige de 1 a 100 caracteres', () => {
    expect(Operator.of(' u-1 ').value).toBe('u-1');
    for (const raw of ['', ' ', 'x'.repeat(101)]) {
      expect(() => Operator.of(raw)).toThrow(InvalidOperatorError);
    }
  });

  it('Location acepta hasta 40 caracteres', () => {
    expect(Location.of('Estante  A-2').value).toBe('Estante A-2');
    expect(() => Location.of('x'.repeat(41))).toThrow(InvalidLocationError);
    expect(() => Location.of('  ')).toThrow(InvalidLocationError);
  });
});

describe('IdempotencyKey y ReorderLevel', () => {
  it('IdempotencyKey acepta de 8 a 64 caracteres permitidos', () => {
    expect(IdempotencyKey.of(' abc-1234:x.y_z ').value).toBe('abc-1234:x.y_z');
    for (const raw of ['corta', 'con espacio 123', 'x'.repeat(65), 'ñandú-12345']) {
      expect(() => IdempotencyKey.of(raw)).toThrow(InvalidIdempotencyKeyError);
    }
  });

  it('ReorderLevel acepta enteros de 0 a 1000000', () => {
    expect(ReorderLevel.of(0).units).toBe(0);
    for (const units of [-1, 1.5, 1_000_001]) {
      expect(() => ReorderLevel.of(units)).toThrow(InvalidReorderLevelError);
    }
  });
});

describe('Tipos, identificadores y reintentos', () => {
  it('parseCommandType normaliza y rechaza lo desconocido', () => {
    expect(parseCommandType(' receive ')).toBe('RECEIVE');
    expect(() => parseCommandType('DELETE')).toThrow(InvalidCommandTypeError);
  });

  it('los identificadores validan el UUID y no se confunden entre tipos', () => {
    const value = VariantId.generate().value;
    expect(VariantId.of(value.toUpperCase()).value).toBe(value);
    expect(() => CommandId.of('x')).toThrow(InvalidInventoryIdError);
    expect(() => MovementId.of('')).toThrow(InvalidInventoryIdError);
    expect(VariantId.of(value).equals(CommandId.of(value) as unknown as VariantId)).toBe(false);
  });

  it('la espera entre reintentos crece de forma exponencial hasta 5 intentos', () => {
    expect(RETRY_POLICY.maxAttempts).toBe(5);
    expect([1, 2, 3].map(RETRY_POLICY.backoffMs)).toEqual([500, 1000, 2000]);
  });

  it('SELL y RELEASE reintentan 12 veces con una espera de 0,5 s hasta 300 s', () => {
    const patient = retryPolicyOf('SELL');
    expect(retryPolicyOf('RELEASE')).toBe(patient);
    expect(patient.maxAttempts).toBe(12);
    expect([1, 2, 9, 10, 11].map(patient.backoffMs)).toEqual([500, 1000, 128000, 256000, 300000]);
    for (const type of ['RESERVE', 'EXPIRE']) expect(retryPolicyOf(type)).toBe(RETRY_POLICY);
  });
});

describe('Valores de la reserva', () => {
  it('ReservationId valida el UUID', () => {
    expect(() => ReservationId.of('x')).toThrow(InvalidInventoryIdError);
    const value = ReservationId.generate().value;
    expect(ReservationId.of(value.toUpperCase()).value).toBe(value);
  });

  it('HolderRef recorta y exige de 1 a 64 caracteres', () => {
    expect(HolderRef.of(' ord-1 ').value).toBe('ord-1');
    expect(HolderRef.of('x'.repeat(64)).value).toHaveLength(64);
    for (const raw of ['', '   ', 'x'.repeat(65)]) {
      expect(() => HolderRef.of(raw)).toThrow(InvalidHolderRefError);
    }
  });

  it('assertLineNo exige un entero de 1 a 32767', () => {
    expect([assertLineNo(1), assertLineNo(32767)]).toEqual([1, 32767]);
    for (const n of [0, 1.5, 32768, Number.NaN]) {
      expect(() => assertLineNo(n)).toThrow(InvalidLineNoError);
    }
  });

  it('isReservationCommandType distingue los comandos de reserva y parseCommandType no los acepta', () => {
    expect(isReservationCommandType('RESERVE')).toBe(true);
    expect(isReservationCommandType('RECEIVE')).toBe(false);
    expect(() => parseCommandType('RESERVE')).toThrow(InvalidCommandTypeError);
  });
});
