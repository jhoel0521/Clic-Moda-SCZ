// Los caracteres de control salvo los saltos de línea, y los que invierten la dirección del texto.
const CONTROL = /(?![\n\r])\p{Cc}/gu;
const DIRECTION = /[‎‏‪-‮⁦-⁩]/gu;

// Texto de una persona listo para guardar: sin caracteres de control ni de dirección de escritura,
// con los saltos de línea como espacios, sin espacios repetidos ni en los extremos.
export function cleanText(raw: string): string {
  return raw
    .replace(CONTROL, '')
    .replace(DIRECTION, '')
    .replace(/[\n\r]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
