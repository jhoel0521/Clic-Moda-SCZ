import { customersRepositoryContract } from './customers-repository.contract.js';
import { InMemoryCustomersRepository } from './in-memory-customers.repository.js';

// El reloj del fake sale de `Date.now()` más lo que la prueba adelanta: sigue a los relojes falsos de vitest.
customersRepositoryContract('fake en memoria', () => {
  let offset = 0;
  const repo = new InMemoryCustomersRepository(() => new Date(Date.now() + offset));
  return {
    repo,
    readSeenAt: async (id) => repo.seenAtOf(id) as Date,
    advance: async (ms) => {
      offset += ms;
    },
  };
});
