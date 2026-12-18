import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { AccountsModule } from './accounts/accounts.module.js';
import { AgentModule } from './agent/agent.module.js';
import { AgentConversationResponder } from './agent/infrastructure/conversations/agent-conversation.responder.js';
import { AuthenticationRootModule } from './authentication/authentication-root.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { ConversationsModule } from './conversations/conversations.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { MediaModule } from './media/media.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { PrivacyModule } from './privacy/privacy.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { HealthModule } from './health/infrastructure/http/health.module.js';
import { IdentityModule } from './identity/identity.module.js';
import { envSchema } from './shared/infrastructure/config/env.schema.js';
import { EventsModule } from './shared/infrastructure/events/events.module.js';
import { DatabaseModule } from './shared/infrastructure/database/database.module.js';
import { LiveModule } from './shared/infrastructure/live/live.module.js';
import { DomainErrorFilter } from './shared/infrastructure/http/domain-error.filter.js';
import { ThrottlingModule } from './shared/infrastructure/http/throttling.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    DatabaseModule,
    EventsModule,
    LiveModule,
    ThrottlingModule,
    AuthenticationRootModule,
    IdentityModule,
    AccountsModule,
    CatalogModule,
    InventoryModule,
    CustomersModule,
    OrdersModule,
    ConversationsModule.forRoot({ imports: [AgentModule], responder: AgentConversationResponder }),
    PrivacyModule,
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
