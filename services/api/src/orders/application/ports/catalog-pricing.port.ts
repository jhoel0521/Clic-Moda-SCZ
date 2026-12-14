// Lo que el pedido lee del catálogo de una variante: su precio de hoy, cuánto hay disponible y si se
// puede vender (D9 «Precio y disponibilidad»).
export interface VariantPricing {
  variantId: string;
  sku: string;
  productName: string;
  size: string;
  color: string | null;
  priceCents: number;
  // Existencia menos reservas vivas.
  available: number;
  // La variante está activa y su producto y su categoría están publicados.
  published: boolean;
}

// Lectura de solo lectura del catálogo y del stock para un conjunto de variantes, sin N+1. Lo
// implementa `SqlCatalogPricing`: `orders` no importa código de `catalog` ni de `inventory`.
export interface CatalogPricingPort {
  // Solo trae las variantes que existen: un id desconocido no está en el mapa.
  price(variantIds: string[]): Promise<Map<string, VariantPricing>>;
  // El id de toda variante que exista, activa o no, publicada o no. La clave es el SKU en minúsculas.
  variantIdsBySku(skus: string[]): Promise<Map<string, string>>;
}

export const CATALOG_PRICING = Symbol('CatalogPricingPort');
