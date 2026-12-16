import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  CUSTOMERS_REPOSITORY,
  type CustomersRepository,
} from '../../domain/customers.repository.port.js';
import type { CustomerView } from '../dtos/customer.dtos.js';

@Injectable()
export class FindCustomerUseCase implements UseCase<string, CustomerView | null> {
  constructor(@Inject(CUSTOMERS_REPOSITORY) private readonly customers: CustomersRepository) {}

  async execute(id: string): Promise<CustomerView | null> {
    const customer = await this.customers.findById(id);
    if (!customer) return null;
    return { id: customer.id, phone: customer.phone.value, name: customer.name?.value ?? null };
  }
}
