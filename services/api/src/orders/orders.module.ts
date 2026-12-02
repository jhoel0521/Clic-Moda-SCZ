import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { CATALOG_PRICING } from './application/ports/catalog-pricing.port.js';
import { CUSTOMER_DIRECTORY } from './application/ports/customer-directory.port.js';
import { ORDER_RESERVATIONS } from './application/ports/order-reservations.port.js';
import { CARTS_REPOSITORY } from './domain/carts.repository.port.js';
import { ORDERS_REPOSITORY } from './domain/orders.repository.port.js';
import { CustomersDirectoryAdapter } from './infrastructure/customers/customers-directory.adapter.js';
import { InventoryOrderReservationsAdapter } from './infrastructure/inventory/inventory-order-reservations.adapter.js';
import { SqlCatalogPricing } from './infrastructure/persistence/sql-catalog-pricing.js';
import { TypeOrmCartsRepository } from './infrastructure/persistence/typeorm-carts.repository.js';
import { TypeOrmOrdersRepository } from './infrastructure/persistence/typeorm-orders.repository.js';

// Raíz de composición del contexto de pedidos: enlaza cada puerto con su implementación.
@Module({
  imports: [InventoryModule, CustomersModule],
  providers: [
    { provide: CARTS_REPOSITORY, useClass: TypeOrmCartsRepository },
    { provide: ORDERS_REPOSITORY, useClass: TypeOrmOrdersRepository },
    { provide: CATALOG_PRICING, useClass: SqlCatalogPricing },
    { provide: ORDER_RESERVATIONS, useClass: InventoryOrderReservationsAdapter },
    { provide: CUSTOMER_DIRECTORY, useClass: CustomersDirectoryAdapter },
  ],
})
export class OrdersModule {}
