import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  COLLECTION_HOLD_SETTINGS,
  RESERVATION_SETTINGS,
  STOCK_COMMAND_PROCESSING,
  STOCK_QUERY,
  VARIANT_LOOKUP,
} from './application/ports/inventory.ports.js';
import { CreateMovementTypeUseCase } from './application/use-cases/create-movement-type.use-case.js';
import {
  ListEventDeliveriesInReviewUseCase,
  RetryEventDeliveryUseCase,
} from './application/use-cases/review-event-deliveries.use-cases.js';
import {
  ExtendReservationsForAttachmentUseCase,
  HoldReservationsForCollectionUseCase,
  ReleaseCollectionHoldUseCase,
} from './application/use-cases/collection-hold.use-cases.js';
import { BlockHolderSalesUseCase } from './application/use-cases/block-holder-sales.use-case.js';
import { ReleaseHolderReservationsUseCase } from './application/use-cases/release-holder-reservations.use-case.js';
import { EnqueueOrderReturnUseCase } from './application/use-cases/enqueue-order-return.use-case.js';
import { EnqueueReservationCommandUseCase } from './application/use-cases/enqueue-reservation-command.use-case.js';
import { EnqueueStockCommandUseCase } from './application/use-cases/enqueue-stock-command.use-case.js';
import { FreezeHolderReservationsUseCase } from './application/use-cases/freeze-holder-reservations.use-case.js';
import { GetInventorySummaryUseCase } from './application/use-cases/get-inventory-summary.use-case.js';
import { GetQueueStatusUseCase } from './application/use-cases/get-queue-status.use-case.js';
import { GetStockCommandUseCase } from './application/use-cases/get-stock-command.use-case.js';
import { ListHolderReservationsUseCase } from './application/use-cases/list-holder-reservations.use-case.js';
import { ListLowStockUseCase } from './application/use-cases/list-low-stock.use-case.js';
import { ListMovementTypesUseCase } from './application/use-cases/list-movement-types.use-case.js';
import { ListMovementsUseCase } from './application/use-cases/list-movements.use-case.js';
import { ListStockUseCase } from './application/use-cases/list-stock.use-case.js';
import { ProcessNextStockCommandUseCase } from './application/use-cases/process-next-stock-command.use-case.js';
import { RenameMovementTypeUseCase } from './application/use-cases/rename-movement-type.use-case.js';
import { SetMovementTypeActiveUseCase } from './application/use-cases/set-movement-type-active.use-case.js';
import { SweepDueReservationsUseCase } from './application/use-cases/sweep-due-reservations.use-case.js';
import { UpdateStockSettingsUseCase } from './application/use-cases/update-stock-settings.use-case.js';
import { MOVEMENT_TYPES_REPOSITORY } from './domain/movement-types.repository.port.js';
import { RESERVATION_COMMANDS_REPOSITORY } from './domain/reservation-commands.repository.port.js';
import { STOCK_COMMANDS_REPOSITORY } from './domain/stock-commands.repository.port.js';
import { STOCK_LEVELS_REPOSITORY } from './domain/stock-levels.repository.port.js';
import { STOCK_RESERVATIONS_REPOSITORY } from './domain/stock-reservations.repository.port.js';
import type { Env } from '../shared/infrastructure/config/env.schema.js';
import { ClockModule } from '../shared/infrastructure/clock/clock.module.js';
import { EventDeliveriesController } from './infrastructure/http/event-deliveries.controller.js';
import { InventoryCommandsController } from './infrastructure/http/inventory.controller.js';
import { MovementTypesController } from './infrastructure/http/movement-types.controller.js';
import { OrderEventsSubscriber } from './infrastructure/events/order-events.subscriber.js';
import { StockController } from './infrastructure/http/stock.controller.js';
import { SqlVariantLookup } from './infrastructure/persistence/sql-variant-lookup.js';
import { TypeOrmMovementTypesRepository } from './infrastructure/persistence/typeorm-movement-types.repository.js';
import { ReservationCommandHandler } from './infrastructure/persistence/reservation-command.handler.js';
import { TypeOrmReservationCommandsRepository } from './infrastructure/persistence/typeorm-reservation-commands.repository.js';
import { TypeOrmStockCommandsRepository } from './infrastructure/persistence/typeorm-stock-commands.repository.js';
import { TypeOrmStockLevelsRepository } from './infrastructure/persistence/typeorm-stock-levels.repository.js';
import { TypeOrmStockReservationsRepository } from './infrastructure/persistence/typeorm-stock-reservations.repository.js';
import { TypeOrmStockProcessingAdapter } from './infrastructure/persistence/typeorm-stock-processing.adapter.js';
import { TypeOrmStockQueries } from './infrastructure/persistence/typeorm-stock-queries.js';
import { StockCommandProcessor } from './infrastructure/queue/stock-command-processor.js';
import { ReservationSweeper } from './infrastructure/queue/reservation-sweeper.js';

const USE_CASES = [
  GetInventorySummaryUseCase,
  EnqueueStockCommandUseCase,
  ProcessNextStockCommandUseCase,
  GetStockCommandUseCase,
  GetQueueStatusUseCase,
  UpdateStockSettingsUseCase,
  ListStockUseCase,
  ListLowStockUseCase,
  ListMovementsUseCase,
  ListMovementTypesUseCase,
  CreateMovementTypeUseCase,
  RenameMovementTypeUseCase,
  SetMovementTypeActiveUseCase,
  ListEventDeliveriesInReviewUseCase,
  RetryEventDeliveryUseCase,
  FreezeHolderReservationsUseCase,
  ListHolderReservationsUseCase,
  BlockHolderSalesUseCase,
  ReleaseHolderReservationsUseCase,
  HoldReservationsForCollectionUseCase,
  ReleaseCollectionHoldUseCase,
  ExtendReservationsForAttachmentUseCase,
];

// Raíz de composición del contexto: enlaza cada puerto con su implementación.
@Module({
  imports: [ClockModule],
  controllers: [
    InventoryCommandsController,
    StockController,
    MovementTypesController,
    EventDeliveriesController,
  ],
  providers: [
    { provide: STOCK_COMMANDS_REPOSITORY, useClass: TypeOrmStockCommandsRepository },
    { provide: RESERVATION_COMMANDS_REPOSITORY, useClass: TypeOrmReservationCommandsRepository },
    { provide: MOVEMENT_TYPES_REPOSITORY, useClass: TypeOrmMovementTypesRepository },
    { provide: STOCK_LEVELS_REPOSITORY, useClass: TypeOrmStockLevelsRepository },
    { provide: STOCK_RESERVATIONS_REPOSITORY, useClass: TypeOrmStockReservationsRepository },
    { provide: STOCK_COMMAND_PROCESSING, useClass: TypeOrmStockProcessingAdapter },
    { provide: STOCK_QUERY, useClass: TypeOrmStockQueries },
    { provide: VARIANT_LOOKUP, useClass: SqlVariantLookup },
    {
      provide: RESERVATION_SETTINGS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        ttlSeconds: config.get('RESERVATION_TTL_SECONDS', { infer: true }),
      }),
    },
    {
      provide: COLLECTION_HOLD_SETTINGS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        capSeconds: config.get('COLLECTION_HOLD_MAX_SECONDS', { infer: true }),
        ttlSeconds: config.get('RESERVATION_TTL_SECONDS', { infer: true }),
        extensionSeconds: config.get('ATTACHMENT_EXTENSION_SECONDS', { infer: true }),
      }),
    },
    ReservationCommandHandler,
    EnqueueReservationCommandUseCase,
    EnqueueOrderReturnUseCase,
    SweepDueReservationsUseCase,
    StockCommandProcessor,
    ReservationSweeper,
    OrderEventsSubscriber,
    ...USE_CASES,
  ],
  exports: [
    ...USE_CASES,
    STOCK_COMMANDS_REPOSITORY,
    MOVEMENT_TYPES_REPOSITORY,
    STOCK_LEVELS_REPOSITORY,
    STOCK_COMMAND_PROCESSING,
    STOCK_QUERY,
    VARIANT_LOOKUP,
    ClockModule,
  ],
})
export class InventoryModule {}
