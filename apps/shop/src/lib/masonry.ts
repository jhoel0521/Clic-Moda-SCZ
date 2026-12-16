// Bloques de cuatro del catálogo (shop-storefront-v2, D2 y D3): lógica pura, sin DOM.
export const BLOCK_SIZE = 4;

export type MasonryShape = 'tall' | 'short';

// Parte la lista en bloques de hasta 4, en el mismo orden. El último puede traer 1, 2 o 3.
export function toBlocks<T>(items: readonly T[]): T[][] {
  const blocks: T[][] = [];
  for (let start = 0; start < items.length; start += BLOCK_SIZE) {
    blocks.push(items.slice(start, start + BLOCK_SIZE));
  }
  return blocks;
}

// La primera y la cuarta tarjeta de cada bloque son altas (foto 4:5); la segunda y la tercera, bajas (1:1).
export const shapeAt = (index: number): MasonryShape =>
  index % BLOCK_SIZE === 0 || index % BLOCK_SIZE === BLOCK_SIZE - 1 ? 'tall' : 'short';
