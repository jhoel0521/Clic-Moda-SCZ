import { randomUUID } from 'node:crypto';
import type { CatalogPricingPort } from '../application/ports/catalog-pricing.port.js';

// Cómo es la variante que la prueba da de alta: por defecto, publicada, con 5 pares y sin reservas.
export interface VariantSpec {
  priceCents: number;
  onHand?: number;
  reserved?: number;
  // La variante está activa.
  variantActive?: boolean;
  // El producto y su categoría están activos (y, con otra variante activa, el producto se publica).
  productPublished?: boolean;
}

// El mundo del contrato: el puerto y la forma de dar de alta una variante con su stock; devuelve su id.
export interface PricingWorld {
  pricing: CatalogPricingPort;
  addVariant(spec: VariantSpec): Promise<string>;
}
type Factory = () => Promise<PricingWorld> | PricingWorld;

const PRICE = 35000;

function publishedCases(make: Factory): void {
  it('solo las variantes publicadas se pueden vender', async () => {
    const world = await make();
    const published = await world.addVariant({ priceCents: PRICE });
    const hidden = await world.addVariant({ priceCents: PRICE, productPublished: false });
    const found = await world.pricing.price([published, hidden]);

    expect(found.get(published)?.published).toBe(true);
    expect(found.get(hidden)?.published ?? false).toBe(false);
  });

  it('una variante inactiva de un producto con otra variante activa no está publicada', async () => {
    const world = await make();
    const inactive = await world.addVariant({ priceCents: PRICE, variantActive: false });
    const found = await world.pricing.price([inactive]);

    expect(found.get(inactive)).toMatchObject({ variantId: inactive, published: false });
  });
}

function priceCases(make: Factory): void {
  it('da el precio del servidor y los datos de la variante', async () => {
    const world = await make();
    const id = await world.addVariant({ priceCents: PRICE });
    const found = (await world.pricing.price([id])).get(id);

    expect(found).toMatchObject({ variantId: id, priceCents: PRICE });
    expect([found?.sku, found?.productName, found?.size].every(Boolean)).toBe(true);
  });

  it('el disponible descuenta las reservadas', async () => {
    const world = await make();
    const id = await world.addVariant({ priceCents: PRICE, onHand: 10, reserved: 4 });

    expect((await world.pricing.price([id])).get(id)?.available).toBe(6);
  });

  it('un id desconocido no está en el mapa', async () => {
    const world = await make();
    const known = await world.addVariant({ priceCents: PRICE });
    const unknown = randomUUID();
    const found = await world.pricing.price([known, unknown]);

    expect([found.has(known), found.has(unknown)]).toEqual([true, false]);
  });
}

// Contrato del puerto CatalogPricingPort: lo cumplen el fake y `SqlCatalogPricing` con Postgres.
export function catalogPricingContract(label: string, make: Factory): void {
  describe(`CatalogPricingPort (${label})`, () => {
    publishedCases(make);
    priceCases(make);
  });
}
