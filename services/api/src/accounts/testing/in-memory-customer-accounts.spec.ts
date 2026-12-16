import { customerAccountsContract } from './customer-accounts.contract.js';
import { InMemoryCustomerAccounts } from './in-memory-customer-accounts.js';

customerAccountsContract('fake en memoria', () => {
  const repo = new InMemoryCustomerAccounts();
  return {
    repo,
    seedSession: async (id) => repo.seedSession(id),
    seedReset: async (id) => repo.seedReset(id),
    sessionCount: async (id) => repo.sessionCount(id),
    unusedResetCount: async (id) => repo.unusedResetCount(id),
  };
});
