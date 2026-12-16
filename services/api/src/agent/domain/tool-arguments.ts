import { MODEL_HANDOFF_REASONS, TOOL_NAMES, type ModelHandoffReason } from './agent-values.js';

// Los argumentos ya validados de cada herramienta. Ninguna lleva teléfono, chat ni id de pedido: los pone
// el servidor (D5).
export interface HoldLine {
  readonly sku: string;
  readonly units: 1 | 2;
}

export type ToolArguments =
  | { readonly name: 'search_models'; readonly query: string; readonly size: string | null }
  | { readonly name: 'check_availability'; readonly slug: string }
  | { readonly name: 'find_order'; readonly code: string }
  | { readonly name: 'read_cart'; readonly code: string }
  | {
      readonly name: 'hold_pair';
      readonly cartCode: string | null;
      readonly lines: readonly HoldLine[] | null;
    }
  | { readonly name: 'order_summary' }
  | { readonly name: 'handoff'; readonly reason: ModelHandoffReason };

export type ToolCallParse =
  | { readonly ok: true; readonly args: ToolArguments }
  | { readonly ok: false; readonly reason: 'UNKNOWN_TOOL' | 'NOT_JSON' | 'INVALID' };

type Fields = Record<string, unknown>;
type Parser = (fields: Fields) => ToolArguments | null;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SKU = /^[A-Za-z0-9._-]{1,64}$/;
const CART_CODE = /^[A-Za-z0-9 -]{4,16}$/;
const ORDER_CODE = /^([A-HJ-NP-Z]{1,2})(\d{1,4})$/;
const MAX_HOLD_LINES = 10;

const isText = (value: unknown, min: number, max: number): value is string =>
  typeof value === 'string' && value.trim().length >= min && value.trim().length <= max;

// Solo las claves permitidas: una de más (un teléfono, un chat) invalida la llamada.
function onlyKeys(fields: Fields, allowed: readonly string[]): boolean {
  return Object.keys(fields).every((key) => allowed.includes(key));
}

// Un código de pedido bien formado: una o dos letras (sin I ni O) y de uno a cuatro dígitos, de 1 en adelante.
export function isWellFormedOrderCode(raw: string): boolean {
  const match = ORDER_CODE.exec(raw.trim().toUpperCase().replace(/[\s-]/g, ''));
  return match !== null && Number(match[2]) >= 1;
}

const searchModels: Parser = (fields) => {
  const { query, size: rawSize } = fields;
  if (!onlyKeys(fields, ['query', 'size']) || !isText(query, 2, 60)) return null;
  if (rawSize !== undefined && rawSize !== null && !isText(rawSize, 1, 8)) return null;
  const size = typeof rawSize === 'string' ? rawSize.trim() : null;
  return { name: 'search_models', query: query.trim(), size };
};

const checkAvailability: Parser = (fields) => {
  const slug = fields.slug;
  if (!onlyKeys(fields, ['slug']) || !isText(slug, 1, 120) || !SLUG.test(slug)) return null;
  return { name: 'check_availability', slug };
};

const findOrder: Parser = (fields) => {
  const code = fields.code;
  if (!onlyKeys(fields, ['code']) || !isText(code, 1, 16) || !isWellFormedOrderCode(code)) {
    return null;
  }
  return { name: 'find_order', code: code.trim() };
};

const readCart: Parser = (fields) => {
  const code = fields.code;
  if (!onlyKeys(fields, ['code']) || !isText(code, 4, 16) || !CART_CODE.test(code.trim())) {
    return null;
  }
  return { name: 'read_cart', code: code.trim() };
};

function holdLine(raw: unknown): HoldLine | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const line = raw as Fields;
  const { sku, units } = line;
  if (!onlyKeys(line, ['sku', 'units']) || typeof sku !== 'string' || !SKU.test(sku)) return null;
  return units === 1 || units === 2 ? { sku, units } : null;
}

function holdLines(raw: unknown): HoldLine[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_HOLD_LINES) return null;
  const lines = raw.map(holdLine);
  return lines.every((line) => line !== null) ? (lines as HoldLine[]) : null;
}

const holdPair: Parser = (fields) => {
  if (!onlyKeys(fields, ['cartCode', 'lines'])) return null;
  const { cartCode, lines } = fields;
  if ((cartCode === undefined) === (lines === undefined)) return null;
  if (cartCode !== undefined) {
    if (!isText(cartCode, 4, 16) || !CART_CODE.test(cartCode.trim())) return null;
    return { name: 'hold_pair', cartCode: cartCode.trim(), lines: null };
  }
  const parsed = holdLines(lines);
  return parsed ? { name: 'hold_pair', cartCode: null, lines: parsed } : null;
};

const orderSummary: Parser = (fields) => (onlyKeys(fields, []) ? { name: 'order_summary' } : null);

const handoff: Parser = (fields) => {
  const reason = fields.reason;
  const known = MODEL_HANDOFF_REASONS.find((candidate) => candidate === reason);
  return onlyKeys(fields, ['reason']) && known ? { name: 'handoff', reason: known } : null;
};

const PARSERS: Record<(typeof TOOL_NAMES)[number], Parser> = {
  search_models: searchModels,
  check_availability: checkAvailability,
  find_order: findOrder,
  read_cart: readCart,
  hold_pair: holdPair,
  order_summary: orderSummary,
  handoff,
};

function readJson(raw: string): Fields | null {
  try {
    const value: unknown = JSON.parse(raw.trim() === '' ? '{}' : raw);
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
    return value as Fields;
  } catch {
    return null;
  }
}

// Lee el texto de argumentos que manda el modelo y lo valida (D5). Una herramienta desconocida, un texto
// que no es JSON o un argumento inválido no se ejecutan: el caso pasa a una persona.
export function parseToolCall(name: string, rawArguments: string): ToolCallParse {
  const tool = TOOL_NAMES.find((candidate) => candidate === name);
  if (!tool) return { ok: false, reason: 'UNKNOWN_TOOL' };
  const fields = readJson(rawArguments);
  if (!fields) return { ok: false, reason: 'NOT_JSON' };
  const args = PARSERS[tool](fields);
  return args ? { ok: true, args } : { ok: false, reason: 'INVALID' };
}
