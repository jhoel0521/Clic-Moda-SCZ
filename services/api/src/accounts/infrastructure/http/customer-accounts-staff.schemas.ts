import { z } from 'zod';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';

// El `:id` de las rutas del equipo: un uuid; si no, 400.
export const accountIdSchema = z.uuid();

export const searchQuerySchema = z.object({ q: z.string().optional() });
export type SearchQueryDto = z.infer<typeof searchQuerySchema>;

const MIN_Q = 3;
const MAX_Q = 254;

// `q` de 3 a 254 caracteres (D9): si no, 422 en `q`.
export function searchTextOf(query: SearchQueryDto): string {
  const q = (query.q ?? '').trim();
  if (q.length >= MIN_Q && q.length <= MAX_Q) return q;
  const message = `Escribe de ${MIN_Q} a ${MAX_Q} caracteres para buscar`;
  throw new FieldValidationError([{ field: 'q', message }]);
}
