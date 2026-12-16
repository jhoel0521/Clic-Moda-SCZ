import {
  FieldValidationError,
  type FieldIssue,
} from '../../../shared/domain/errors/domain.error.js';

export const MAX_CART_LINES = 50;
export const MAX_LINE_UNITS = 50;
const MAX_TEXT = 120;

// Una línea del carrito guardado: la misma forma que la cookie del carrito de la tienda.
export interface CartLine {
  readonly slug: string;
  readonly sku: string;
  readonly units: number;
}

function textIssue(raw: string, field: string, name: string): FieldIssue | null {
  const value = raw.trim();
  if (value.length >= 1 && value.length <= MAX_TEXT) return null;
  return { field, message: `${name} debe tener entre 1 y ${MAX_TEXT} caracteres` };
}

function lineIssues(line: CartLine, index: number, seen: Set<string>): FieldIssue[] {
  const at = `lines[${index}]`;
  const issues = [
    textIssue(line.slug, `${at}.slug`, 'El producto'),
    textIssue(line.sku, `${at}.sku`, 'El SKU'),
  ].filter((issue): issue is FieldIssue => issue !== null);
  if (!Number.isInteger(line.units) || line.units < 1 || line.units > MAX_LINE_UNITS) {
    issues.push({ field: `${at}.units`, message: `Las unidades van de 1 a ${MAX_LINE_UNITS}` });
  }
  const key = line.sku.trim().toLowerCase();
  if (seen.has(key)) issues.push({ field: `${at}.sku`, message: 'Ese SKU está repetido' });
  seen.add(key);
  return issues;
}

// El carrito de una cuenta: hasta 50 líneas, sin SKU repetido (sin distinguir mayúsculas). Los
// errores de todas las líneas se juntan en un solo FieldValidationError. Vacío vale.
export class SavedCart {
  private constructor(readonly lines: readonly CartLine[]) {}

  static empty(): SavedCart {
    return new SavedCart([]);
  }

  static of(lines: readonly CartLine[]): SavedCart {
    const seen = new Set<string>();
    const issues = lines.flatMap((line, index) => lineIssues(line, index, seen));
    if (lines.length > MAX_CART_LINES) {
      const message = `El carrito admite hasta ${MAX_CART_LINES} líneas`;
      issues.unshift({ field: 'lines', message });
    }
    if (issues.length) throw new FieldValidationError(issues);
    const trimmed = lines.map((l) => ({ slug: l.slug.trim(), sku: l.sku.trim(), units: l.units }));
    return new SavedCart(trimmed);
  }
}
