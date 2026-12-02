import type { Customer } from './entities/customer.entity.js';
import type { CustomerName } from './value-objects/customer-name.vo.js';
import type { PhoneNumber } from './value-objects/phone-number.vo.js';

// Puerto de repositorio: pertenece al dominio; la implementación vive en infrastructure/persistence.
export interface CustomersRepository {
  // Una sola escritura e idempotente: si el teléfono no existe crea la clienta; si existe la devuelve,
  // conserva su nombre y lo completa solo si faltaba.
  register(phone: PhoneNumber, name: CustomerName | null): Promise<Customer>;
  findById(id: string): Promise<Customer | null>;
}

export const CUSTOMERS_REPOSITORY = Symbol('CustomersRepository');
