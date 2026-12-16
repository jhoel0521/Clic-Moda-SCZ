import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { ResetTokensPort } from '../../application/ports/reset-tokens.port.js';

// 256 bits al azar en base64url (43 caracteres); solo se guarda su SHA-256.
@Injectable()
export class RandomResetTokens implements ResetTokensPort {
  generate(): { token: string; hash: string } {
    const token = randomBytes(32).toString('base64url');
    return { token, hash: this.hash(token) };
  }

  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
