import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CustomersModule } from '../customers/customers.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { ClockModule } from '../shared/infrastructure/clock/clock.module.js';
import type { Env } from '../shared/infrastructure/config/env.schema.js';
import { CATALOG_PRICING } from './application/ports/catalog-pricing.port.js';
import { CUSTOMER_DIRECTORY } from './application/ports/customer-directory.port.js';
import { ORDER_RESERVATIONS } from './application/ports/order-reservations.port.js';
import { ORDER_SETTINGS, type OrderSettings } from './application/ports/order-settings.js';
import { SETTLE_WAITER } from './application/ports/settle-waiter.port.js';
import { CARTS_REPOSITORY } from './domain/carts.repository.port.js';
import { ORDERS_REPOSITORY } from './domain/orders.repository.port.js';
import { CustomersDirectoryAdapter } from './infrastructure/customers/customers-directory.adapter.js';
import { InventoryOrderReservationsAdapter } from './infrastructure/inventory/inventory-order-reservations.adapter.js';
import { SqlCatalogPricing } from './infrastructure/persistence/sql-catalog-pricing.js';
import { TypeOrmCartsRepository } from './infrastructure/persistence/typeorm-carts.repository.js';
import { TypeOrmOrdersRepository } from './infrastructure/persistence/typeorm-orders.repository.js';
import { PollingSettleWaiter } from './infrastructure/settle/polling-settle-waiter.js';

// Los valores de la aplicación de pedidos (D12). `settlePollMs` es fijo: no es variable de entorno.
const orderSettings = (config: ConfigService<Env, true>): OrderSettings => ({
  maxPairsPerCustomer: config.get('ORDER_MAX_PAIRS_PER_CUSTOMER', { infer: true }),
  settleWaitMs: config.get('ORDER_SETTLE_WAIT_MS', { infer: true }),
  settlePollMs: 100,
  reservingTimeoutSeconds: config.get('ORDER_RESERVING_TIMEOUT_SECONDS', { infer: true }),
  cartMaxLines: config.get('CART_MAX_LINES', { infer: true }),
  cartMaxUnits: config.get('CART_MAX_UNITS', { infer: true }),
  cartTtlSeconds: config.get('CART_TTL_SECONDS', { infer: true }),
});

// Raíz de composición del contexto de pedidos: enlaza cada puerto con su implementación.
@Module({
  imports: [InventoryModule, CustomersModule, ClockModule],
  providers: [
    { provide: CARTS_REPOSITORY, useClass: TypeOrmCartsRepository },
    { provide: ORDERS_REPOSITORY, useClass: TypeOrmOrdersRepository },
    { provide: CATALOG_PRICING, useClass: SqlCatalogPricing },
    { provide: ORDER_RESERVATIONS, useClass: InventoryOrderReservationsAdapter },
    { provide: CUSTOMER_DIRECTORY, useClass: CustomersDirectoryAdapter },
    { provide: ORDER_SETTINGS, inject: [ConfigService], useFactory: orderSettings },
    { provide: SETTLE_WAITER, useClass: PollingSettleWaiter },
  ],
})
export class OrdersModule {}
