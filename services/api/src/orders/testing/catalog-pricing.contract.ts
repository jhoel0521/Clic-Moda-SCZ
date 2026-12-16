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

// El SKU de una variante sembrada se lee con `price`, porque `addVariant` devuelve solo el id.
async function skuOf(world: PricingWorld, id: string): Promise<string> {
  return (await world.pricing.price([id])).get(id)?.sku ?? '';
}

function skuCases(make: Factory): void {
  it('resuelve un SKU escrito con otras mayúsculas', async () => {
    const world = await make();
    const id = await world.addVariant({ priceCents: PRICE });
    const sku = await skuOf(world, id);
    const found = await world.pricing.variantIdsBySku([` ${sku.toUpperCase()} `]);

    expect(found.get(sku.toLowerCase())).toBe(id);
  });

  it('resuelve una variante inactiva y una de producto inactivo', async () => {
    const world = await make();
    const inactive = await world.addVariant({ priceCents: PRICE, variantActive: false });
    const hidden = await world.addVariant({ priceCents: PRICE, productPublished: false });
    const skus = [await skuOf(world, inactive), await skuOf(world, hidden)];
    const found = await world.pricing.variantIdsBySku(skus);

    expect([...found.values()].sort()).toEqual([inactive, hidden].sort());
  });

  it('un SKU desconocido no está en el mapa y una lista vacía da un mapa vacío', async () => {
    const world = await make();
    const found = await world.pricing.variantIdsBySku(['no-existe-sku']);

    expect(found.size).toBe(0);
    expect((await world.pricing.variantIdsBySku([])).size).toBe(0);
  });
}

// Contrato del puerto CatalogPricingPort: lo cumplen el fake y `SqlCatalogPricing` con Postgres.
export function catalogPricingContract(label: string, make: Factory): void {
  describe(`CatalogPricingPort (${label})`, () => {
    publishedCases(make);
    priceCases(make);
    skuCases(make);
  });
}
