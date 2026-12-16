import { CatalogUnavailableError, catalog } from './catalog';
import {
  CART_COOKIE,
  CART_COOKIE_OPTIONS,
  addLine,
  readCart,
  removeLine,
  setUnits,
  writeCart,
  type CartLine,
  type CartRules,
} from './cart';
import type { CheckoutRules } from './checkout-rules';
import { variantLabel } from './cart-view';

export const NOTICE_COOKIE = 'carrito_aviso';

// Aviso de lo que pasó: viaja 60 s en una cookie y se borra al leerla. `retry` pide reintentar un agregado.
export interface Notice {
  kind: 'info' | 'error';
  text: string;
  retry?: { slug: string; sku: string };
}

export const noticeOptions = (secure: boolean) =>
  ({ httpOnly: true, sameSite: 'lax', path: '/', maxAge: 60, secure }) as const;

export const cartOptions = (secure: boolean) => ({ ...CART_COOKIE_OPTIONS, secure });

export const encodeNotice = (notice: Notice): string => JSON.stringify(notice);

export function decodeNotice(raw: string | undefined): Notice | null {
  try {
    const data = JSON.parse(raw ?? '') as Notice | null;
    const kind = data?.kind;
    return (kind === 'info' || kind === 'error') && typeof data?.text === 'string' ? data : null;
  } catch {
    return null;
  }
}

interface Outcome {
  lines: CartLine[];
  notice: Notice;
}

const info = (text: string): Notice => ({ kind: 'info', text });
const error = (text: string, retry?: Notice['retry']): Notice => ({ kind: 'error', text, retry });
const NO_RULES = 'No pudimos leer las reglas de compra. Intenta de nuevo en unos segundos';

async function product(slug: string) {
  try {
    return await catalog.product(slug);
  } catch (caught) {
    if (caught instanceof CatalogUnavailableError) return null;
    throw caught;
  }
}

function overLimit(outcome: string, rules: CartRules): Notice | null {
  if (outcome === 'over-pairs')
    return error(`Puedes apartar hasta ${rules.maxPairs} pares por pedido`);
  if (outcome === 'over-lines') {
    return error(`Puedes pedir hasta ${rules.maxLines} productos distintos por pedido`);
  }
  return null;
}

async function add(form: FormData, lines: CartLine[], rules: CartRules | null): Promise<Outcome> {
  const item = { slug: String(form.get('slug') ?? ''), sku: String(form.get('sku') ?? '') };
  if (!rules) return { lines, notice: error(NO_RULES, item) };
  const found = await product(item.slug);
  const variant = found?.variants.find((candidate) => candidate.sku === item.sku);
  if (!found || !variant) return { lines, notice: error('Ese producto ya no está disponible') };
  if (variant.availability === 'out') {
    return { lines, notice: error(`La talla ${variant.size} de ${found.name} está agotada`) };
  }
  const change = addLine(lines, item, rules);
  const notice =
    overLimit(change.outcome, rules) ?? info(`Agregaste ${variantLabel(found.name, variant)}`);
  return { lines: change.lines, notice };
}

async function describeLine(line: CartLine | undefined): Promise<string> {
  const found = line ? await product(line.slug) : null;
  const variant = found?.variants.find((candidate) => candidate.sku === line?.sku);
  return found && variant ? variantLabel(found.name, variant) : 'el producto';
}

async function change(
  form: FormData,
  lines: CartLine[],
  rules: CartRules | null
): Promise<Outcome> {
  const sku = String(form.get('sku') ?? '');
  const units = Number(String(form.get('unidades') ?? '').trim() || Number.NaN);
  if (!rules) return { lines, notice: error(NO_RULES) };
  if (!Number.isInteger(units) || units < 0) {
    return { lines, notice: error('Escribe cuántos pares quieres, con números') };
  }
  const label = await describeLine(lines.find((line) => line.sku === sku));
  const result = setUnits(lines, sku, units, rules);
  const notice =
    overLimit(result.outcome, rules) ??
    info(units === 0 ? `Quitaste ${label}` : `Ahora tienes ${units} de ${label}`);
  return { lines: result.lines, notice };
}

async function remove(form: FormData, lines: CartLine[]): Promise<Outcome> {
  const sku = String(form.get('sku') ?? '');
  const label = await describeLine(lines.find((line) => line.sku === sku));
  return { lines: removeLine(lines, sku).lines, notice: info(`Quitaste ${label}`) };
}

export const CART_ACTIONS = ['agregar', 'cambiar', 'quitar'] as const;

export function runCartAction(
  form: FormData,
  lines: CartLine[],
  rules: CheckoutRules | null
): Promise<Outcome> {
  const accion = String(form.get('accion'));
  if (accion === 'agregar') return add(form, lines, rules);
  if (accion === 'cambiar') return change(form, lines, rules);
  return remove(form, lines);
}

interface Jar {
  get(name: string): { value: string } | undefined;
  set(name: string, value: string, options: object): void;
  delete(name: string, options: object): void;
}

// POST de agregar, cambiar o quitar: guarda el carrito y el aviso. Devuelve verdadero si lo atendió.
export async function cartPost(
  form: FormData,
  jar: Jar,
  secure: boolean,
  rules: CheckoutRules | null
): Promise<boolean> {
  if (!(CART_ACTIONS as readonly string[]).includes(String(form.get('accion')))) return false;
  const lines = readCart(jar.get(CART_COOKIE)?.value);
  const result = await runCartAction(form, lines, rules);
  jar.set(CART_COOKIE, writeCart(result.lines), cartOptions(secure));
  jar.set(NOTICE_COOKIE, encodeNotice(result.notice), noticeOptions(secure));
  return true;
}
