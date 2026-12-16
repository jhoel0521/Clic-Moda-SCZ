import { InMemoryPasswordResets } from './in-memory-password-resets.js';
import { passwordResetsContract } from './password-resets.contract.js';

passwordResetsContract('fake en memoria', () => {
  const repo = new InMemoryPasswordResets();
  return {
    repo,
    seedAccount: async (options) => repo.seedAccount(options?.withGoogle ?? false),
    seedSession: async (id) => repo.seedSession(id),
    passwordHashOf: async (id) => repo.passwordHashOf(id),
    googleSubjectOf: async (id) => repo.googleSubjectOf(id),
    sessionCount: async (id) => repo.sessionCount(id),
  };
});
