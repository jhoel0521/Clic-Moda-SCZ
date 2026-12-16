import { foldText, parseCustomerQuery } from './customer-search.reader.port.js';

describe('parseCustomerQuery', () => {
  it.each([undefined, '', '   '])('%j no filtra nada', (raw) => {
    expect(parseCustomerQuery(raw)).toBeNull();
  });

  it.each([
    ['71234567', '71234567'],
    ['+591 712-345 67', '59171234567'],
    [' (591) 712 ', '591712'],
  ])('%s es un teléfono con los dígitos %s', (raw, digits) => {
    expect(parseCustomerQuery(raw)).toEqual({ kind: 'phone', digits });
  });

  it.each(['jose', 'José Pérez', 'ana 2', '50%'])('%s es un nombre', (raw) => {
    expect(parseCustomerQuery(raw)).toEqual({ kind: 'name', text: foldText(raw.trim()) });
  });

  it('solo símbolos sin dígitos se busca como nombre', () => {
    expect(parseCustomerQuery('+')).toEqual({ kind: 'name', text: '+' });
  });
});

describe('foldText', () => {
  it('quita mayúsculas y tildes', () => {
    expect(foldText('JOSÉ Pérez Ñandú Güemes')).toBe('jose perez nandu guemes');
  });
});
