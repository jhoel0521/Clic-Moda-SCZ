import { stripAccents } from '../text-normal.js';
import type { ToolResult } from '../tool-results.js';
import {
  amountToCents,
  extractClaims,
  offerWordsOfBusinessText,
  type ProductRef,
} from './extract-claims.js';

// El libro de hechos (D6 paso 1): lo que devolvieron las herramientas, cada dato con su producto o su pedido.
// Precios y disponibilidad valen solo si salieron en esta corrida; tallas y pedidos, en toda la conversación.

export interface ProductFlags {
  available: boolean;
  low: boolean;
  out: boolean;
}

export interface ProductFacts {
  readonly key: string;
  readonly name: string;
  slug: string | null;
  // Esta corrida: precios en centavos.
  readonly runAmounts: Set<number>;
  // La conversación: tallas numéricas.
  readonly sizes: Set<number>;
  // Esta corrida: estados por talla y del producto entero.
  readonly runSizeStates: Map<number, Set<string>>;
  runProduct: ProductFlags | null;
}

export interface OrderLineFacts {
  readonly productKey: string;
  readonly size: number | null;
  readonly units: number;
  readonly priceCents: number;
}

export interface OrderFacts {
  readonly code: string;
  readonly status: string;
  readonly totalCents: number;
  readonly lines: readonly OrderLineFacts[];
}

export interface FactLedger {
  readonly products: ReadonlyMap<string, ProductFacts>;
  readonly orders: readonly OrderFacts[];
  // Todo precio de esta corrida, sin importar el producto (también el total de un carrito).
  readonly runAmounts: ReadonlySet<number>;
  // Cada estado de disponibilidad de esta corrida.
  readonly runStates: ReadonlySet<string>;
  readonly businessAmounts: ReadonlySet<number>;
  readonly businessQuantities: ReadonlySet<number>;
  readonly businessOffers: ReadonlySet<string>;
}

export interface LedgerInput {
  readonly runResults: readonly ToolResult[];
  // Las llamadas válidas de toda la conversación; pueden incluir las de esta corrida.
  readonly conversationResults: readonly ToolResult[];
  readonly businessTexts: readonly string[];
}

type Json = Record<string, unknown>;

const asRecord = (value: unknown): Json | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : null;
const asList = (value: unknown): Json[] =>
  Array.isArray(value)
    ? value.flatMap((item): Json[] => {
        const r = asRecord(item);
        return r ? [r] : [];
      })
    : [];
const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const count = (value: unknown): number => (typeof value === 'number' ? value : 0);

export const normalizeName = (name: string): string =>
  stripAccents(name).toLowerCase().replace(/\s+/g, ' ').trim();

// La talla como número, o nulo si no lo es.
const sizeOf = (value: unknown): number | null =>
  typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : null;

class Builder {
  readonly products = new Map<string, ProductFacts>();
  readonly orders: OrderFacts[] = [];
  readonly runAmounts = new Set<number>();
  readonly runStates = new Set<string>();

  product(name: string, slug: string | null = null): ProductFacts {
    const key = normalizeName(name);
    let facts = this.products.get(key);
    if (!facts) {
      facts = {
        ...{ key, name, slug, runAmounts: new Set(), sizes: new Set() },
        ...{ runSizeStates: new Map(), runProduct: null },
      };
      this.products.set(key, facts);
    }
    facts.slug ??= slug;
    return facts;
  }
}

const STATES = ['in_stock', 'low', 'out'];

function addFlags(facts: ProductFacts, state: string): void {
  if (!STATES.includes(state)) return;
  const flags = (facts.runProduct ??= { available: false, low: false, out: false });
  if (state === 'out') flags.out = true;
  else flags.available = true;
  if (state === 'low') flags.low = true;
}

function addRunState(builder: Builder, facts: ProductFacts, size: number | null, state: string) {
  if (!STATES.includes(state)) return;
  builder.runStates.add(state);
  if (size === null) return;
  const states = facts.runSizeStates.get(size) ?? new Set<string>();
  facts.runSizeStates.set(size, states.add(state));
}

function addPrice(builder: Builder, facts: ProductFacts, price: unknown): void {
  const cents = typeof price === 'string' ? amountToCents(price) : null;
  if (cents === null) return;
  facts.runAmounts.add(cents);
  builder.runAmounts.add(cents);
}

function readSearch(builder: Builder, result: Json, inRun: boolean): void {
  for (const item of asList(result.items)) {
    const name = text(item.name);
    if (!name || !inRun) continue;
    const facts = builder.product(name, text(item.slug));
    addPrice(builder, facts, item.priceFrom);
    addFlags(facts, text(item.availability) ?? '');
    addRunState(builder, facts, null, text(item.availability) ?? '');
  }
}

function readAvailability(builder: Builder, result: Json, inRun: boolean): void {
  const name = text(result.name);
  if (!name) return;
  const facts = builder.product(name, text(result.slug));
  const variants = asList(result.variants);
  for (const variant of variants) {
    const size = sizeOf(variant.size);
    if (size !== null) facts.sizes.add(size);
    if (!inRun) continue;
    addPrice(builder, facts, variant.price);
    addRunState(builder, facts, size, text(variant.availability) ?? '');
  }
  if (inRun && variants.length > 0) facts.runProduct = flagsOf(variants);
}

// El estado del producto entero: hay si alguna variante hay; pocas si alguna tiene pocas; agotado solo si
// todas lo están.
function flagsOf(variants: readonly Json[]): ProductFlags {
  const states = variants.map((variant) => text(variant.availability) ?? '');
  const open = states.filter((state) => state === 'in_stock' || state === 'low');
  return {
    available: open.length > 0,
    low: states.includes('low'),
    out: states.every((state) => state === 'out'),
  };
}

function orderFrom(builder: Builder, result: Json): OrderFacts | null {
  const code = text(result.code);
  if (!code || !Array.isArray(result.lines)) return null;
  const lines = asList(result.lines).map((line) => {
    const facts = builder.product(text(line.productName) ?? '');
    const size = sizeOf(line.size);
    if (size !== null) facts.sizes.add(size);
    return {
      productKey: facts.key,
      size,
      units: count(line.units),
      priceCents: count(line.priceCents),
    };
  });
  return {
    code: code.toUpperCase(),
    status: text(result.status) ?? '',
    totalCents: count(result.totalCents),
    lines,
  };
}

function readOrders(builder: Builder, name: string, result: Json): void {
  const found = name === 'order_summary' ? asList(result.orders) : [result];
  for (const item of found) {
    const order = orderFrom(builder, item);
    if (order) builder.orders.push(order);
  }
}

function readCart(builder: Builder, result: Json, inRun: boolean): void {
  if (!Array.isArray(result.lines)) return;
  if (inRun) builder.runAmounts.add(count(result.totalCents));
  for (const line of asList(result.lines)) {
    const facts = builder.product(text(line.productName) ?? '');
    const size = sizeOf(line.size);
    if (size !== null) facts.sizes.add(size);
    if (!inRun) continue;
    facts.runAmounts.add(count(line.priceCents));
    builder.runAmounts.add(count(line.priceCents));
    addFlags(facts, text(line.availability) ?? '');
    addRunState(builder, facts, size, text(line.availability) ?? '');
  }
}

function readResult(builder: Builder, call: ToolResult, inRun: boolean): void {
  const result = asRecord(call.result);
  if (!result) return;
  if (call.name === 'search_models') readSearch(builder, result, inRun);
  else if (call.name === 'check_availability') readAvailability(builder, result, inRun);
  else if (call.name === 'read_cart') readCart(builder, result, inRun);
  else if (['find_order', 'hold_pair', 'order_summary'].includes(call.name)) {
    readOrders(builder, call.name, result);
  }
}

function businessFacts(texts: readonly string[]) {
  const amounts = new Set<number>();
  const quantities = new Set<number>();
  const offers = new Set<string>();
  for (const raw of texts) {
    for (const claims of extractClaims(raw, [])) {
      claims.amounts.forEach((amount) => amounts.add(amount.value));
      claims.quantities.forEach((quantity) => quantities.add(quantity.value));
    }
    offerWordsOfBusinessText(raw).forEach((word) => offers.add(word));
  }
  return { amounts, quantities, offers };
}

// Arma el libro de hechos. Los precios y la disponibilidad salen solo de `runResults`; las tallas y los
// pedidos, de `conversationResults` y de `runResults`.
export function ledgerFrom(input: LedgerInput): FactLedger {
  const builder = new Builder();
  for (const call of input.conversationResults) readResult(builder, call, false);
  for (const call of input.runResults) readResult(builder, call, true);
  const business = businessFacts(input.businessTexts);
  return {
    ...{ products: builder.products, orders: builder.orders },
    ...{ runAmounts: builder.runAmounts, runStates: builder.runStates },
    ...{ businessAmounts: business.amounts, businessQuantities: business.quantities },
    businessOffers: business.offers,
  };
}

// Los productos del libro como referencias para reconocerlos en el texto.
export function productRefs(ledger: FactLedger): ProductRef[] {
  return [...ledger.products.values()].map((p) => ({ key: p.key, name: p.name, slug: p.slug }));
}
