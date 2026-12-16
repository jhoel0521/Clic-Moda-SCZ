import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { AccountEmail, normalizeEmail } from './account-email.vo.js';
import { AccountName } from './account-name.vo.js';
import { AccountPhone } from './account-phone.vo.js';
import { PlainPassword } from './plain-password.vo.js';

const fieldOf = (build: () => unknown): string | undefined => {
  try {
    build();
  } catch (error) {
    return error instanceof FieldValidationError ? error.issues[0].field : undefined;
  }
  return undefined;
};

describe('AccountEmail', () => {
  // CA «Email written with capitals and spaces»
  it('recorta y pasa a minúsculas', () => {
    expect(AccountEmail.of(' Ana@Correo.BO ').value).toBe('ana@correo.bo');
    expect(normalizeEmail(' Ana@Correo.BO ')).toBe('ana@correo.bo');
  });

  it.each(['ana-correo', 'a b@c.d', 'ana@correo', '@correo.bo', ''])('rechaza «%s»', (raw) => {
    expect(fieldOf(() => AccountEmail.of(raw))).toBe('email');
  });

  it('rechaza 255 caracteres y acepta 254', () => {
    const of = (length: number) => `${'a'.repeat(length - 10)}@correo.bo`;

    expect(fieldOf(() => AccountEmail.of(of(255)))).toBe('email');
    expect(AccountEmail.of(of(254)).value).toHaveLength(254);
  });

  it('dos correos con la misma forma son iguales por valor', () => {
    expect(AccountEmail.of('A@b.co').equals(AccountEmail.of(' a@B.co '))).toBe(true);
  });
});

describe('AccountName', () => {
  it('se recorta', () => {
    expect(AccountName.of('  Ana  ').value).toBe('Ana');
  });

  it.each(['', '   ', 'x'.repeat(81)])('rechaza «%s»', (raw) => {
    expect(fieldOf(() => AccountName.of(raw))).toBe('name');
  });

  it('acepta 80 caracteres', () => {
    expect(AccountName.of('x'.repeat(80)).value).toHaveLength(80);
  });
});

describe('AccountPhone', () => {
  it('acepta un número E.164', () => {
    expect(AccountPhone.of('+59171234567').value).toBe('+59171234567');
  });

  it.each(['71234567', '+0123456789', 'abc', ''])('rechaza «%s»', (raw) => {
    expect(fieldOf(() => AccountPhone.of(raw))).toBe('phone');
  });
});

describe('PlainPassword', () => {
  it.each([7, 129])('rechaza %i caracteres', (length) => {
    expect(fieldOf(() => PlainPassword.of('x'.repeat(length)))).toBe('password');
  });

  it.each([8, 128])('acepta %i caracteres', (length) => {
    expect(PlainPassword.of('x'.repeat(length)).value).toHaveLength(length);
  });

  it('no recorta los espacios', () => {
    expect(PlainPassword.of('  clave 123  ').value).toBe('  clave 123  ');
  });

  it('el campo del error se puede cambiar', () => {
    expect(fieldOf(() => PlainPassword.of('corta', 'newPassword'))).toBe('newPassword');
  });
});
