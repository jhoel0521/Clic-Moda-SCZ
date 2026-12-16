import type { AccountEraserPort } from '../application/ports/account-eraser.port.js';

// Las cuentas que comparten el fake del repositorio (que las lista) y el fake del borrado (que las quita):
// si cada uno tuviera las suyas, una cuenta borrada seguiría saliendo en la lista.
export class AccountBook {
  readonly accounts = new Map<string, { lastSignInAt: Date }>();
}

export class FakeAccountEraser implements AccountEraserPort {
  pruned: Date[] = [];

  constructor(private readonly book: AccountBook = new AccountBook()) {}

  async erase(accountId: string): Promise<boolean> {
    return this.book.accounts.delete(accountId);
  }

  async prune(before: Date): Promise<void> {
    this.pruned.push(before);
  }
}
