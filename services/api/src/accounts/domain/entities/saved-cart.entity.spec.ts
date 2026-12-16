import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { SavedCart } from './saved-cart.entity.js';

const line = (sku: string, units = 1, slug = 'sandalia') => ({ slug, sku, units });

function fieldsOf(build: () => unknown): string[] {
  try {
    build();
  } catch (error) {
    if (error instanceof FieldValidationError) return error.issues.map((i) => i.field);
  }
  return [];
}

function rejectionCases(): void {
  // SV «Zero units»
  it('cero unidades falla en lines[0].units', () => {
    expect(fieldsOf(() => SavedCart.of([line('A-1', 0)]))).toEqual(['lines[0].units']);
  });

  // SV «Repeated SKU»
  it('un SKU repetido sin distinguir mayúsculas falla en lines[1].sku', () => {
    const lines = [line('SAN-37-BEI'), line('san-37-bei')];

    expect(fieldsOf(() => SavedCart.of(lines))).toEqual(['lines[1].sku']);
  });

  // SV «Too many lines»
  it('51 líneas fallan en lines y 50 valen', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => line(`SKU-${i}`));

    expect(fieldsOf(() => SavedCart.of(many(51)))).toContain('lines');
    expect(SavedCart.of(many(50)).lines).toHaveLength(50);
  });
}

function unitsAndEmptyCases(): void {
  it('51 unidades fallan y 50 valen', () => {
    expect(fieldsOf(() => SavedCart.of([line('A-1', 51)]))).toEqual(['lines[0].units']);
    expect(SavedCart.of([line('A-1', 50)]).lines[0].units).toBe(50);
  });

  it('vacío vale y junta los errores de varias líneas', () => {
    expect(SavedCart.of([]).lines).toEqual([]);
    expect(fieldsOf(() => SavedCart.of([line('', 0, '  '), line('B-1', 1.5)]))).toEqual([
      'lines[0].slug',
      'lines[0].sku',
      'lines[0].units',
      'lines[1].units',
    ]);
  });
}

describe('SavedCart', () => {
  rejectionCases();
  unitsAndEmptyCases();
});
