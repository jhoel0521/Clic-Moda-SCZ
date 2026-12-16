import { z } from 'zod';
import { MAX_SEARCH_LENGTH } from '../../domain/customer-search.reader.port.js';

export const customersQuerySchema = z.object({
  // Lo que la persona escribió: el nombre o los dígitos del WhatsApp. Siempre es un parámetro de SQL.
  q: z.string().max(MAX_SEARCH_LENGTH).optional(),
  page: z.coerce.number().int().min(1).max(100000).optional(),
});
export type CustomersQueryDto = z.infer<typeof customersQuerySchema>;
