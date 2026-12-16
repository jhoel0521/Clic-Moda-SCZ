import type { CatalogLookup, ModelAvailability } from '../application/ports/catalog-lookup.port.js';
import type {
  HoldOutcome,
  HoldRequest,
  OrderLookup,
} from '../application/ports/order-lookup.port.js';
import { stripAccents } from '../domain/text-normal.js';
import type {
  AvailabilityState,
  CartView,
  ModelSummary,
  OrderView,
  VariantView,
} from '../domain/tool-results.js';
import {
  CART_CODE,
  CART_LINES,
  CATALOG_ORDERS,
  CATALOG_PRODUCTS,
  priceText,
  type CatalogProductData,
  type CatalogVariantData,
} from './agent-catalog-data.js';

// Los topes de la tienda que el fake imita (el valor por defecto de `ORDER_MAX_PAIRS_PER_CUSTOMER`).
const PAIR_LIMIT = 2;
const OPEN_STATUSES = new Set(['RESERVING', 'RESERVED', 'CONFIRMING']);
const HOLD_EXPIRES_AT = '2026-12-16T10:00:00.000Z';

const stateOf = (units: number): AvailabilityState =>
  units <= 0 ? 'out' : units <= 3 ? 'low' : 'in_stock';

function aggregate(states: readonly AvailabilityState[]): AvailabilityState {
  if (states.includes('in_stock')) return 'in_stock';
  return states.includes('low') ? 'low' : 'out';
}

const plain = (text: string): string => stripAccents(text).toLowerCase();

// El catálogo de los casos como `CatalogLookup`: mismos modelos, tallas y precios que se siembran en Postgres.
export class FixtureCatalogLookup implements CatalogLookup {
  protected readonly stock = new Map<string, number>();

  constructor() {
    for (const product of CATALOG_PRODUCTS) {
      for (const variant of product.variants) this.stock.set(variant.sku, variant.onHand);
    }
  }

  // Cambia las existencias de una variante (la prueba de «la disponibilidad cambia entre dos preguntas»).
  setUnits(sku: string, units: number): void {
    this.stock.set(sku, units);
  }

  unitsOfSku(sku: string): number {
    return this.stock.get(sku) ?? 0;
  }

  protected unitsOf(variant: CatalogVariantData): number {
    return this.unitsOfSku(variant.sku);
  }

  protected stateOfProduct(product: CatalogProductData): AvailabilityState {
    return aggregate(product.variants.map((variant) => stateOf(this.unitsOf(variant))));
  }

  async search(query: string, size: string | null): Promise<ModelSummary[]> {
    const needle = plain(query.trim());
    const found = CATALOG_PRODUCTS.filter((product) => plain(product.name).includes(needle))
      .filter((product) => size === null || this.hasSize(product, size))
      .filter((product) => size === null || this.stateOfProduct(product) !== 'out');
    return found.slice(0, 5).map((product) => this.summary(product));
  }

  private hasSize(product: CatalogProductData, size: string): boolean {
    return product.variants.some((variant) => variant.size === size);
  }

  private summary(product: CatalogProductData): ModelSummary {
    const cheapest = Math.min(...product.variants.map((variant) => variant.priceCents));
    const { slug, name } = product;
    return {
      slug,
      name,
      priceFrom: priceText(cheapest),
      availability: this.stateOfProduct(product),
    };
  }

  async availability(slug: string): Promise<ModelAvailability | null> {
    const product = CATALOG_PRODUCTS.find((candidate) => candidate.slug === slug);
    if (!product) return null;
    const variants: VariantView[] = product.variants.map((variant) => ({
      ...{ sku: variant.sku, size: variant.size, color: variant.color },
      ...{ price: priceText(variant.priceCents), availability: stateOf(this.unitsOf(variant)) },
    }));
    return { name: product.name, slug: product.slug, variants };
  }
}

interface FixtureOrder {
  readonly code: string;
  readonly phone: string;
  status: string;
  readonly lines: readonly { readonly sku: string; readonly units: number }[];
}

const variantOf = (sku: string): { product: CatalogProductData; variant: CatalogVariantData } => {
  for (const product of CATALOG_PRODUCTS) {
    const variant = product.variants.find((candidate) => candidate.sku === sku);
    if (variant) return { product, variant };
  }
  throw new Error(`SKU desconocido en el catálogo de los casos: ${sku}`);
};

function lineView(sku: string, units: number) {
  const { product, variant } = variantOf(sku);
  const { size, color, priceCents } = variant;
  return { productName: product.name, size, color, sku, units, priceCents };
}

function viewOf(order: FixtureOrder): OrderView {
  const lines = order.lines.map((line) => lineView(line.sku, line.units));
  const open = OPEN_STATUSES.has(order.status);
  return {
    ...{ code: order.code, status: order.status, lines },
    expiresAt: open ? HOLD_EXPIRES_AT : null,
    totalCents: lines.reduce((sum, line) => sum + line.units * line.priceCents, 0),
  };
}

// Los pedidos y el carrito de los casos como `OrderLookup`. Los pedidos que se apartan con `hold` se suman a
// la lista, con el tope de pares por teléfono y las existencias que el catálogo fake lleva.
export class FixtureOrderLookup implements OrderLookup {
  private readonly orders: FixtureOrder[] = CATALOG_ORDERS.map((order) => ({
    ...{ code: order.code, phone: order.phone, status: order.status, lines: order.lines },
  }));
  private readonly byKey = new Map<string, FixtureOrder>();
  private cartUsed = false;

  constructor(private readonly catalog: FixtureCatalogLookup = new FixtureCatalogLookup()) {}

  async find(code: string, phone: string): Promise<OrderView | null> {
    const wanted = normalCode(code);
    const order = this.orders.find((candidate) => candidate.code === wanted);
    return order && order.phone === phone ? viewOf(order) : null;
  }

  async list(phone: string): Promise<OrderView[]> {
    const mine = this.orders.filter(
      (order) => order.phone === phone && order.status !== 'CANCELLED'
    );
    return mine.slice(-5).reverse().map(viewOf);
  }

  async cart(code: string): Promise<CartView | null> {
    if (this.cartUsed || !isCartCode(code)) return null;
    const lines = CART_LINES.map((line) => {
      const { variant } = variantOf(line.sku);
      return {
        ...lineView(line.sku, line.units),
        availability: stateOf(this.catalog.unitsOfSku(variant.sku)),
      };
    });
    const totalCents = lines.reduce((sum, line) => sum + line.units * line.priceCents, 0);
    return { code: CART_CODE, totalCents, lines };
  }

  async hold(request: HoldRequest): Promise<HoldOutcome> {
    const replay = this.byKey.get(request.key);
    if (replay) return { held: true, order: viewOf(replay) };
    const lines = this.linesOf(request);
    if (!lines) return { held: false, reason: 'CART_INVALID' };
    if (this.heldPairs(request.phone) + this.pairsOf(lines) > PAIR_LIMIT) {
      return { held: false, reason: 'PAIR_LIMIT' };
    }
    if (lines.some((line) => this.catalog.unitsOfSku(line.sku) < line.units)) {
      return { held: false, reason: 'NO_STOCK' };
    }
    return { held: true, order: viewOf(this.create(request, lines)) };
  }

  private linesOf(request: HoldRequest): { sku: string; units: number }[] | null {
    if (request.cartCode !== null) {
      const usable = !this.cartUsed && isCartCode(request.cartCode);
      return usable ? CART_LINES.map((line) => ({ ...line })) : null;
    }
    const lines = request.lines?.map((line) => ({ sku: line.sku, units: line.units })) ?? [];
    const known = lines.every((line) =>
      CATALOG_PRODUCTS.some((p) => p.variants.some((v) => v.sku === line.sku))
    );
    return lines.length > 0 && known ? lines : null;
  }

  private pairsOf(lines: readonly { units: number }[]): number {
    return lines.reduce((sum, line) => sum + line.units, 0);
  }

  private heldPairs(phone: string): number {
    return this.orders
      .filter((order) => order.phone === phone && OPEN_STATUSES.has(order.status))
      .reduce((sum, order) => sum + this.pairsOf(order.lines), 0);
  }

  private create(request: HoldRequest, lines: { sku: string; units: number }[]): FixtureOrder {
    const code = `A-${String(this.orders.length + 1).padStart(4, '0')}`;
    const order: FixtureOrder = { code, phone: request.phone, status: 'RESERVED', lines };
    for (const line of lines) {
      this.catalog.setUnits(line.sku, this.catalog.unitsOfSku(line.sku) - line.units);
    }
    if (request.cartCode !== null) this.cartUsed = true;
    this.orders.push(order);
    this.byKey.set(request.key, order);
    return order;
  }
}

// `a1` y `A-0001` son el mismo código.
function normalCode(code: string): string {
  const match = /^([A-Z]{1,2})(\d{1,4})$/.exec(code.trim().toUpperCase().replace(/[\s-]/g, ''));
  return match ? `${match[1]}-${match[2].padStart(4, '0')}` : '';
}

const isCartCode = (code: string): boolean =>
  code.toUpperCase().replace(/[\s-]/g, '') === CART_CODE;
