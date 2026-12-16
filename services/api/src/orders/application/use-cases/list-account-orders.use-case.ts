import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import {
  ACCOUNT_ORDERS_READER,
  type AccountOrdersReader,
} from '../../domain/account-orders.reader.port.js';
import type {
  AccountOrdersPageResult,
  ListAccountOrdersQuery,
} from '../dtos/account-order.dtos.js';
import { publicOrderFrom } from '../support/public-order.js';
import { DescribeOrderLinesUseCase } from './describe-order-lines.use-case.js';

export const ACCOUNT_ORDERS_PAGE_SIZE = 20;
export const MAX_ACCOUNT_ORDERS_PAGE = 1000;

const PAGE_MESSAGE = `La página debe ser un entero de 1 a ${String(MAX_ACCOUNT_ORDERS_PAGE)}`;

function parsePage(raw: string | null): number {
  if (raw === null) return 1;
  const page = /^\d+$/.test(raw) ? Number(raw) : 0;
  if (page >= 1 && page <= MAX_ACCOUNT_ORDERS_PAGE) return page;
  throw new FieldValidationError([{ field: 'page', message: PAGE_MESSAGE }]);
}

// El historial de la cuenta (D11): valida la página, lee dos consultas fijas y describe las líneas de
// toda la página con una sola llamada. Devuelve la vista pública, sin teléfono ni nombres.
@Injectable()
export class ListAccountOrdersUseCase implements UseCase<
  ListAccountOrdersQuery,
  AccountOrdersPageResult
> {
  constructor(
    @Inject(ACCOUNT_ORDERS_READER) private readonly reader: AccountOrdersReader,
    private readonly describeLines: DescribeOrderLinesUseCase
  ) {}

  async execute(query: ListAccountOrdersQuery): Promise<AccountOrdersPageResult> {
    const page = parsePage(query.page);
    const { total, rows } = await this.reader.page(query.accountId, page, ACCOUNT_ORDERS_PAGE_SIZE);
    const described = await this.describeLines.execute(rows.flatMap((row) => row.lines));
    return { items: rows.map((row) => publicOrderFrom(row, described)), total, page };
  }
}
