import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../../../identity/infrastructure/http/roles.decorator.js';
import type { CustomerSearchPage } from '../../domain/customer-search.reader.port.js';
import { SearchCustomersUseCase } from '../../application/use-cases/search-customers.use-case.js';
import { type CustomersQueryDto, customersQuerySchema } from './customers.dto.js';

// Búsqueda de clientas para el panel: Gerente y Atención. Despacho recibe 403.
@Roles('GERENTE', 'ATENCION')
@Controller('customers')
export class CustomersController {
  constructor(private readonly search: SearchCustomersUseCase) {}

  @Get()
  customers(
    @Query({ schema: customersQuerySchema }) query: CustomersQueryDto
  ): Promise<CustomerSearchPage> {
    return this.search.execute({ q: query.q, page: query.page ?? 1 });
  }
}
