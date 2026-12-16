import type { Finding } from '../agent-values.js';
import type { FactLedger } from './fact-ledger.js';
import { productRefs } from './fact-ledger.js';
import { extractClaims, type NumberClaim, type SentenceClaims } from './extract-claims.js';

// La decisión del validador (D6 paso 5): una respuesta sale solo si cada cosa que afirma está en el libro.
// Ante la duda bloquea: un bloqueo pasa el caso a una persona.

export interface ValidationResult {
  readonly ok: boolean;
  readonly findings: readonly Finding[];
}

type Attach =
  | { readonly kind: 'product'; readonly key: string }
  | { readonly kind: 'none' }
  | { readonly kind: 'ambiguous' };

interface Context {
  readonly sentence: SentenceClaims;
  readonly previous: SentenceClaims | null;
  readonly ledger: FactLedger;
}

const SNIPPET = 120;

function finding(code: Finding['code'], sentence: SentenceClaims): Finding {
  return { code, text: sentence.text.slice(0, SNIPPET) };
}

const distinctKeys = (sentence: SentenceClaims): string[] => [
  ...new Set(sentence.products.map((mention) => mention.key)),
];

// A qué producto va un número (D6 paso 4): el de la frase si nombra uno solo; si nombra varios, el último
// nombrado antes del número; sin nombres, el de la frase anterior si nombraba uno solo.
function attachOf(context: Context, at: number): Attach {
  const own = distinctKeys(context.sentence);
  if (own.length === 1) return { kind: 'product', key: own[0] };
  if (own.length > 1) {
    const before = context.sentence.products.filter((mention) => mention.at < at);
    return before.length === 0
      ? { kind: 'ambiguous' }
      : { kind: 'product', key: before[before.length - 1].key };
  }
  const previous = context.previous ? distinctKeys(context.previous) : [];
  return previous.length === 1 ? { kind: 'product', key: previous[0] } : { kind: 'none' };
}

function orderMoney(ledger: FactLedger): Set<number> {
  const values = new Set<number>();
  for (const order of ledger.orders) {
    values.add(order.totalCents);
    order.lines.forEach((line) => values.add(line.priceCents));
  }
  return values;
}

function priceOk(context: Context, value: number, attach: Attach): boolean {
  const { ledger } = context;
  if (ledger.businessAmounts.has(value) || orderMoney(ledger).has(value)) return true;
  if (attach.kind !== 'product') return ledger.runAmounts.has(value);
  return ledger.products.get(attach.key)?.runAmounts.has(value) ?? false;
}

function numberFindings(context: Context, claims: readonly NumberClaim[], code: 'PRICE' | 'SIZE') {
  return claims.flatMap((claim): Finding[] => {
    const attach = attachOf(context, claim.at);
    if (attach.kind === 'ambiguous') return [finding('AMBIGUOUS', context.sentence)];
    const ok =
      code === 'PRICE'
        ? priceOk(context, claim.value, attach)
        : sizeOk(context, claim.value, attach);
    return ok ? [] : [finding(code, context.sentence)];
  });
}

function sizeOk(context: Context, value: number, attach: Attach): boolean {
  const { products } = context.ledger;
  if (attach.kind === 'product') return products.get(attach.key)?.sizes.has(value) ?? false;
  return [...products.values()].some((product) => product.sizes.has(value));
}

type Claim = 'available' | 'low' | 'out' | 'reserved';

function statesOk(states: ReadonlySet<string> | undefined, claim: Claim): boolean {
  if (!states) return false;
  if (claim === 'available') return states.has('in_stock') || states.has('low');
  return states.has(claim);
}

function productStateOk(context: Context, key: string, claim: Claim): boolean {
  const flags = context.ledger.products.get(key)?.runProduct;
  if (!flags) return false;
  if (claim === 'out') return flags.out;
  return claim === 'low' ? flags.low : flags.available;
}

function sizeStateOk(context: Context, size: NumberClaim, claim: Claim): boolean {
  const attach = attachOf(context, size.at);
  const { products } = context.ledger;
  if (attach.kind === 'product') {
    return statesOk(products.get(attach.key)?.runSizeStates.get(size.value), claim);
  }
  return [...products.values()].some((p) => statesOk(p.runSizeStates.get(size.value), claim));
}

// Los pedidos que la frase nombra por su código; sin código, todos los del libro.
function ordersOf(context: Context) {
  const { codes } = context.sentence;
  const { orders } = context.ledger;
  return codes.length === 0 ? orders : orders.filter((order) => codes.includes(order.code));
}

function reservedOk(context: Context): boolean {
  const named = ordersOf(context);
  const covered = context.sentence.codes.every((c) => named.some((order) => order.code === c));
  const held = named.filter((o) => o.status === 'RESERVED');
  if (!covered || held.length === 0) return false;
  if (context.sentence.talksAboutOrder) return true;
  // Sin hablar del pedido: el producto que nombra tiene que estar en un pedido apartado.
  return distinctKeys(context.sentence).every((key) =>
    held.some((order) => order.lines.some((line) => line.productKey === key))
  );
}

function availabilityOk(context: Context, claim: Claim): boolean {
  const { sentence, ledger } = context;
  if (claim === 'reserved') return reservedOk(context);
  if (sentence.sizes.length > 0) return sentence.sizes.every((s) => sizeStateOk(context, s, claim));
  const keys = distinctKeys(sentence);
  if (keys.length > 0) return keys.every((key) => productStateOk(context, key, claim));
  return unnamedAvailabilityOk(context, claim);
}

// Sin talla ni producto en la frase: si la anterior nombra un solo producto, vale ese; si no, todos los estados
// de las consultas de esta corrida tienen que ser el que se afirma (estados distintos bloquean).
function unnamedAvailabilityOk(context: Context, claim: Claim): boolean {
  const before = context.previous ? distinctKeys(context.previous) : [];
  if (before.length === 1) return productStateOk(context, before[0], claim);
  const states = [...context.ledger.runStates];
  if (states.length === 0) return false;
  const accepted = claim === 'available' ? ['in_stock', 'low'] : [claim === 'low' ? 'low' : 'out'];
  return states.every((state) => accepted.includes(state));
}

function availabilityFindings(context: Context): Finding[] {
  const claim = context.sentence.availability;
  if (!claim || availabilityOk(context, claim)) return [];
  return [finding('AVAILABILITY', context.sentence)];
}

// Una cantidad vale solo como las unidades de un pedido del libro, o si la dicen los textos del negocio.
function quantityOk(context: Context, value: number): boolean {
  if (context.ledger.businessQuantities.has(value)) return true;
  if (!context.sentence.talksAboutOrder) return false;
  return ordersOf(context).some((order) => {
    const total = order.lines.reduce((sum, line) => sum + line.units, 0);
    return total === value || order.lines.some((line) => line.units === value);
  });
}

function quantityFindings(context: Context): Finding[] {
  const bad = context.sentence.quantities.filter((q) => !quantityOk(context, q.value));
  return bad.length > 0 ? [finding('QUANTITY', context.sentence)] : [];
}

function paymentFindings(context: Context): Finding[] {
  const claim = context.sentence.payment;
  if (!claim) return [];
  const accepted = claim === 'confirmed' ? ['PAID'] : ['CONFIRMING', 'PAID'];
  const named = ordersOf(context);
  const covered = context.sentence.codes.every((c) => named.some((order) => order.code === c));
  const ok = covered && named.some((order) => accepted.includes(order.status));
  return ok ? [] : [finding('PAYMENT', context.sentence)];
}

function offerFindings(context: Context): Finding[] {
  const invented = context.sentence.offers.filter(
    (word) => !context.ledger.businessOffers.has(word)
  );
  return invented.length > 0 ? [finding('OFFER', context.sentence)] : [];
}

// La frase de antes; si la cortamos de una sola, la última cortada que nombra un producto.
function previousOf(sentences: SentenceClaims[], index: number): SentenceClaims | null {
  const own = sentences[index];
  for (let i = index - 1; i >= 0 && sentences[i].group === own.group; i -= 1) {
    if (sentences[i].products.length > 0) return sentences[i];
  }
  return sentences[index - 1] ?? null;
}

function sentenceFindings(context: Context): Finding[] {
  return [
    ...numberFindings(context, context.sentence.amounts, 'PRICE'),
    ...numberFindings(context, context.sentence.sizes, 'SIZE'),
    ...availabilityFindings(context),
    ...quantityFindings(context),
    ...paymentFindings(context),
    ...offerFindings(context),
    ...(context.sentence.deniesOrder ? [finding('ORDER', context.sentence)] : []),
    ...(context.sentence.unreadable ? [finding('UNREADABLE', context.sentence)] : []),
  ];
}

function unique(findings: readonly Finding[]): Finding[] {
  const seen = new Set<string>();
  return findings.filter((f) => {
    const key = `${f.code}|${f.text}`;
    return seen.has(key) ? false : Boolean(seen.add(key));
  });
}

// Revisa una respuesta contra el libro de hechos. Una respuesta sin nada que comprobar pasa.
export function validateReply(text: string, ledger: FactLedger): ValidationResult {
  const sentences = extractClaims(text, productRefs(ledger));
  const all = sentences.flatMap((sentence, index) =>
    sentenceFindings({ sentence, previous: previousOf(sentences, index), ledger })
  );
  const findings = unique(all);
  return { ok: findings.length === 0, findings };
}
