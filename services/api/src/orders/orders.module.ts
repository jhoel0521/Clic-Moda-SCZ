import { Module } from '@nestjs/common';
import { CARTS_REPOSITORY } from './domain/carts.repository.port.js';
import { ORDERS_REPOSITORY } from './domain/orders.repository.port.js';
import { TypeOrmCartsRepository } from './infrastructure/persistence/typeorm-carts.repository.js';
import { TypeOrmOrdersRepository } from './infrastructure/persistence/typeorm-orders.repository.js';

// Raíz de composición del contexto de pedidos: enlaza cada puerto con su implementación.
@Module({
  providers: [
    { provide: CARTS_REPOSITORY, useClass: TypeOrmCartsRepository },
    { provide: ORDERS_REPOSITORY, useClass: TypeOrmOrdersRepository },
  ],
})
export class OrdersModule {}
