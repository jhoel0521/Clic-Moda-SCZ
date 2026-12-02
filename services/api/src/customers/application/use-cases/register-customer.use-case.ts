import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  CUSTOMERS_REPOSITORY,
  type CustomersRepository,
} from '../../domain/customers.repository.port.js';
import { CustomerName } from '../../domain/value-objects/customer-name.vo.js';
import { PhoneNumber } from '../../domain/value-objects/phone-number.vo.js';
import type { RegisterCustomerCommand, RegisterCustomerResult } from '../dtos/customer.dtos.js';

// Registra a la clienta por su teléfono o la encuentra si ya existe (idempotente, D10).
@Injectable()
export class RegisterCustomerUseCase implements UseCase<
  RegisterCustomerCommand,
  RegisterCustomerResult
> {
  constructor(@Inject(CUSTOMERS_REPOSITORY) private readonly customers: CustomersRepository) {}

  async execute(command: RegisterCustomerCommand): Promise<RegisterCustomerResult> {
    const phone = PhoneNumber.of(command.phone);
    const name = command.name === null ? null : CustomerName.of(command.name);
    const customer = await this.customers.register(phone, name);
    return {
      customerId: customer.id,
      phone: customer.phone.value,
      name: customer.name?.value ?? null,
    };
  }
}
