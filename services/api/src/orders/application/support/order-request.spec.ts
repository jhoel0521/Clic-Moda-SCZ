import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import type { PlaceOrderCommand } from '../dtos/order.dtos.js';
import { requestHashOf, validatePlaceOrder } from './order-request.js';

const LIMITS = { cartMaxLines: 10, cartMaxUnits: 10 };
const VARIANT_A = '44444444-4444-4444-8444-444444444444';
const VARIANT_B = '55555555-5555-4555-8555-555555555555';

// Un pedido válido con líneas; cada caso cambia lo que prueba.
function command(change: Partial<PlaceOrderCommand> = {}): PlaceOrderCommand {
  return {
    ...{ source: 'STAFF', customer: { phone: '+59170000001', name: 'Ana' }, cartCode: null },
    ...{ lines: [{ variantId: VARIANT_A, units: 1 }], deliveryMode: 'PICKUP', ref: null },
    ...{ recipientName: null, idempotencyKey: 'pedido-0001', createdBy: null },
    ...change,
  };
}

// Los campos con error que lanza `validatePlaceOrder` (vacío si el comando es válido).
function fieldsOf(change: Partial<PlaceOrderCommand>): string[] {
  try {
    validatePlaceOrder(command(change), LIMITS);
    return [];
  } catch (error) {
    if (!(error instanceof FieldValidationError)) throw error;
    return error.issues.map((item) => item.field);
  }
}

const lines = (count: number, units = 1) =>
  Array.from({ length: count }, (_, i) => ({ variantId: `variante-${i}`, units }));

describe('validatePlaceOrder, OL «Field errors»', () => {
  it('un pedido válido no lanza', () => {
    expect(fieldsOf({})).toEqual([]);
    expect(fieldsOf({ cartCode: 'ABCD1234', lines: null })).toEqual([]);
  });

  it('código y líneas a la vez, o ninguno, dan error en cartCode', () => {
    expect(fieldsOf({ cartCode: 'ABCD1234' })).toEqual(['cartCode']);
    expect(fieldsOf({ lines: null })).toEqual(['cartCode']);
  });

  it('lines vacía, con 11 líneas o con 11 unidades en total da error en lines', () => {
    expect(fieldsOf({ lines: [] })).toEqual(['lines']);
    expect(fieldsOf({ lines: lines(11) })).toEqual(['lines']);
    expect(fieldsOf({ lines: [{ variantId: VARIANT_A, units: 11 }] })).toEqual(['lines']);
  });

  it('una línea de 0 unidades da error en lines[0].units', () => {
    expect(fieldsOf({ lines: [{ variantId: VARIANT_A, units: 0 }] })).toEqual(['lines[0].units']);
  });

  it('una modalidad que no es DELIVERY ni PICKUP da error en deliveryMode', () => {
    expect(fieldsOf({ deliveryMode: 'MOTO' })).toEqual(['deliveryMode']);
  });
});

describe('validatePlaceOrder, las modalidades que se piden al crear', () => {
  it('OD «Terminal at creation»: TERMINAL da error en deliveryMode y DELIVERY y PICKUP no', () => {
    expect(fieldsOf({ deliveryMode: 'TERMINAL' })).toEqual(['deliveryMode']);
    expect(fieldsOf({ deliveryMode: 'DELIVERY' })).toEqual([]);
    expect(fieldsOf({ deliveryMode: 'PICKUP' })).toEqual([]);
  });
});

describe('validatePlaceOrder, clave, variantes y ref', () => {
  it('OL «Missing key»: sin clave da error en idempotencyKey', () => {
    expect(fieldsOf({ idempotencyKey: null })).toEqual(['idempotencyKey']);
  });

  it('OL «Invalid key format»: la clave "corta" da error en idempotencyKey', () => {
    expect(fieldsOf({ idempotencyKey: 'corta' })).toEqual(['idempotencyKey']);
    expect(fieldsOf({ idempotencyKey: 'con espacios y ñ' })).toEqual(['idempotencyKey']);
  });

  it('OL «Repeated variant in the lines»: la segunda aparición da error en lines[1].variantId', () => {
    const repeated = [
      { variantId: VARIANT_A, units: 1 },
      { variantId: VARIANT_A, units: 1 },
    ];

    expect(fieldsOf({ lines: repeated })).toEqual(['lines[1].variantId']);
  });

  it('OL «Invalid ref on create»: "Live Dic!" da error en ref y "live-dic" no', () => {
    expect(fieldsOf({ ref: 'Live Dic!' })).toEqual(['ref']);
    expect(fieldsOf({ ref: 'live-dic' })).toEqual([]);
  });

  it('junta los errores de varios campos en un solo error', () => {
    const fields = fieldsOf({ idempotencyKey: null, deliveryMode: 'MOTO', ref: 'No Valido' });

    expect(fields).toEqual(['idempotencyKey', 'deliveryMode', 'ref']);
  });
});

describe('requestHashOf', () => {
  it('OL «Same lines in another order»: la huella no cambia con las líneas en otro orden', () => {
    const forward = [
      { variantId: VARIANT_A, units: 1 },
      { variantId: VARIANT_B, units: 2 },
    ];
    const backward = [...forward].reverse();

    expect(requestHashOf(command({ lines: backward }))).toBe(
      requestHashOf(command({ lines: forward }))
    );
  });

  it('el teléfono con espacios y guiones da la misma huella', () => {
    const spaced = command({ customer: { phone: '+591 7000-0001', name: null } });

    expect(requestHashOf(spaced)).toBe(requestHashOf(command()));
  });
});

describe('requestHashOf, cuenta', () => {
  it('dos comandos iguales salvo accountId dan la misma huella', () => {
    const account = '5c1f8a3e-0000-4000-8000-000000000001';

    expect(requestHashOf(command({ accountId: account }))).toBe(requestHashOf(command()));
    expect(requestHashOf(command({ accountId: null }))).toBe(requestHashOf(command()));
  });
});

describe('requestHashOf, contenido distinto', () => {
  it('cambia con la variante, el teléfono, la modalidad, el ref y quien recibe', () => {
    const base = requestHashOf(command());
    const changed = [
      command({ lines: [{ variantId: VARIANT_B, units: 1 }] }),
      command({ customer: { phone: '+59170000002', name: 'Ana' } }),
      command({ deliveryMode: 'DELIVERY' }),
      command({ ref: 'otro' }),
      command({ recipientName: 'Beatriz' }),
    ].map(requestHashOf);

    expect(new Set([base, ...changed]).size).toBe(6);
  });
});
