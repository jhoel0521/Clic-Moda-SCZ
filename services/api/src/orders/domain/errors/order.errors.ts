import {
  ConflictError,
  DomainError,
  NotFoundError,
  ValidationError,
} from '../../../shared/domain/errors/domain.error.js';

export class InvalidRefError extends ValidationError {
  constructor() {
    super('El ref debe tener de 1 a 32 caracteres entre a-z, 0-9, guion y guion bajo');
  }
}

export class InvalidUnitsError extends ValidationError {
  constructor() {
    super('Las unidades deben ser un entero de 1 o más');
  }
}

export class PairLimitExceededError extends ConflictError {
  readonly code: string = 'PAIR_LIMIT_EXCEEDED';

  constructor() {
    super('El pedido supera el límite de pares apartados por clienta');
  }
}

export class WebHoldLimitReachedError extends ConflictError {
  readonly code: string = 'WEB_HOLD_LIMIT_REACHED';

  constructor() {
    super('Hay demasiados pares apartados sin pago desde la web');
  }
}

export class CartCodeConsumedError extends ConflictError {
  readonly code: string = 'CART_CODE_CONSUMED';

  constructor() {
    super('El código del carrito ya se usó');
  }
}

export class CartCodeExpiredError extends ConflictError {
  readonly code: string = 'CART_CODE_EXPIRED';

  constructor() {
    super('El código del carrito venció');
  }
}

export class CartCodeNotFoundError extends ConflictError {
  readonly code: string = 'CART_CODE_NOT_FOUND';

  constructor() {
    super('El código del carrito no existe');
  }
}

export class OrderTransitionConflictError extends ConflictError {
  readonly code: string = 'ORDER_TRANSITION_CONFLICT';

  constructor() {
    super('El pedido no admite esa acción en su estado actual');
  }
}

export class OrderIdempotencyConflictError extends ConflictError {
  readonly code: string = 'ORDER_IDEMPOTENCY_CONFLICT';

  constructor() {
    super('La clave de idempotencia ya se usó con otro contenido');
  }
}

export class OrderNotFoundError extends NotFoundError {
  readonly code: string = 'ORDER_NOT_FOUND';

  constructor() {
    super('El pedido no existe');
  }
}

// No extiende ninguna clase base de estado: el filtro la responde como 500 (D9).
export class CartCodeUnavailableError extends DomainError {
  readonly code: string = 'CART_CODE_UNAVAILABLE';

  constructor() {
    super('No se pudo generar un código de carrito único');
  }
}

export class InvalidCartCodeError extends ValidationError {
  constructor() {
    super('El código del carrito debe tener 8 caracteres');
  }
}

export class InvalidOrderNumberError extends ValidationError {
  constructor() {
    super('El número del pedido debe ser un entero de 1 o más');
  }
}

export class InvalidDeskQueryError extends ValidationError {
  constructor() {
    super('La búsqueda debe tener de 1 a 60 caracteres');
  }
}
