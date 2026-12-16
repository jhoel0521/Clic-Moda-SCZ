import { Inject, Injectable } from '@nestjs/common';
import { DeleteAccountUseCase } from '../../../accounts/application/use-cases/delete-account.use-case.js';
import {
  ACCOUNT_ERASURE_LOG,
  type AccountErasureLog,
} from '../../../accounts/application/ports/account-erasure-log.port.js';
import { AccountNotFoundError } from '../../../accounts/domain/errors/account.errors.js';
import type { AccountEraserPort } from '../../application/ports/account-eraser.port.js';

// Borra cuentas por plazo con el mismo caso de uso que el borrado a pedido, que anota el id antes de borrar (D4, D11).
@Injectable()
export class AccountsEraserAdapter implements AccountEraserPort {
  constructor(
    private readonly deleteAccount: DeleteAccountUseCase,
    @Inject(ACCOUNT_ERASURE_LOG) private readonly erasureLog: AccountErasureLog
  ) {}

  // `true` si borró; `false` si la cuenta ya no existía. Cualquier otro error sube.
  async erase(accountId: string): Promise<boolean> {
    try {
      await this.deleteAccount.execute({ accountId });
      return true;
    } catch (error) {
      if (error instanceof AccountNotFoundError) return false;
      throw error;
    }
  }

  prune(before: Date): Promise<void> {
    return this.erasureLog.prune(before);
  }
}
