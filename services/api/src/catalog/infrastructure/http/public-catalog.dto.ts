import { z } from 'zod';
import {
  DEFAULT_PUBLIC_PAGE_SIZE,
  ListPublicCatalogQuery,
  ListPublicFiltersQuery,
} from '../../application/dtos/public-catalog.dtos.js';
import { colorKeyOf } from '../../domain/color-family.js';
import { type PriceRange, parsePriceRange } from '../../domain/price-brackets.js';

// Parámetros de la URL pública. El tamaño de página se acota a 48 en el caso de uso (pedir 500 no es un error).
const flag = z
  .enum(['true', '1', 'false', '0'])
  .optional()
  .transform((value) => value === 'true' || value === '1');

// Un grupo se repite en la URL (?size=36&size=37): uno solo llega como texto y varios como lista.
// Hasta 20 valores por grupo; un valor desconocido no es un error (no encuentra nada en ese grupo).
const MAX_VALUES = 20;
const many = (item: z.ZodString) =>
  z
    .union([item, z.array(item).max(MAX_VALUES)])
    .optional()
    .transform((value): string[] => {
      const list = value === undefined ? [] : Array.isArray(value) ? value : [value];
      return [...new Set(list.filter((text) => text !== ''))];
    });

const price = z
  .string()
  .trim()
  .transform((raw, context): PriceRange => {
    const range = parsePriceRange(raw);
    if (!range) {
      context.addIssue({ code: 'custom', message: 'use el formato <mínimo>-<máximo> en Bs' });
      return z.NEVER;
    }
    return range;
  });

const priceMany = z
  .union([price, z.array(price).max(MAX_VALUES)])
  .optional()
  .transform((value): PriceRange[] =>
    value === undefined ? [] : Array.isArray(value) ? value : [value]
  );

// Los filtros que comparten el listado y los conteos (`/filters`).
const criteriaShape = {
  available: flag,
  category: many(z.string().trim().max(80)),
  size: many(z.string().trim().max(20)),
  color: many(z.string().trim().max(60)),
  price: priceMany,
  q: z.string().trim().max(100).optional(),
};

export const publicListSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).default(DEFAULT_PUBLIC_PAGE_SIZE),
  sort: z.enum(['new', 'price_asc', 'price_desc']).default('new'),
  ...criteriaShape,
});
export type PublicListDto = z.infer<typeof publicListSchema>;

export const publicFiltersSchema = z.object(criteriaShape);
export type PublicFiltersDto = z.infer<typeof publicFiltersSchema>;

const colorKeys = (colors: readonly string[]): string[] => [
  ...new Set(colors.map(colorKeyOf).filter(Boolean)),
];

// Mapper HTTP -> aplicación.
export const toListQuery = (dto: PublicListDto): ListPublicCatalogQuery =>
  new ListPublicCatalogQuery(
    ...([dto.page, dto.pageSize, dto.sort, dto.available, dto.category, dto.size] as const),
    dto.q || undefined,
    colorKeys(dto.color),
    dto.price
  );

export const toFiltersQuery = (dto: PublicFiltersDto): ListPublicFiltersQuery =>
  new ListPublicFiltersQuery(
    dto.available,
    dto.category,
    dto.size,
    dto.q || undefined,
    colorKeys(dto.color),
    dto.price
  );
