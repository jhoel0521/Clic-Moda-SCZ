import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  CUSTOMER_ACCOUNTS_REPOSITORY,
  type CustomerAccountsRepository,
} from '../../domain/customer-accounts.repository.port.js';
import { normalizeEmail } from '../../domain/value-objects/account-email.vo.js';
import { type SearchAccountsResult, toStaffAccountResult } from '../dtos/account.dtos.js';
import { daysBefore, startOfLaPazDay } from '../support/la-paz-day.js';

export const SEARCH_LIMIT = 20;

// El equipo busca por correo (con `@`, normalizado) o por WhatsApp (tal cual). Suma cuántas cuentas
// se crearon hoy y en los últimos 7 días (hoy y los 6 anteriores) en la hora de Bolivia.
@Injectable()
export class SearchAccountsUseCase implements UseCase<{ q: string }, SearchAccountsResult> {
  constructor(
    @Inject(CUSTOMER_ACCOUNTS_REPOSITORY) private readonly accounts: CustomerAccountsRepository,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(input: { q: string }): Promise<SearchAccountsResult> {
    const q = input.q.includes('@') ? normalizeEmail(input.q) : input.q;
    const today = startOfLaPazDay(this.clock.now());
    const found = q.trim() ? await this.accounts.search(q, SEARCH_LIMIT) : [];
    return {
      items: found.map(toStaffAccountResult),
      newAccounts: {
        today: await this.accounts.countCreatedSince(today),
        last7Days: await this.accounts.countCreatedSince(daysBefore(today, 6)),
      },
    };
  }
}
