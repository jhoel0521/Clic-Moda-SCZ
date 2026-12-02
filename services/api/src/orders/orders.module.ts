import { Module } from '@nestjs/common';
import { CATALOG_PRICING } from './application/ports/catalog-pricing.port.js';
import { CARTS_REPOSITORY } from './domain/carts.repository.port.js';
import { ORDERS_REPOSITORY } from './domain/orders.repository.port.js';
import { SqlCatalogPricing } from './infrastructure/persistence/sql-catalog-pricing.js';
import { TypeOrmCartsRepository } from './infrastructure/persistence/typeorm-carts.repository.js';
import { TypeOrmOrdersRepository } from './infrastructure/persistence/typeorm-orders.repository.js';

// Raíz de composición del contexto de pedidos: enlaza cada puerto con su implementación.
@Module({
  providers: [
    { provide: CARTS_REPOSITORY, useClass: TypeOrmCartsRepository },
    { provide: ORDERS_REPOSITORY, useClass: TypeOrmOrdersRepository },
    { provide: CATALOG_PRICING, useClass: SqlCatalogPricing },
  ],
})
export class OrdersModule {}
