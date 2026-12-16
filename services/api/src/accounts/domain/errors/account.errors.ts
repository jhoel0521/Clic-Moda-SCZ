import {
  ConflictError,
  NotFoundError,
  UnauthenticatedError,
} from '../../../shared/domain/errors/domain.error.js';

export const EMAIL_TAKEN_MESSAGE =
  'Ese correo ya tiene cuenta. Entra con tu contraseña o con Google';

export class EmailTakenError extends ConflictError {
  readonly code: string = 'EMAIL_TAKEN';

  constructor() {
    super(EMAIL_TAKEN_MESSAGE);
  }
}

export class InvalidCredentialsError extends UnauthenticatedError {
  readonly code: string = 'INVALID_CREDENTIALS';

  constructor() {
    super('El correo o la contraseña no coinciden');
  }
}

export class AccountNotFoundError extends NotFoundError {
  readonly code: string = 'ACCOUNT_NOT_FOUND';

  constructor() {
    super('Esa cuenta ya no existe');
  }
}

export class AccountWithoutPhoneError extends ConflictError {
  readonly code: string = 'ACCOUNT_WITHOUT_PHONE';

  constructor() {
    super('Esta cuenta no tiene WhatsApp. Pídele que lo guarde en Mis datos');
  }
}

// El mensaje lleva el correo de la otra cuenta: el filtro de errores solo manda `message`.
export class PhoneAlreadyValidatedError extends ConflictError {
  readonly code: string = 'PHONE_ALREADY_VALIDATED';

  constructor(readonly email: string) {
    super(`Ese número ya está validado en la cuenta ${email}`);
  }
}

export class ResetLinkInvalidError extends NotFoundError {
  readonly code: string = 'RESET_LINK_INVALID';

  constructor() {
    super('El enlace venció o ya se usó. Pídenos otro por WhatsApp');
  }
}

export class ProductNotPublishedError extends NotFoundError {
  readonly code: string = 'PRODUCT_NOT_FOUND';

  constructor() {
    super('Ese producto no está disponible');
  }
}
