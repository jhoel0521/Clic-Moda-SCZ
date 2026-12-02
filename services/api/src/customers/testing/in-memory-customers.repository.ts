import { randomUUID } from 'node:crypto';
import { Customer } from '../domain/entities/customer.entity.js';
import type { CustomersRepository } from '../domain/customers.repository.port.js';
import type { CustomerName } from '../domain/value-objects/customer-name.vo.js';
import type { PhoneNumber } from '../domain/value-objects/phone-number.vo.js';

// Fake en memoria del puerto: lo usan las pruebas de aplicación. El contrato garantiza que se
// comporta igual que la implementación con Postgres.
export class InMemoryCustomersRepository implements CustomersRepository {
  private readonly byPhone = new Map<string, Customer>();

  get size(): number {
    return this.byPhone.size;
  }

  async register(phone: PhoneNumber, name: CustomerName | null): Promise<Customer> {
    const existing = this.byPhone.get(phone.value);
    if (!existing) return this.create(phone, name);
    if (existing.name || !name) return existing;
    return this.save(Customer.restore({ ...this.props(existing), name, updatedAt: new Date() }));
  }

  async findById(id: string): Promise<Customer | null> {
    return [...this.byPhone.values()].find((customer) => customer.id === id) ?? null;
  }

  private create(phone: PhoneNumber, name: CustomerName | null): Customer {
    const now = new Date();
    const props = { id: randomUUID(), phone, name, createdAt: now, updatedAt: now };
    return this.save(Customer.restore(props));
  }

  private save(customer: Customer): Customer {
    this.byPhone.set(customer.phone.value, customer);
    return customer;
  }

  private props(customer: Customer) {
    const { id, phone, name, createdAt, updatedAt } = customer;
    return { id, phone, name, createdAt, updatedAt };
  }
}
