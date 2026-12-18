import {
  FieldValidationError,
  type FieldIssue,
} from '../../../shared/domain/errors/domain.error.js';
import { cleanText } from '../../domain/value-objects/clean-text.js';
import { DispatchText } from '../../domain/value-objects/dispatch-text.vo.js';

// Una hora ISO 8601 con `Z` o desfase (D5): sin él un servidor en UTC leería mal las 15:00 de La Paz.
const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;

// La hora, al milisegundo, o null si no es una hora ISO con desfase. Un texto sin desfase no se interpreta.
export function parseInstant(raw: string | null | undefined): Date | null {
  if (typeof raw !== 'string' || !ISO_WITH_OFFSET.test(raw)) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Une los errores de forma con los del dominio: uno por campo, y si un campo tiene los dos, gana el de forma.
export function mergeIssues(
  shape: readonly FieldIssue[],
  domain: readonly FieldIssue[]
): FieldIssue[] {
  const seen = new Set(shape.map((issue) => issue.field));
  return [...shape, ...domain.filter((issue) => !seen.has(issue.field))];
}

// Lanza un solo 422 con todos los campos inválidos, si hay alguno.
export function raiseIfInvalid(issues: readonly FieldIssue[]): void {
  if (issues.length > 0) throw new FieldValidationError(issues);
}

// El texto ya limpio (null si no hay) y su error, si no vale.
export interface ParsedText {
  text: DispatchText | null;
  issues: FieldIssue[];
}

// Un texto libre del equipo: vacío o null no es nada, y uno más largo que `max` es un error de su campo.
export function parseText(raw: string | null | undefined, field: string, max: number): ParsedText {
  if (typeof raw !== 'string' || cleanText(raw) === '') return { text: null, issues: [] };
  const text = DispatchText.parse(raw, max);
  if (text !== null) return { text, issues: [] };
  return { text: null, issues: [{ field, message: `Escribe hasta ${max} caracteres` }] };
}
