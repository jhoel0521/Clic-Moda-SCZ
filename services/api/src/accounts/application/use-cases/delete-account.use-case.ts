import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  CUSTOMER_ACCOUNTS_REPOSITORY,
  type CustomerAccountsRepository,
} from '../../domain/customer-accounts.repository.port.js';
import { AccountNotFoundError } from '../../domain/errors/account.errors.js';
import { ACCOUNT_ERASURE_LOG, type AccountErasureLog } from '../ports/account-erasure-log.port.js';

export interface DeleteAccountCommand {
  accountId: string;
  // Volver a aplicar un borrado ya anotado (después de restaurar una copia): no anota otra vez y una
  // cuenta que no existe se salta.
  reapply?: boolean;
}

// Borra una cuenta (a pedido del Gerente o por plazo): sus sesiones, enlaces, lista y carrito caen con ella y
// sus pedidos quedan sin cuenta (lo hace el repositorio en una transacción). Antes anota fecha e id fuera de
// la base (D11): si anotar falla, no se borra. Devuelve `true` si borró y `false` si ya no existía (solo con
// `reapply`; sin él, lanza AccountNotFoundError).
@Injectable()
export class DeleteAccountUseCase implements UseCase<DeleteAccountCommand, boolean> {
  constructor(
    @Inject(CUSTOMER_ACCOUNTS_REPOSITORY) private readonly accounts: CustomerAccountsRepository,
    @Inject(ACCOUNT_ERASURE_LOG) private readonly erasures: AccountErasureLog,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(input: DeleteAccountCommand): Promise<boolean> {
    if (!input.reapply) await this.erasures.record(input.accountId, this.clock.now());
    const deleted = await this.accounts.delete(input.accountId);
    if (!deleted && !input.reapply) throw new AccountNotFoundError();
    return deleted;
  }
}
