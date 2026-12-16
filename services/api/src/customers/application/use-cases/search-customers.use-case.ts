import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  CUSTOMER_SEARCH_READER,
  type CustomerSearchPage,
  type CustomerSearchReader,
  parseCustomerQuery,
} from '../../domain/customer-search.reader.port.js';

export interface SearchCustomersQuery {
  readonly q?: string;
  readonly page: number;
}

// Busca clientas por nombre o por dígitos de su WhatsApp, 20 por página (D5).
@Injectable()
export class SearchCustomersUseCase implements UseCase<SearchCustomersQuery, CustomerSearchPage> {
  constructor(@Inject(CUSTOMER_SEARCH_READER) private readonly reader: CustomerSearchReader) {}

  execute(query: SearchCustomersQuery): Promise<CustomerSearchPage> {
    return this.reader.search(parseCustomerQuery(query.q), query.page);
  }
}
