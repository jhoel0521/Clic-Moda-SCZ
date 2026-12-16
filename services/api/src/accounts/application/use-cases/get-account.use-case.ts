import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  CUSTOMER_ACCOUNTS_REPOSITORY,
  type CustomerAccountsRepository,
} from '../../domain/customer-accounts.repository.port.js';
import { AccountNotFoundError } from '../../domain/errors/account.errors.js';
import { type AccountResult, toAccountResult } from '../dtos/account.dtos.js';

@Injectable()
export class GetAccountUseCase implements UseCase<{ accountId: string }, AccountResult> {
  constructor(
    @Inject(CUSTOMER_ACCOUNTS_REPOSITORY) private readonly accounts: CustomerAccountsRepository
  ) {}

  async execute(input: { accountId: string }): Promise<AccountResult> {
    const account = await this.accounts.findById(input.accountId);
    if (!account) throw new AccountNotFoundError();
    return toAccountResult(account);
  }
}
