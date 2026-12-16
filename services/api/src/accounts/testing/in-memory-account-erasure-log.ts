import type { AccountErasureLog } from '../application/ports/account-erasure-log.port.js';

// Fake en memoria del registro de borrados: lo cubre el mismo contrato que el archivo.
export class InMemoryAccountErasureLog implements AccountErasureLog {
  private entries: { at: Date; id: string }[] = [];

  async record(accountId: string, at: Date): Promise<void> {
    this.entries.push({ at, id: accountId });
  }

  async since(date: Date): Promise<string[]> {
    const ids = this.entries.filter((entry) => entry.at >= date).map((entry) => entry.id);
    return [...new Set(ids)];
  }

  async prune(before: Date): Promise<void> {
    this.entries = this.entries.filter((entry) => entry.at >= before);
  }
}
