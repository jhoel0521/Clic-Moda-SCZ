import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { CATALOG_PRICING } from './application/ports/catalog-pricing.port.js';
import { ORDER_RESERVATIONS } from './application/ports/order-reservations.port.js';
import { CARTS_REPOSITORY } from './domain/carts.repository.port.js';
import { ORDERS_REPOSITORY } from './domain/orders.repository.port.js';
import { InventoryOrderReservationsAdapter } from './infrastructure/inventory/inventory-order-reservations.adapter.js';
import { SqlCatalogPricing } from './infrastructure/persistence/sql-catalog-pricing.js';
import { TypeOrmCartsRepository } from './infrastructure/persistence/typeorm-carts.repository.js';
import { TypeOrmOrdersRepository } from './infrastructure/persistence/typeorm-orders.repository.js';

// Raíz de composición del contexto de pedidos: enlaza cada puerto con su implementación.
@Module({
  imports: [InventoryModule],
  providers: [
    { provide: CARTS_REPOSITORY, useClass: TypeOrmCartsRepository },
    { provide: ORDERS_REPOSITORY, useClass: TypeOrmOrdersRepository },
    { provide: CATALOG_PRICING, useClass: SqlCatalogPricing },
    { provide: ORDER_RESERVATIONS, useClass: InventoryOrderReservationsAdapter },
  ],
})
export class OrdersModule {}
