import { RecipientPhone } from './recipient-phone.vo.js';

describe('RecipientPhone', () => {
  it('acepta un número E.164', () => {
    expect(RecipientPhone.parse('+59170000001')?.value).toBe('+59170000001');
  });

  it('quita los espacios y los guiones', () => {
    expect(RecipientPhone.parse(' +591 7000-0001 ')?.value).toBe('+59170000001');
  });

  it.each(['123', '59170000001', '+0123456789', '+5917', '+591700000011111111', 'abc', ''])(
    'rechaza %j',
    (raw) => {
      expect(RecipientPhone.parse(raw)).toBeNull();
    }
  );

  it.each([null, undefined])('rechaza %s', (raw) => {
    expect(RecipientPhone.parse(raw)).toBeNull();
  });

  it('se compara por valor', () => {
    const a = RecipientPhone.parse('+59170000001');

    expect(a?.equals(RecipientPhone.parse('+591 70000001'))).toBe(true);
  });
});
