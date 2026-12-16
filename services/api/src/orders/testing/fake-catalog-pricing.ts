import type {
  CatalogPricingPort,
  VariantPricing,
} from '../application/ports/catalog-pricing.port.js';

// Fake del puerto: la prueba siembra cada variante con `set`; un id no sembrado no está en el mapa.
export class FakeCatalogPricing implements CatalogPricingPort {
  private readonly byVariant = new Map<string, VariantPricing>();

  set(pricing: VariantPricing): void {
    this.byVariant.set(pricing.variantId, { ...pricing });
  }

  async price(variantIds: string[]): Promise<Map<string, VariantPricing>> {
    const found = new Map<string, VariantPricing>();
    for (const id of variantIds) {
      const pricing = this.byVariant.get(id);
      if (pricing) found.set(id, { ...pricing });
    }
    return found;
  }

  async variantIdsBySku(skus: string[]): Promise<Map<string, string>> {
    const wanted = new Set(skus.map((sku) => sku.trim().toLowerCase()));
    const found = new Map<string, string>();
    for (const pricing of this.byVariant.values()) {
      const key = pricing.sku.toLowerCase();
      if (wanted.has(key)) found.set(key, pricing.variantId);
    }
    return found;
  }
}
