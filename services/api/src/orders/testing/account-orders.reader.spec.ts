import { accountOrdersReaderContract } from './account-orders.reader.contract.js';
import { InMemoryAccountOrdersReader } from './in-memory-account-orders.reader.js';

accountOrdersReaderContract('fake en memoria', () => {
  const reader = new InMemoryAccountOrdersReader();
  return {
    reader,
    seedAccount: async () => reader.seedAccount(),
    seed: async (spec) => reader.seed(spec),
  };
});
