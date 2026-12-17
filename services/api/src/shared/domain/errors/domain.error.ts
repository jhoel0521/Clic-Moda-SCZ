// Errores de negocio. Ninguna capa conoce códigos HTTP: el filtro de infraestructura los traduce.
export abstract class DomainError extends Error {
  abstract readonly code: string;

  // Datos de apoyo que el filtro suma al cuerpo solo si el error los trae.
  constructor(
    message: string,
    readonly details?: Readonly<Record<string, unknown>>
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends DomainError {
  readonly code: string = 'VALIDATION_ERROR';
}

export class NotFoundError extends DomainError {
  readonly code: string = 'NOT_FOUND';
}

export class ConflictError extends DomainError {
  readonly code: string = 'CONFLICT';
}

export class ForbiddenError extends DomainError {
  readonly code: string = 'FORBIDDEN';
}

export class UnauthenticatedError extends DomainError {
  readonly code: string = 'UNAUTHENTICATED';
}

export interface FieldIssue {
  readonly field: string;
  readonly message: string;
}

// Varios campos inválidos a la vez: el formulario puede marcar cada uno (HTTP 422).
export class FieldValidationError extends DomainError {
  readonly code: string = 'FIELD_VALIDATION';

  constructor(readonly issues: readonly FieldIssue[]) {
    super('Hay campos inválidos');
  }
}

// El servicio no puede atender ahora, pero el pedido es válido: se traduce a HTTP 503.
export class UnavailableError extends DomainError {
  readonly code: string = 'UNAVAILABLE';
}
