import { classifyDeskQuery } from './desk-query.js';
import { InvalidDeskQueryError } from './errors/order.errors.js';

function codeCases(): void {
  it.each(['a12', 'A-0012'])('«%s» es el código 12', (raw) => {
    expect(classifyDeskQuery(raw)).toEqual({ kind: 'code', number: 12 });
  });

  it('«ab-7» da el número de AB-0007', () => {
    expect(classifyDeskQuery('ab-7')).toEqual(classifyDeskQuery('AB-0007'));
  });
}

function textCases(): void {
  it.each(['12', '0000'])('un número corto «%s» es texto', (raw) => {
    expect(classifyDeskQuery(raw)).toEqual({ kind: 'text', text: raw });
  });

  it.each([
    ['34567', '34567'],
    ['+591 7123 4567', '59171234567'],
  ])('«%s» es un teléfono', (raw, digits) => {
    expect(classifyDeskQuery(raw)).toEqual({ kind: 'phone', digits });
  });

  it.each(['SANDALIA', 'BOT-38', '50%'])('«%s» es texto', (raw) => {
    expect(classifyDeskQuery(raw)).toEqual({ kind: 'text', text: raw });
  });

  it('recorta el texto', () => {
    expect(classifyDeskQuery('  anita ')).toEqual({ kind: 'text', text: 'anita' });
  });
}

function invalidCases(): void {
  it.each(['   ', '', 'x'.repeat(61)])('«%s» no es una búsqueda válida', (raw) => {
    expect(() => classifyDeskQuery(raw)).toThrow(InvalidDeskQueryError);
  });
}

describe('classifyDeskQuery', () => {
  codeCases();
  textCases();
  invalidCases();
});
