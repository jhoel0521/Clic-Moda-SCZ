import {
  ConflictError,
  NotFoundError,
  UnauthenticatedError,
} from '../../../shared/domain/errors/domain.error.js';
import {
  AccountNotFoundError,
  AccountWithoutPhoneError,
  EmailTakenError,
  InvalidCredentialsError,
  PhoneAlreadyValidatedError,
  ProductNotPublishedError,
  ResetLinkInvalidError,
} from './account.errors.js';

describe('errores de cuentas', () => {
  it.each([
    [new EmailTakenError(), ConflictError, 'EMAIL_TAKEN'],
    [new InvalidCredentialsError(), UnauthenticatedError, 'INVALID_CREDENTIALS'],
    [new AccountNotFoundError(), NotFoundError, 'ACCOUNT_NOT_FOUND'],
    [new AccountWithoutPhoneError(), ConflictError, 'ACCOUNT_WITHOUT_PHONE'],
    [new PhoneAlreadyValidatedError('luz@gmail.com'), ConflictError, 'PHONE_ALREADY_VALIDATED'],
    [new ResetLinkInvalidError(), NotFoundError, 'RESET_LINK_INVALID'],
    [new ProductNotPublishedError(), NotFoundError, 'PRODUCT_NOT_FOUND'],
  ])('%s tiene su clase base y su código', (error, base, code) => {
    expect(error).toBeInstanceOf(base);
    expect(error.code).toBe(code);
  });

  it('el mensaje de un número ya validado lleva el correo de la otra cuenta', () => {
    expect(new PhoneAlreadyValidatedError('luz@gmail.com').message).toBe(
      'Ese número ya está validado en la cuenta luz@gmail.com'
    );
  });

  it('los mensajes de D9 son los exactos', () => {
    expect(new InvalidCredentialsError().message).toBe('El correo o la contraseña no coinciden');
    expect(new ResetLinkInvalidError().message).toBe(
      'El enlace venció o ya se usó. Pídenos otro por WhatsApp'
    );
  });
});
