// Números escritos con palabras, de 0 a 999, sin tildes (D6 paso 2). «un» y «una» solos son artículos y no
// cuentan; «y» solo une decenas con unidades («treinta y siete»).

const SMALL: Record<string, number> = {
  ...{
    cero: 0,
    uno: 1,
    dos: 2,
    tres: 3,
    cuatro: 4,
    cinco: 5,
    seis: 6,
    siete: 7,
    ocho: 8,
    nueve: 9,
  },
  ...{ diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16 },
  ...{ diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintiun: 21 },
  ...{ veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26 },
  ...{ veintisiete: 27, veintiocho: 28, veintinueve: 29 },
};

const TENS: Record<string, number> = {
  ...{ treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60 },
  ...{ setenta: 70, ochenta: 80, noventa: 90 },
};

const HUNDREDS: Record<string, number> = {
  ...{ cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400 },
  ...{ quinientos: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900 },
};

// Las unidades que pueden ir después de «treinta y …».
const AFTER_Y: Record<string, number> = {
  ...{ uno: 1, un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8 },
  nueve: 9,
};

export type NumberRead =
  | { readonly kind: 'number'; readonly value: number; readonly length: number }
  | { readonly kind: 'unreadable'; readonly length: number };

const has = (table: Record<string, number>, word: string | undefined): word is string =>
  word !== undefined && Object.hasOwn(table, word);

// Una decena con su «y» y su unidad. `null` si el primer token no es una decena.
function readTens(words: readonly string[], at: number): NumberRead | null {
  if (!has(TENS, words[at])) return null;
  const ten = TENS[words[at]];
  if (words[at + 1] !== 'y') return { kind: 'number', value: ten, length: 1 };
  const unit = words[at + 2];
  if (!has(AFTER_Y, unit)) return { kind: 'unreadable', length: 2 };
  return { kind: 'number', value: ten + AFTER_Y[unit], length: 3 };
}

// Lo que sigue a una centena: decena, número chico o nada. Una «y» suelta lo deja ilegible.
function readRest(words: readonly string[], at: number): NumberRead | null {
  const tens = readTens(words, at);
  if (tens) return tens;
  if (has(SMALL, words[at])) return { kind: 'number', value: SMALL[words[at]], length: 1 };
  return words[at] === 'y' ? { kind: 'unreadable', length: 1 } : null;
}

function withHundreds(words: readonly string[], at: number): NumberRead {
  const hundred = HUNDREDS[words[at]];
  const rest = readRest(words, at + 1);
  if (!rest) return { kind: 'number', value: hundred, length: 1 };
  if (rest.kind === 'unreadable') return { kind: 'unreadable', length: 1 + rest.length };
  return { kind: 'number', value: hundred + rest.value, length: 1 + rest.length };
}

// Lee un número desde `at`. `null` si ahí no empieza uno.
export function readNumberWords(words: readonly string[], at: number): NumberRead | null {
  if (has(HUNDREDS, words[at])) return withHundreds(words, at);
  const tens = readTens(words, at);
  if (tens) return tens;
  if (has(SMALL, words[at])) return { kind: 'number', value: SMALL[words[at]], length: 1 };
  return null;
}

// El valor de una frase que es solo un número escrito con palabras; `null` si no lo es o es ilegible.
export function numberFromWords(phrase: string): number | null {
  const words = phrase.toLowerCase().split(/\s+/).filter(Boolean);
  const read = readNumberWords(words, 0);
  return read?.kind === 'number' && read.length === words.length ? read.value : null;
}
