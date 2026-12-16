import { stripAccents } from '../text-normal.js';
import { readNumberWords } from './number-words.js';

// Una frase ya normalizada: minúsculas, sin tildes, con los números en cifras y los códigos, las horas y las
// fechas aparte (D6 paso 2).
export interface NormalizedSentence {
  readonly text: string;
  // Los códigos de pedido de la frase, en mayúsculas («A-0012»).
  readonly codes: readonly string[];
}

// Marca de una palabra de número que no forma un número válido («doscientos y»).
export const UNREADABLE_MARK = '<?>';

const ORDER_CODE = /\b([a-hj-np-z]{1,2})-(\d{4})\b/g;
const TIME = /\b\d{1,2}:\d{2}\b/g;
const DATE = /\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g;
const PERCENT = /\d+(?:[.,]\d+)?\s*%/g;
const TWO_FOR_ONE = /\b2\s?x\s?1\b/g;
const CART_CODE = /\b(?=[0-9a-z]{8}\b)(?=[0-9a-z]*\d)(?=[0-9a-z]*[a-z])[0-9a-z]{8}\b/g;

// Parte un texto en frases sin cortar los decimales («349.90») ni «Bs.».
export function splitSentences(text: string): string[] {
  const joined = text.replace(/\b(bs|nro)\./gi, '$1');
  return joined
    .split(/[.!?;\n]+(?:\s+|$)/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

interface Token {
  readonly word: string;
  readonly start: number;
  readonly end: number;
}

function tokensOf(text: string): Token[] {
  return [...text.matchAll(/[a-z]+/g)].map((m) => ({
    ...{ word: m[0], start: m.index },
    end: m.index + m[0].length,
  }));
}

// Los tokens contiguos (solo espacios entre ellos) desde `from`.
function contiguousRun(text: string, tokens: readonly Token[], from: number): Token[] {
  const run = [tokens[from]];
  for (let i = from + 1; i < tokens.length; i++) {
    if (!/^\s+$/.test(text.slice(tokens[i - 1].end, tokens[i].start))) break;
    run.push(tokens[i]);
  }
  return run;
}

// Cambia cada número escrito con palabras por sus cifras; uno ilegible, por la marca.
function replaceNumberWords(text: string): string {
  const tokens = tokensOf(text);
  let out = '';
  let cursor = 0;
  for (let i = 0; i < tokens.length;) {
    const run = contiguousRun(text, tokens, i);
    const read = readNumberWords(
      run.map((token) => token.word),
      0
    );
    if (!read) {
      i += 1;
      continue;
    }
    const last = run[read.length - 1];
    out += text.slice(cursor, tokens[i].start);
    out += ` ${read.kind === 'number' ? String(read.value) : UNREADABLE_MARK} `;
    cursor = last.end;
    i += read.length;
  }
  return out + text.slice(cursor);
}

// Normaliza una frase: devuelve su texto y los códigos de pedido que llevaba.
export function normalizeSentence(raw: string): NormalizedSentence {
  const codes: string[] = [];
  const plain = stripAccents(raw).toLowerCase();
  const withoutCodes = plain.replace(ORDER_CODE, (_all, letters: string, digits: string) => {
    codes.push(`${letters.toUpperCase()}-${digits}`);
    return ' [pedido] ';
  });
  const cleaned = withoutCodes
    .replace(TIME, ' [hora] ')
    .replace(DATE, ' [fecha] ')
    .replace(PERCENT, ' [porcentaje] ')
    .replace(TWO_FOR_ONE, ' dosporuno ')
    .replace(CART_CODE, ' [carrito] ');
  return { text: replaceNumberWords(cleaned).replace(/\s+/g, ' ').trim(), codes };
}

export function normalizeReply(text: string): NormalizedSentence[] {
  return splitSentences(text).map(normalizeSentence);
}
