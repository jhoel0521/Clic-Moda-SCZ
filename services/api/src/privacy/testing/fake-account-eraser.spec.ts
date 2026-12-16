import { randomUUID } from 'node:crypto';
import { accountEraserContract } from './account-eraser.contract.js';
import { AccountBook, FakeAccountEraser } from './fake-account-eraser.js';

accountEraserContract('fake', () => {
  const book = new AccountBook();
  return {
    eraser: new FakeAccountEraser(book),
    seedAccount: async () => {
      const id = randomUUID();
      book.accounts.set(id, { lastSignInAt: new Date() });
      return id;
    },
    accountExists: async (id) => book.accounts.has(id),
  };
});
