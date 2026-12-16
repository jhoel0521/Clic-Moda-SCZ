import { AuthenticationRegistry, type SessionRecord } from '@nestjs/authentication';
import { Inject, Injectable } from '@nestjs/common';
import {
  type CustomerPrincipal,
  CustomerSessionProvider,
} from '../../../shared/infrastructure/auth/customer-session.js';
import {
  CUSTOMER_ACCOUNTS_REPOSITORY,
  type CustomerAccountsRepository,
} from '../../domain/customer-accounts.repository.port.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Proveedor de la sesión de clienta (orden 1, después del personal). La base solo lee la cookie en
// rutas marcadas con @CustomerRoute; aquí se comprueba que la cuenta siga existiendo.
@Injectable()
export class CustomerSessionAuth extends CustomerSessionProvider {
  constructor(
    @Inject(CUSTOMER_ACCOUNTS_REPOSITORY) private readonly accounts: CustomerAccountsRepository,
    registry: AuthenticationRegistry
  ) {
    super();
    registry.registerProvider(this, { order: 1 });
  }

  protected async validate(session: SessionRecord): Promise<CustomerPrincipal | null> {
    if (!UUID.test(session.userId)) return null;
    const account = await this.accounts.findById(session.userId);
    return account ? { id: account.id, kind: 'customer' } : null;
  }
}
