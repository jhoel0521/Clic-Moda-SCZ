import { FieldValidationError } from '../../shared/domain/errors/domain.error.js';
import { FindCustomerUseCase } from '../../customers/application/use-cases/find-customer.use-case.js';
import { RegisterCustomerUseCase } from '../../customers/application/use-cases/register-customer.use-case.js';
import {
  InvalidCustomerNameError,
  InvalidPhoneNumberError,
} from '../../customers/domain/errors/customer.errors.js';
import { InMemoryCustomersRepository } from '../../customers/testing/in-memory-customers.repository.js';
import type {
  CustomerDirectoryPort,
  DirectoryCustomer,
} from '../application/ports/customer-directory.port.js';

// Traduce los errores de validación de `customers` a un error por campo del pedido (D10), como
// hace el adaptador real.
function toFieldError(error: unknown): unknown {
  if (error instanceof InvalidPhoneNumberError) {
    return new FieldValidationError([{ field: 'customer.phone', message: error.message }]);
  }
  if (error instanceof InvalidCustomerNameError) {
    return new FieldValidationError([{ field: 'customer.name', message: error.message }]);
  }
  return error;
}

// Fake del puerto sobre los casos de uso de `customers` y su repositorio en memoria (las piezas de
// `testing/` quedan fuera de la regla de que un contexto no importa a otro).
export class FakeCustomerDirectory implements CustomerDirectoryPort {
  private readonly repository = new InMemoryCustomersRepository();
  private readonly registerCustomer = new RegisterCustomerUseCase(this.repository);
  private readonly findCustomer = new FindCustomerUseCase(this.repository);

  get size(): number {
    return this.repository.size;
  }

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
