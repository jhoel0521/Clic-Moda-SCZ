// Lo que `accounts` sabe de una tarjeta de catálogo: solo reenvía lo demás tal cual.
export interface WishlistCard {
  readonly slug: string;
  readonly [key: string]: unknown;
}

// Puerto de servicio externo: los productos publicados del catálogo (D13).
export interface WishlistProductsPort {
  // El id del producto publicado de ese `slug`, o null si no existe o no está publicado.
  publishedIdBySlug(slug: string): Promise<string | null>;
  // Las tarjetas de los ids publicados, en una sola consulta; los despublicados no vienen.
  cards(ids: readonly string[]): Promise<Map<string, WishlistCard>>;
}

export const WISHLIST_PRODUCTS = Symbol('WishlistProductsPort');
