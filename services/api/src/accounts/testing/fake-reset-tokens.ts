import { createHash } from 'node:crypto';
import type { ResetTokensPort } from '../application/ports/reset-tokens.port.js';

// Fake con tokens previsibles (`token-1`, `token-2`…) y el mismo SHA-256 del adaptador.
export class FakeResetTokens implements ResetTokensPort {
  private sequence = 0;

  generate(): { token: string; hash: string } {
    const token = `token-${++this.sequence}`;
    return { token, hash: this.hash(token) };
  }

  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
