import type { ArgumentsHost } from '@nestjs/common';
import {
  ConflictError,
  DomainError,
  FieldValidationError,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
} from '../../domain/errors/domain.error.js';
import {
  CartCodeConsumedError,
  CartCodeExpiredError,
  CartCodeNotFoundError,
  CartCodeUnavailableError,
  OrderIdempotencyConflictError,
  OrderNotFoundError,
  OrderTransitionConflictError,
  PairLimitExceededError,
} from '../../../orders/domain/errors/order.errors.js';
import { LiveLimitReachedError } from '../../domain/errors/live.errors.js';
import { DomainErrorFilter } from './domain-error.filter.js';

type Captured = { status: number; body: Record<string, unknown> };

function respond(error: DomainError): Captured {
  const captured: Captured = { status: 0, body: {} };
  const response = {
    status(code: number) {
      captured.status = code;
      return response;
    },
    json(body: Record<string, unknown>) {
      captured.body = body;
      return response;
    },
  };
  const host = { switchToHttp: () => ({ getResponse: () => response }) };
  new DomainErrorFilter().catch(error, host as unknown as ArgumentsHost);
  return captured;
}

class Unmapped extends DomainError {
  readonly code = 'UNMAPPED';
}

describe('DomainErrorFilter', () => {
  it.each([
    [new ValidationError('dato inválido'), 400],
    [new UnauthenticatedError('credenciales'), 401],
    [new ForbiddenError('prohibido'), 403],
    [new NotFoundError('no existe'), 404],
    [new ConflictError('duplicado'), 409],
  ])('traduce %o a HTTP %i', (error, status) => {
    expect(respond(error).status).toBe(status);
  });

  it('devuelve código y mensaje del error de dominio', () => {
    expect(respond(new ConflictError('duplicado')).body).toEqual({
      statusCode: 409,
      error: 'CONFLICT',
      message: 'duplicado',
    });
  });

  detailsCases();
  fieldCases();
});

function detailsCases(): void {
  it('suma details al cuerpo solo si el error los trae', () => {
    const withDetails = new ConflictError('cambió', { status: 'EXPIRED' });

    expect(respond(withDetails).body).toEqual({
      statusCode: 409,
      error: 'CONFLICT',
      message: 'cambió',
      details: { status: 'EXPIRED' },
    });
    expect(respond(new ConflictError('x')).body).not.toHaveProperty('details');
  });
}

function fieldCases(): void {
  it('los campos inválidos responden 422 con la lista por campo', () => {
    const issues = [{ field: 'brandName', message: 'El nombre es muy corto' }];

    expect(respond(new FieldValidationError(issues))).toMatchObject({
      status: 422,
      body: { error: 'FIELD_VALIDATION', issues },
    });
  });
}

describe('DomainErrorFilter: casos especiales', () => {
  it('un error sin traducción no filtra sus details', () => {
    class Detailed extends DomainError {
      readonly code = 'DETAILED';
    }

    expect(respond(new Detailed('interno', { secreto: 1 })).body).not.toHaveProperty('details');
  });

  it('un error de dominio sin traducción es 500 y no filtra su mensaje', () => {
    const { status, body } = respond(new Unmapped('detalle interno'));

    expect([status, body.message]).toEqual([500, 'Error interno']);
  });
});

describe('DomainErrorFilter: errores del pedido', () => {
  it.each([
    [new PairLimitExceededError(), 409, 'PAIR_LIMIT_EXCEEDED'],
    [new CartCodeConsumedError(), 409, 'CART_CODE_CONSUMED'],
    [new CartCodeExpiredError(), 409, 'CART_CODE_EXPIRED'],
    [new CartCodeNotFoundError(), 409, 'CART_CODE_NOT_FOUND'],
    [new OrderTransitionConflictError(), 409, 'ORDER_TRANSITION_CONFLICT'],
    [new OrderIdempotencyConflictError(), 409, 'ORDER_IDEMPOTENCY_CONFLICT'],
    [new OrderNotFoundError(), 404, 'ORDER_NOT_FOUND'],
  ])('%o sale con su estado y su código', (error, status, code) => {
    expect(respond(error)).toMatchObject({ status, body: { statusCode: status, error: code } });
  });

  it('CartCodeUnavailableError sale con 500 y un mensaje genérico', () => {
    expect(respond(new CartCodeUnavailableError())).toEqual({
      status: 500,
      body: { statusCode: 500, error: 'CART_CODE_UNAVAILABLE', message: 'Error interno' },
    });
  });
});

describe('DomainErrorFilter: avisos en vivo', () => {
  it('LiveLimitReachedError sale con 503, su código y su mensaje', () => {
    expect(respond(new LiveLimitReachedError())).toEqual({
      status: 503,
      body: {
        statusCode: 503,
        error: 'LIVE_LIMIT_REACHED',
        message: 'Hay demasiadas páginas abiertas',
      },
    });
  });
});
