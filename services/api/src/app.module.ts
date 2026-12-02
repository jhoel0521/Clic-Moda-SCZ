import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { CatalogModule } from './catalog/catalog.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { MediaModule } from './media/media.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { HealthModule } from './health/infrastructure/http/health.module.js';
import { IdentityModule } from './identity/identity.module.js';
import { envSchema } from './shared/infrastructure/config/env.schema.js';
import { EventsModule } from './shared/infrastructure/events/events.module.js';
import { DatabaseModule } from './shared/infrastructure/database/database.module.js';
import { DomainErrorFilter } from './shared/infrastructure/http/domain-error.filter.js';
import { ThrottlingModule } from './shared/infrastructure/http/throttling.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    DatabaseModule,
    EventsModule,
    ThrottlingModule,
    IdentityModule,
    CatalogModule,
    InventoryModule,
    CustomersModule,
    OrdersModule,
    MediaModule,
    SettingsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: DomainErrorFilter },
    // Aplica el esquema Zod declarado en @Body({ schema }) / @Param({ schema }) de toda la API.
    { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe({ transform: true }) },
  ],
})
export class AppModule {}
