import { Module } from '@nestjs/common';
import { FindCustomerUseCase } from './application/use-cases/find-customer.use-case.js';
import { RegisterCustomerUseCase } from './application/use-cases/register-customer.use-case.js';
import { CUSTOMERS_REPOSITORY } from './domain/customers.repository.port.js';
import { TypeOrmCustomersRepository } from './infrastructure/persistence/typeorm-customers.repository.js';

// Raíz de composición del contexto: enlaza el puerto con su implementación. No tiene ruta HTTP.
@Module({
  providers: [
    { provide: CUSTOMERS_REPOSITORY, useClass: TypeOrmCustomersRepository },
    RegisterCustomerUseCase,
    FindCustomerUseCase,
  ],
  exports: [RegisterCustomerUseCase, FindCustomerUseCase],
})
export class CustomersModule {}
