import { Injectable } from '@nestjs/common';
import { FindCustomerUseCase } from '../../../customers/application/use-cases/find-customer.use-case.js';
import { RegisterCustomerUseCase } from '../../../customers/application/use-cases/register-customer.use-case.js';
import {
  InvalidCustomerNameError,
  InvalidPhoneNumberError,
} from '../../../customers/domain/errors/customer.errors.js';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import type {
  CustomerDirectoryPort,
  DirectoryCustomer,
} from '../../application/ports/customer-directory.port.js';

// Los errores de validación de `customers` salen como error por campo del pedido (D10), para que
// `orders` no dependa de los errores de otro contexto.
function toFieldError(error: unknown): unknown {
  if (error instanceof InvalidPhoneNumberError) {
    return new FieldValidationError([{ field: 'customer.phone', message: error.message }]);
  }
  if (error instanceof InvalidCustomerNameError) {
    return new FieldValidationError([{ field: 'customer.name', message: error.message }]);
  }
  return error;
}

// El registro de clientas, por los casos de uso que `CustomersModule` exporta (D1, D10).
@Injectable()
export class CustomersDirectoryAdapter implements CustomerDirectoryPort {
  constructor(
    private readonly registerCustomer: RegisterCustomerUseCase,
    private readonly findCustomer: FindCustomerUseCase
  ) {}

  async register(phone: string, name: string | null): Promise<string> {
    try {
      return (await this.registerCustomer.execute({ phone, name })).customerId;
    } catch (error) {
      throw toFieldError(error);
    }
  }

  find(id: string): Promise<DirectoryCustomer | null> {
    return this.findCustomer.execute(id);
  }
}
