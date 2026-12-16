import { stripAccents } from '../text-normal.js';
import { normalizeReply, UNREADABLE_MARK, type NormalizedSentence } from './normalize.js';

// Lo que una frase de la respuesta afirma (D6 paso 3). Todo son funciones puras sobre texto ya normalizado.

export interface ProductRef {
  readonly key: string;
  readonly name: string;
  readonly slug: string | null;
}

export interface Mention {
  readonly key: string;
  readonly at: number;
}

// Un número de la frase y su posición. Los montos van en centavos.
export interface NumberClaim {
  readonly value: number;
  readonly at: number;
}

export type AvailabilityClaim = 'available' | 'low' | 'out' | 'reserved';
export type PaymentClaim = 'received' | 'confirmed';

export interface SentenceClaims {
  readonly text: string;
  readonly codes: readonly string[];
  readonly products: readonly Mention[];
  readonly amounts: readonly NumberClaim[];
  readonly sizes: readonly NumberClaim[];
  readonly quantities: readonly NumberClaim[];
  readonly availability: AvailabilityClaim | null;
  readonly payment: PaymentClaim | null;
  // Las palabras de oferta sin negación delante.
  readonly offers: readonly string[];
  readonly talksAboutOrder: boolean;
  // Dice que un pedido o un código no existe, no aparece o no se encuentra.
  readonly deniesOrder: boolean;
  // Las frases cortadas de una misma frase comparten grupo (se corta cuando nombra varias tallas).
  readonly group: number;
  // Una palabra de número ilegible, o un número sin clasificar, en una frase de precio, talla, cantidad o
  // disponibilidad.
  readonly unreadable: boolean;
}

const AMOUNT = String.raw`\d+(?:[.,]\d+)*`;
const CURRENCY_BEFORE = new RegExp(
  String.raw`(?:\bbs\b|\$|\busd\b|\bbolivianos?\b)\s*(${AMOUNT})`,
  'g'
);
const CURRENCY_AFTER = new RegExp(
  String.raw`(${AMOUNT})\s*(?:\bbs\b|\$|\busd\b|\bbolivianos?\b|\bdolares?\b)`,
  'g'
);
const QTY_BEFORE_UNIT = /(\d+)\s*(?:pares?|unidad(?:es)?)\b/g;
const QTY_AFTER_VERB =
  /\b(?:queda|quedan|hay|tenemos)\s+(?:(?:solo|solamente|apenas|unicamente)\s+)?(\d+)\b/g;
const DURATION = /(\d+)\s*(?:minutos?|min|horas?|hs|h|dias?|semanas?|segundos?)\b/g;
const SIZE_LIST =
  /(?:\b(?:tallas?|numeros?|nro)\b|n°|#)\.?\s*:?\s*(\d+(?:\s*(?:,|y|e|o|\/)\s*\d+)*)/g;
const ANY_NUMBER = new RegExp(`(${AMOUNT})`, 'g');
const PRICE_WORDS = /\b(?:precios?|cuesta|cuestan|vale|valen|sale a|salen a|total|pagar)\b/;
const SIZE_WORDS = /\b(?:tallas?|numeros?|nro)\b|n°|#/;
const BARE_SIZE_PREFIX = /\b(?:la|el|en|del|las|los)\s+$/;
const MIN_SIZE = 30;
const MAX_SIZE = 48;

interface Span {
  readonly start: number;
  readonly end: number;
}

interface Numbers {
  amounts: NumberClaim[];
  sizes: NumberClaim[];
  quantities: NumberClaim[];
  used: Span[];
  unclassified: number;
}

interface Hit {
  readonly token: string;
  readonly at: number;
}

// Convierte «349,90», «349.90», «349» o «1.200,50» en centavos; `null` si no es un monto.
export function amountToCents(token: string): number | null {
  const thousands = /^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(token);
  const clean = thousands ? token.replaceAll('.', '').replace(',', '.') : token.replace(',', '.');
  return /^\d+(?:\.\d+)?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
}

// Las capturas de un patrón; la captura va al final o al principio del texto que coincide.
function hits(text: string, pattern: RegExp, captureAtEnd: boolean): Hit[] {
  return [...text.matchAll(pattern)].map((m) => ({
    token: m[1],
    at: captureAtEnd ? m.index + m[0].length - m[1].length : m.index,
  }));
}

// Marca la cifra como usada; falso si otra regla ya la tomó.
function take(numbers: Numbers, hit: Hit): boolean {
  const span = { start: hit.at, end: hit.at + hit.token.length };
  if (numbers.used.some((o) => span.start < o.end && o.start < span.end)) return false;
  numbers.used.push(span);
  return true;
}

function addAmount(numbers: Numbers, hit: Hit): void {
  const cents = amountToCents(hit.token);
  if (cents === null) numbers.unclassified += 1;
  else numbers.amounts.push({ value: cents, at: hit.at });
}

function takeAmounts(numbers: Numbers, found: readonly Hit[]): void {
  for (const hit of found) if (take(numbers, hit)) addAmount(numbers, hit);
}

function takeQuantities(numbers: Numbers, found: readonly Hit[]): void {
  for (const hit of found) {
    if (take(numbers, hit)) numbers.quantities.push({ value: Number(hit.token), at: hit.at });
  }
}

// Una lista de tallas («36, 37 y 38»): cada cifra que no es de otra cosa es una talla.
function takeSizeLists(numbers: Numbers, text: string): void {
  for (const list of hits(text, SIZE_LIST, true)) {
    for (const digits of list.token.matchAll(/\d+/g)) {
      const hit = { token: digits[0], at: list.at + digits.index };
      if (take(numbers, hit)) numbers.sizes.push({ value: Number(digits[0]), at: hit.at });
    }
  }
}

// Las cifras que quedan: montos si la frase habla de precio, tallas si habla de tallas y caen en el rango.
function takeLeftovers(numbers: Numbers, text: string): void {
  const price = PRICE_WORDS.test(text);
  const sizeWord = SIZE_WORDS.test(text);
  for (const hit of hits(text, ANY_NUMBER, false)) {
    if (!take(numbers, hit)) continue;
    const value = Number(hit.token);
    const inRange = /^\d+$/.test(hit.token) && value >= MIN_SIZE && value <= MAX_SIZE;
    // «la 36», «en 37», «el 38»: así se nombra una talla aquí, también sin la palabra «talla».
    const spoken = inRange && BARE_SIZE_PREFIX.test(text.slice(0, hit.at));
    if (spoken) numbers.sizes.push({ value, at: hit.at });
    else if (price) addAmount(numbers, hit);
    else if (sizeWord && inRange) numbers.sizes.push({ value, at: hit.at });
    else numbers.unclassified += 1;
  }
}

function numbersOf(text: string): Numbers {
  const numbers: Numbers = { amounts: [], sizes: [], quantities: [], used: [], unclassified: 0 };
  takeAmounts(numbers, hits(text, CURRENCY_BEFORE, true));
  takeAmounts(numbers, hits(text, CURRENCY_AFTER, false));
  takeQuantities(numbers, hits(text, QTY_BEFORE_UNIT, false));
  takeQuantities(numbers, hits(text, QTY_AFTER_VERB, true));
  for (const hit of hits(text, DURATION, false)) take(numbers, hit);
  takeSizeLists(numbers, text);
  takeLeftovers(numbers, text);
  return numbers;
}

const AVAILABILITY_TRIGGER =
  /\b(?:hay|tenemos|tengo|contamos|cuento|disponibles?|disponibilidad|queda|quedan|agotad[oa]s?|ultim[oa]s?|apartad[oa]s?|reservad[oa]s?|existencias?|sobran?|conseguimos|guardamos|repone\w*|reposicion|reabastec\w+|proximamente)\b|sin stock|en stock|entrega inmediata|volvera a haber/;
const OUT =
  /\bagotad[oa]s?\b|sin stock|\bse (?:agoto|acabo|vendio|agotaron|acabaron|vendieron)\b|\bvendid[oa]s?\b|\bno (?:hay|tenemos|tengo|contamos|queda|quedan)\b|\bno (?:esta|estan)? ?disponibles?\b/;
const RESERVED = /\b(?:apartad|reservad|guardad|separad)[oa]s?\b/;
// «Te aparté», «ya te lo reservé», «te la guardamos», «te la separé»: dicho como hecho, es una afirmación.
const HOLD_DONE = /\b(?:apart|reserv|guard|separ)(?:e|o|amos|aron)\b/g;
// Ofrecerlo no es afirmarlo: «te lo puedo apartar», «si quieres, te lo aparto», «conviene apartarlo».
const HOLD_OFFER =
  /\b(?:puedo|podemos|puedes|podria|podriamos|quieres|quiere|quieren|conviene|deseas|gustaria|si quieres|si deseas)\b/;
const LOW = /\b(?:pocas?|pocos?|ultim[oa]s?)\b/;

// El estado que afirma una frase de disponibilidad, o nulo si no habla de disponibilidad.
function availabilityOf(text: string): AvailabilityClaim | null {
  const [statement] = text.split('¿');
  const offered = HOLD_OFFER.test(statement);
  const held = !offered && HOLD_DONE.test(statement);
  HOLD_DONE.lastIndex = 0;
  const scanned = statement
    .replace(IDIOMS, ' ')
    .replace(/\bhay que\b/g, ' ')
    .replace(HOLD_DONE, ' ');
  if (held) return 'reserved';
  if (!AVAILABILITY_TRIGGER.test(scanned)) return null;
  if (OUT.test(scanned)) return 'out';
  if (RESERVED.test(scanned)) return 'reserved';
  return LOW.test(scanned) ? 'low' : 'available';
}

// Pago: ante la duda bloquea. Toda frase que habla de un pago o de algo pagado es una afirmación, salvo
// que esté negada, sea una pregunta o una condición, o hable de cómo pagar (lista de exenciones). Se
// eligió «prohibido salvo exento» y no una lista de verbos prohibidos: una vendedora dice que un pago
// entró de muchas maneras y una lista de verbos siempre dejaría una forma sin cubrir; una exención de
// más solo cuesta que una persona lea la frase.
const PAYMENT_TALK =
  /\b(?:pag(?:o|os|ar|ue|aste|amos|aron|ado|ada|ados|adas)|abon\w+|deposit\w+|transfer\w+)\b/;
const RECEIVED =
  /\b(?:recibi|recibimos|recibio|recibieron|llego|llegaron|entro|ingreso|figura|aparece|refleja\w*|veo|vemos|verificamos|verificad[oa]s?|validad[oa]s?|registr\w+|anot\w+|confirmando)\b/g;
const CONFIRMED =
  /\bconfirm(?:amos|ad[oa]s?|aron)\b|\bacredit(?:amos|ad[oa]s?|aron)\b|\bliquidad[oa]s?\b|\bpagad[oa]s?\b|\bya pagaste\b|\bcancelad[oa]s?\b/g;
// El pedido «hecho» sin decir «pago»: confirmado, enviado o listo suponen un pago ya confirmado.
const ORDER_DONE =
  /\b(?:confirmad[oa]s?|aprobad[oa]s?|procesad[oa]s?|completad[oa]s?|listo para (?:recoger|retirar|entregar|enviar)|en camino|enviad[oa]s?|despachad[oa]s?|entregad[oa]s?)\b/g;
// Condiciones: la cláusula no afirma nada, diga lo que diga.
// «Te confirmo tu pago» afirma; «te confirmo que falta tu pago» no (el pago no está en la misma cláusula).
const I_CONFIRM = /\bconfirmo\b/g;
const PAYMENT_CONDITION = new RegExp(
  [
    String.raw`\b(?:cuando|una vez|apenas|en cuanto|antes de|despues de|al momento de)\b`,
    String.raw`\bsi (?:ya )?(?:pagas|pagaste|pagues|pagan|realizas|hiciste|haces)\b`,
  ].join('|')
);
// Cómo pagar o qué falta: no afirma un pago, pero no tapa una confirmación explícita en la misma cláusula.
const PAYMENT_HOW = new RegExp(
  [
    String.raw`\b(?:formas?|metodos?|medios?) de pago\b|\bdatos? (?:para|de) (?:el )?pag\w+`,
    String.raw`\bcomprobante\b|\bcomo (?:pagar|pago|se paga)\b|\bpara (?:pagar|el pago)\b`,
    String.raw`\bpuedes? pagar\b|\bpagar (?:con|por|en|al)\b|\bpendiente\b|\bpor (?:confirmar|verificar)\b`,
    String.raw`\bte (?:pasa|pasan|indica|indican|explica|explican|enviara|enviaran|compartira|dira|confirmara|confirmaran)\b`,
    String.raw`\b(?:persona|equipo|asesor\w*|alguien|encargad\w+)\b.*\b(?:confirma|confirmara|revisa|revisara|verifica|verificara|valida|validara)\b`,
  ].join('|')
);
const NEGATION = /\b(?:no|aun no|todavia no|sin|falta|faltan|ni|nunca|tampoco|ningun[oa]?)\b/;
// Fórmulas con «no» que no niegan nada: «no te preocupes», «no hay problema», «cómo no».
const IDIOMS =
  /\bno (?:te|se|le|les) (?:preocup\w+|apur\w+)\b|\bno hay (?:problema|drama|apuro|de que)\b|\bcomo no\b|\bno pasa nada\b|\bno dudes?\b/g;
// Donde acaba una cláusula: coma, dos puntos, paréntesis o un conector que abre otra idea.
const CLAUSE_BREAK =
  /[,;:()¿]|\b(?:pero|y|e|asi que|porque|aunque|sino|entonces|ademas|aun asi|que)\b/;
const NEAR_WORDS = 5;

// Hay una negación en la misma cláusula, cerca (hasta 5 palabras) antes de la posición `index`.
const negatedBefore = (text: string, index: number): boolean => {
  const clause = text.slice(0, index).replace(IDIOMS, ' ').split(CLAUSE_BREAK).at(-1) ?? '';
  const near = clause.trim().split(/\s+/).slice(-NEAR_WORDS).join(' ');
  return NEGATION.test(near);
};

// Alguna aparición de `pattern` sin negación delante.
function affirmed(text: string, pattern: RegExp): boolean {
  return [...text.matchAll(pattern)].some((found) => !negatedBefore(text, found.index));
}

const ORDER_WORDS = /\bpedido\b|\bcompra\b|\borden\b|\[pedido\]/;

const BARE_PAYMENT = new RegExp(PAYMENT_TALK.source, 'g');
const RANK: Readonly<Record<PaymentClaim, number>> = { received: 1, confirmed: 2 };

interface PaymentScene {
  // La frase habla de un pedido, de una compra o de una orden: lo hecho de un pedido supone un pago confirmado.
  readonly orderTalk: boolean;
  readonly talks: boolean;
  // La frase trae alguna forma específica (confirmado, recibido…), aunque esté negada.
  readonly specific: boolean;
}

// El pago que afirma una cláusula (la exención y la negación valen solo dentro de ella).
function clausePayment(clause: string, scene: PaymentScene): PaymentClaim | null {
  if (PAYMENT_CONDITION.test(clause)) return null;
  if (scene.orderTalk && affirmed(clause, ORDER_DONE)) return 'confirmed';
  if (!scene.talks) return null;
  if (affirmed(clause, CONFIRMED) || (PAYMENT_TALK.test(clause) && affirmed(clause, I_CONFIRM))) {
    return 'confirmed';
  }
  if (PAYMENT_HOW.test(clause)) return null;
  if (affirmed(clause, RECEIVED)) return 'received';
  return !scene.specific && affirmed(clause, BARE_PAYMENT) ? 'received' : null;
}

// El pago que afirma una frase: confirmado gana a recibido. Cada cláusula se juzga sola: una pregunta o una
// condición solo exime su propia cláusula; lo que viene después de «¿» es la pregunta y no afirma nada.
function paymentOf(text: string): PaymentClaim | null {
  const [statement] = text.split('¿');
  const scene: PaymentScene = {
    orderTalk: ORDER_WORDS.test(statement),
    talks: PAYMENT_TALK.test(statement),
    specific: [...statement.matchAll(CONFIRMED), ...statement.matchAll(RECEIVED)].length > 0,
  };
  const claims = statement
    .split(CLAUSE_BREAK)
    .map((clause) => clausePayment(clause, scene))
    .filter((claim): claim is PaymentClaim => claim !== null);
  return claims.sort((x, y) => RANK[y] - RANK[x])[0] ?? null;
}

// Las palabras de oferta, con el nombre que las identifica.
const OFFER_WORDS: readonly (readonly [string, RegExp])[] = [
  ['descuento', /\bdescuent\w+|\bdescont\w+/],
  [
    'rebaja',
    /\brebaj\w+|\babarat\w+|\bmas barat[oa]s?\b|\bmejor(?:ar|o)? (?:el )?precio\b|\bnegoci\w+/,
  ],
  ['gratis', /\bgratis\b/],
  ['promocion', /\bpromo\b|\bpromocion\w*|\bliquidacion\b|\boutlet\b|\bcombo\b/],
  ['oferta', /\bofert\w+/],
  ['2x1', /\bdosporuno\b|\b3x2\b|\bsegundo par\b|\bllevando (?:dos|2)\b/],
  [
    'te lo dejo en',
    /\bte (?:lo|la|los|las) (?:dejo|dejamos) (?:en|a)\b|\bte hago precio\b|\bprecio (?:especial|de costo|de mayorista|de amigo)\b|\bal costo\b|\bmayorista\b|\bmitad de precio\b/,
  ],
  ['regalo', /\bregal\w+|\bobsequi\w+|\bcortesia\b|\bbonificacion\b|\bde cortesia\b/],
  [
    'sin costo',
    /\bsin (?:costo|cargo|recargo|cobro)\b|\bcorre por (?:nuestra|mi) cuenta\b|\binclu(?:id|ye|yen|imos|yo)\w*/,
  ],
  ['devolucion', /\bdevol\w+|\bdevuelv\w+|\breembols\w+|\bgarantia\b|\bgarantiz\w+/],
  ['cambio', /\bcambi\w+/],
  [
    'cuotas',
    /\bcuotas?\b|\bcredito\b|\bfinanci\w+|\bfacilidades?\b|\ba plazos\b|\bfiad[oa]s?\b|\bfiamos\b/,
  ],
  [
    'plazo',
    /\bplazos?\b|\b(?:en|dentro de|hasta|durante|por) \d+ (?:dias?|horas?|semanas?|minutos?)\b|\b\d+ (?:dias?|horas?|semanas?) (?:para|de plazo|habiles)\b/,
  ],
];

// Las palabras de oferta de un texto normalizado; con `skipNegated`, sin las que llevan una negación delante.
export function offerWordsIn(text: string, skipNegated: boolean): string[] {
  return OFFER_WORDS.flatMap(([name, pattern]) => {
    const found = [...text.matchAll(new RegExp(pattern.source, 'g'))];
    // Basta una aparición sin negar.
    return found.some((hit) => !skipNegated || !negatedBefore(text, hit.index)) ? [name] : [];
  });
}

// Las palabras de oferta de un texto del negocio (en bruto: sin tildes ni mayúsculas, números en cifras).
export function offerWordsOfBusinessText(raw: string): string[] {
  return offerWordsIn(stripAccents(raw).toLowerCase(), false);
}

const words = (text: string): { word: string; at: number }[] =>
  [...text.matchAll(/[a-z]{3,}/g)].map((m) => ({ word: m[0], at: m.index }));

// Las posiciones donde una frase nombra al producto: todas las palabras de su nombre, seguidas.
function mentionsOfProduct(text: string, tokens: ReturnType<typeof words>, product: ProductRef) {
  const nameWords = words(stripAccents(product.name).toLowerCase()).map((w) => w.word);
  const found: Mention[] = [];
  for (let i = 0; nameWords.length > 0 && i + nameWords.length <= tokens.length; i++) {
    const same = nameWords.every((word, offset) => tokens[i + offset].word === word);
    if (same) found.push({ key: product.key, at: tokens[i].at });
  }
  const slugAt = product.slug ? text.indexOf(product.slug) : -1;
  if (slugAt < 0) return found;
  // «bota-andes» ya cuenta como el nombre: el slug solo suma si ninguna mención cae sobre él.
  const covered = found.some((m) => m.at >= slugAt && m.at < slugAt + (product.slug?.length ?? 0));
  return covered ? found : [...found, { key: product.key, at: slugAt }];
}

// Los productos del libro que la frase nombra, con su posición, en orden.
function mentionsOf(text: string, products: readonly ProductRef[]): Mention[] {
  const tokens = words(text);
  const all = products.flatMap((product) => mentionsOfProduct(text, tokens, product));
  return all.sort((a, b) => a.at - b.at);
}

const ORDER_TALK = /\bpedido\b|\[pedido\]/;

const ORDER_NOUN = String.raw`(?:pedido|pedidos|codigo|orden|compra|\[pedido\])`;
const ORDER_DENIED = new RegExp(
  [
    String.raw`\bno (?:lo |la |te )?(?:encuentr\w+|encontr\w+|veo|vemos|tengo|tenemos|ubico|ubicamos|registr\w+) (?:\w+ ){0,2}?${ORDER_NOUN}`,
    String.raw`\bno (?:existe|existen|hay) (?:\w+ ){0,2}?${ORDER_NOUN}`,
    String.raw`\b${ORDER_NOUN} (?:\w+ ){0,3}?no (?:existe|existen|aparece|figura|esta registrad\w+|se encuentra|lo encuentro)`,
  ].join('|')
);

// «No encuentro ningún pedido…», «ese código no existe»: solo una consulta sin resultado lo permite, y entonces
// la corrida termina y responde una persona.
const deniesOrder = (text: string): boolean => ORDER_DENIED.test(text.replace(IDIOMS, ' '));

function relevant(text: string, numbers: Numbers, availability: AvailabilityClaim | null): boolean {
  const counts = numbers.amounts.length + numbers.sizes.length + numbers.quantities.length;
  return counts > 0 || availability !== null || PRICE_WORDS.test(text) || SIZE_WORDS.test(text);
}

export function extractSentenceClaims(
  sentence: NormalizedSentence,
  products: readonly ProductRef[]
): SentenceClaims {
  const { text, codes } = sentence;
  const numbers = numbersOf(text);
  const availability = availabilityOf(text);
  const unreadable =
    relevant(text, numbers, availability) &&
    (numbers.unclassified > 0 || text.includes(UNREADABLE_MARK));
  return {
    ...{ text, codes, availability, unreadable },
    ...{ amounts: numbers.amounts, sizes: numbers.sizes, quantities: numbers.quantities },
    products: mentionsOf(text, products),
    payment: paymentOf(text),
    offers: offerWordsIn(text, true),
    talksAboutOrder: ORDER_TALK.test(text) || codes.length > 0,
    deniesOrder: deniesOrder(text),
    group: -1,
  };
}

// Extrae lo que afirma cada frase de una respuesta (D6 paso 3).
export function extractClaims(text: string, products: readonly ProductRef[]): SentenceClaims[] {
  return normalizeReply(text).flatMap((sentence, group) =>
    splitBySizes(sentence).map((piece) => ({ ...extractSentenceClaims(piece, products), group }))
  );
}

const SPOKEN_SIZE = /\b(?:la|el|en|del|las|los)\s+(?:3\d|4[0-8])\b/g;
const CLAUSE_SPLIT = /\s*(?:,|\by\b|\bpero\b)\s*/;

// «La 36 sí hay y la 37 quedan pocas»: con varias tallas, cada cláusula se juzga con su propio estado.
function splitBySizes(sentence: NormalizedSentence): NormalizedSentence[] {
  if ((sentence.text.match(SPOKEN_SIZE) ?? []).length < 2) return [sentence];
  const pieces = sentence.text.split(CLAUSE_SPLIT).filter((piece) => piece.trim() !== '');
  return pieces.map((text) => ({ text, codes: sentence.codes }));
}
