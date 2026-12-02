import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import {
  RESERVATION_SETTINGS,
  STOCK_COMMAND_PROCESSING,
  STOCK_QUERY,
  VARIANT_LOOKUP,
} from '../../src/inventory/application/ports/inventory.ports.js';
import { CreateMovementTypeUseCase } from '../../src/inventory/application/use-cases/create-movement-type.use-case.js';
import { EnqueueReservationCommandUseCase } from '../../src/inventory/application/use-cases/enqueue-reservation-command.use-case.js';
import { EnqueueStockCommandUseCase } from '../../src/inventory/application/use-cases/enqueue-stock-command.use-case.js';
import { FreezeHolderReservationsUseCase } from '../../src/inventory/application/use-cases/freeze-holder-reservations.use-case.js';
import { GetInventorySummaryUseCase } from '../../src/inventory/application/use-cases/get-inventory-summary.use-case.js';
import { GetQueueStatusUseCase } from '../../src/inventory/application/use-cases/get-queue-status.use-case.js';
import { GetStockCommandUseCase } from '../../src/inventory/application/use-cases/get-stock-command.use-case.js';
import { ListHolderReservationsUseCase } from '../../src/inventory/application/use-cases/list-holder-reservations.use-case.js';
import { ListLowStockUseCase } from '../../src/inventory/application/use-cases/list-low-stock.use-case.js';
import { ListMovementTypesUseCase } from '../../src/inventory/application/use-cases/list-movement-types.use-case.js';
import { ListMovementsUseCase } from '../../src/inventory/application/use-cases/list-movements.use-case.js';
import { ListStockUseCase } from '../../src/inventory/application/use-cases/list-stock.use-case.js';
import { ProcessNextStockCommandUseCase } from '../../src/inventory/application/use-cases/process-next-stock-command.use-case.js';
import { RenameMovementTypeUseCase } from '../../src/inventory/application/use-cases/rename-movement-type.use-case.js';
import {
  ListEventDeliveriesInReviewUseCase,
  RetryEventDeliveryUseCase,
} from '../../src/inventory/application/use-cases/review-event-deliveries.use-cases.js';
import { SetMovementTypeActiveUseCase } from '../../src/inventory/application/use-cases/set-movement-type-active.use-case.js';
import { SweepDueReservationsUseCase } from '../../src/inventory/application/use-cases/sweep-due-reservations.use-case.js';
import { UpdateStockSettingsUseCase } from '../../src/inventory/application/use-cases/update-stock-settings.use-case.js';
import { StockReservation } from '../../src/inventory/domain/entities/stock-reservation.entity.js';
import { MOVEMENT_TYPES_REPOSITORY } from '../../src/inventory/domain/movement-types.repository.port.js';
import { RESERVATION_COMMANDS_REPOSITORY } from '../../src/inventory/domain/reservation-commands.repository.port.js';
import { STOCK_COMMANDS_REPOSITORY } from '../../src/inventory/domain/stock-commands.repository.port.js';
import { STOCK_LEVELS_REPOSITORY } from '../../src/inventory/domain/stock-levels.repository.port.js';
import { STOCK_RESERVATIONS_REPOSITORY } from '../../src/inventory/domain/stock-reservations.repository.port.js';
import { ReservationId, VariantId } from '../../src/inventory/domain/value-objects/ids.vo.js';
import { HolderRef } from '../../src/inventory/domain/value-objects/reservation-values.js';
import { ReservationCommandHandler } from '../../src/inventory/infrastructure/persistence/reservation-command.handler.js';
import { ReservationSweeper } from '../../src/inventory/infrastructure/queue/reservation-sweeper.js';
import { InventoryModule } from '../../src/inventory/inventory.module.js';
import { ClockModule } from '../../src/shared/infrastructure/clock/clock.module.js';
import { SLEEP } from '../../src/shared/infrastructure/clock/sleep.js';
import { resetCatalog, startApp } from '../support/http.js';
import { stockedVariant } from '../support/work.js';
import { insertReservation } from './inventory-sql.js';

let app: INestApplication<App> | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

const exportsOf = (): unknown[] => Reflect.getMetadata('exports', InventoryModule) as unknown[];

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
];

const PORTS = [
  STOCK_COMMANDS_REPOSITORY,
  MOVEMENT_TYPES_REPOSITORY,
  STOCK_LEVELS_REPOSITORY,
  STOCK_COMMAND_PROCESSING,
  STOCK_QUERY,
  VARIANT_LOOKUP,
];

function settingsCases(): void {
  it('RESERVATION_SETTINGS toma los valores por defecto de la configuración', async () => {
    app = await startApp();
    expect(app.get(RESERVATION_SETTINGS)).toEqual({ ttlSeconds: 1800, confirmHoldSeconds: 900 });
  });

  it('RESERVATION_SETTINGS refleja el TTL que fija la prueba', async () => {
    const env = { RESERVATION_TTL_SECONDS: '6', ORDER_RESERVING_TIMEOUT_SECONDS: '5' };
    app = await startApp({ env });
    expect(app.get(RESERVATION_SETTINGS)).toMatchObject({ ttlSeconds: 6 });
  });
}

function providersCases(): void {
  it('app.get resuelve los puertos y los casos de uso de reservas y el barrido', async () => {
    app = await startApp();
    const tokens = [
      ...[RESERVATION_COMMANDS_REPOSITORY, STOCK_RESERVATIONS_REPOSITORY, SLEEP],
      ...[ReservationCommandHandler, EnqueueReservationCommandUseCase],
      ...[SweepDueReservationsUseCase, ReservationSweeper],
    ];
    for (const token of tokens) expect(app.get(token)).toBeDefined();
  });

  it('InventoryModule sigue exportando lo de antes y no exporta lo interno de reservas (D1)', () => {
    const exported = exportsOf();
    const orders = [FreezeHolderReservationsUseCase, ListHolderReservationsUseCase];
    for (const token of [...USE_CASES, ...PORTS, ...orders, ClockModule])
      expect(exported).toContain(token);
    const internal = [
      ...[RESERVATION_COMMANDS_REPOSITORY, STOCK_RESERVATIONS_REPOSITORY],
      ...[EnqueueReservationCommandUseCase, SweepDueReservationsUseCase],
    ];
    for (const token of internal) expect(exported).not.toContain(token);
  });
}

// Una reserva ACTIVE de 1 par cuyo vencimiento pasó hace casi un minuto.
async function seedOverdue(db: DataSource, variantId: string): Promise<StockReservation> {
  const input = {
    ...{ id: ReservationId.generate(), holderRef: HolderRef.of('pedido-vencido') },
    ...{ lineNo: 1, variantId: VariantId.of(variantId), units: 1 },
  };
  const row = StockReservation.activate(input, new Date(Date.now() - 60_000), 1);
  await insertReservation(db, row);
  return row;
}

const pendingExpires = async (db: DataSource, reservationId: string): Promise<number> => {
  const rows: unknown[] = await db.query(
    "SELECT 1 FROM stock_commands WHERE type = 'EXPIRE' AND status = 'PENDING' AND reservation_id = $1",
    [reservationId]
  );
  return rows.length;
};

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function sweeperCases(): void {
  it('con el barrido encendido encola el EXPIRE de una vencida en menos de 3 s', async () => {
    const env = { RESERVATION_SWEEPER: 'on', RESERVATION_SWEEP_MS: '100' };
    app = await startApp({ env });
    await resetCatalog(app);
    const db = app.get(DataSource);
    const row = await seedOverdue(db, await stockedVariant(app, 1));
    const deadline = Date.now() + 3000;
    let found = 0;
    while (found === 0 && Date.now() < deadline) {
      await pause(100);
      found = await pendingExpires(db, row.id.value);
    }
    expect(found).toBe(1);
  }, 10_000);
}

function shutdownCases(): void {
  it('cerrar la app no espera la pausa del barrido', async () => {
    const env = { RESERVATION_SWEEPER: 'on', RESERVATION_SWEEP_MS: '30000' };
    app = await startApp({ env });
    await resetCatalog(app);
    await pause(300);
    const started = Date.now();
    await app.close();
    app = undefined;

    expect(Date.now() - started).toBeLessThan(2000);
  });
}

describe('Cableado de inventario', () => {
  describe('configuración', settingsCases);
  describe('proveedores y exportaciones', providersCases);
  describe('barrido', sweeperCases);
  describe('cierre', shutdownCases);
});
