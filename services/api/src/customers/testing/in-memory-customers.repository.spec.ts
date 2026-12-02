import { customersRepositoryContract } from './customers-repository.contract.js';
import { InMemoryCustomersRepository } from './in-memory-customers.repository.js';

customersRepositoryContract('fake en memoria', () => new InMemoryCustomersRepository());
