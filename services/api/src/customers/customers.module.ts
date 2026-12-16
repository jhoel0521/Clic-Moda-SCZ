import { Module } from '@nestjs/common';
import { FindCustomerUseCase } from './application/use-cases/find-customer.use-case.js';
import { RegisterCustomerUseCase } from './application/use-cases/register-customer.use-case.js';
import { SearchCustomersUseCase } from './application/use-cases/search-customers.use-case.js';
import { CUSTOMER_SEARCH_READER } from './domain/customer-search.reader.port.js';
import { CUSTOMERS_REPOSITORY } from './domain/customers.repository.port.js';
import { CustomersController } from './infrastructure/http/customers.controller.js';
import { SqlCustomerSearchReader } from './infrastructure/persistence/sql-customer-search.reader.js';
import { TypeOrmCustomersRepository } from './infrastructure/persistence/typeorm-customers.repository.js';

// Raíz de composición del contexto: enlaza los puertos con sus implementaciones. Su única ruta es la
// búsqueda de clientas del personal.
@Module({
  controllers: [CustomersController],
  providers: [
    { provide: CUSTOMERS_REPOSITORY, useClass: TypeOrmCustomersRepository },
    { provide: CUSTOMER_SEARCH_READER, useClass: SqlCustomerSearchReader },
    RegisterCustomerUseCase,
    FindCustomerUseCase,
    SearchCustomersUseCase,
  ],
  exports: [RegisterCustomerUseCase, FindCustomerUseCase],
})
export class CustomersModule {}
