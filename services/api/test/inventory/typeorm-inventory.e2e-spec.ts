import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import {
  type ProcessingDeciders,
  STOCK_COMMAND_PROCESSING,
  STOCK_QUERY,
  VARIANT_LOOKUP,
} from '../../src/inventory/application/ports/inventory.ports.js';
import type { StockMovement } from '../../src/inventory/domain/entities/stock-movement.entity.js';
import { StockReservation } from '../../src/inventory/domain/entities/stock-reservation.entity.js';
import { ReservationCommand } from '../../src/inventory/domain/entities/reservation-command.entity.js';
import { RESERVATION_COMMANDS_REPOSITORY } from '../../src/inventory/domain/reservation-commands.repository.port.js';
import { STOCK_COMMANDS_REPOSITORY } from '../../src/inventory/domain/stock-commands.repository.port.js';
import { STOCK_RESERVATIONS_REPOSITORY } from '../../src/inventory/domain/stock-reservations.repository.port.js';
import {
  type ReservationRow,
  toReservation,
} from '../../src/inventory/infrastructure/persistence/inventory.rows.js';
import { MOVEMENT_TYPES_REPOSITORY } from '../../src/inventory/domain/movement-types.repository.port.js';
import { STOCK_LEVELS_REPOSITORY } from '../../src/inventory/domain/stock-levels.repository.port.js';
import { ReservationId, type VariantId } from '../../src/inventory/domain/value-objects/ids.vo.js';
import { HolderRef } from '../../src/inventory/domain/value-objects/reservation-values.js';
import { movementTypesRepositoryContract } from '../../src/inventory/testing/movement-types-repository.contract.js';
import { stockReservationsRepositoryContract } from '../../src/inventory/testing/stock-reservations-repository.contract.js';
import { reservationCommandsRepositoryContract } from '../../src/inventory/testing/reservation-commands-repository.contract.js';
import { movementTypesUpdateContract } from '../../src/inventory/testing/movement-types-update.contract.js';
import {
  reservationProcessingContract,
  stockCommandProcessingContract,
} from '../../src/inventory/testing/stock-command-processing.contract.js';
import { stockCommandsRepositoryContract } from '../../src/inventory/testing/stock-commands-repository.contract.js';
import { stockLevelsRepositoryContract } from '../../src/inventory/testing/stock-levels-repository.contract.js';
import {
  stockQueryContract,
  type VariantInfo,
} from '../../src/inventory/testing/stock-query.contract.js';
import { variantLookupContract } from '../../src/inventory/testing/variant-lookup.contract.js';
import { alwaysThrows, throwsFor } from '../../src/inventory/testing/test-deciders.js';
import { truncateAll } from '../support/db.js';
import {
  insertCommandRow,
  insertReservation,
  insertVariant,
  readEvents,
  readMovements,
} from './inventory-sql.js';

const T0 = new Date('2026-11-10T10:00:00Z');

interface Ctx {
  module: () => TestingModule;
  db: () => DataSource;
}

const variantFor = (ctx: Ctx, info: Partial<VariantInfo> = {}) =>
  insertVariant(ctx.db(), {
    sku: `SKU-${Math.random().toString(36).slice(2, 8)}`,
    productName: `Producto ${Math.random().toString(36).slice(2, 8)}`,
    ...info,
  });

// Las MISMAS suites que corren contra los fakes en memoria, ahora contra Postgres real.
function queueContracts(ctx: Ctx): void {
  stockCommandsRepositoryContract('TypeORM + Postgres', async () => {
    await truncateAll(ctx.db());
    return {
      commands: ctx.module().get(STOCK_COMMANDS_REPOSITORY),
      reservations: ctx.module().get(RESERVATION_COMMANDS_REPOSITORY),
      newVariant: () => variantFor(ctx),
    };
  });
  stockLevelsRepositoryContract('TypeORM + Postgres', async () => {
    await truncateAll(ctx.db());
    return { levels: ctx.module().get(STOCK_LEVELS_REPOSITORY), newVariant: () => variantFor(ctx) };
  });
}

function reservationQueueContracts(ctx: Ctx): void {
  reservationCommandsRepositoryContract('TypeORM + Postgres', async () => {
    await truncateAll(ctx.db());
    return {
      commands: ctx.module().get(RESERVATION_COMMANDS_REPOSITORY),
      movements: ctx.module().get(STOCK_COMMANDS_REPOSITORY),
      newVariant: () => variantFor(ctx),
      pendingOf: (id: VariantId) =>
        ctx.db().query(
          `SELECT type, idempotency_key AS key, quantity AS units FROM stock_commands
             WHERE variant_id = $1 AND status = 'PENDING' ORDER BY seq`,
          [id.value]
        ),
      rejectCommand: (key: string, reason: string, at: Date) =>
        rejectCommandRow(ctx, key, [reason, at]),
      stateOf: async (key: string) => {
        const sql = `SELECT status, reject_reason AS "rejectReason", attempts FROM stock_commands
                       WHERE idempotency_key = $1`;
        return (await ctx.db().query(sql, [key]))[0] ?? null;
      },
    };
  });
}

const reservationRow = async (ctx: Ctx, id: string) => {
  const rows: ReservationRow[] = await ctx
    .db()
    .query('SELECT * FROM stock_reservations WHERE id = $1', [id]);
  return rows[0] ? toReservation(rows[0]) : null;
};

const rejectCommandRow = async (ctx: Ctx, key: string, [reason, at]: [string, Date]) => {
  await ctx.db().query(
    `UPDATE stock_commands SET status = 'REJECTED', reject_reason = $2, resolved_at = $3
       WHERE idempotency_key = $1`,
    [key, reason, at]
  );
};

function reservationsContracts(ctx: Ctx): void {
  stockReservationsRepositoryContract('TypeORM + Postgres', async () => {
    await truncateAll(ctx.db());
    return {
      reservations: ctx.module().get(STOCK_RESERVATIONS_REPOSITORY),
      commands: ctx.module().get(RESERVATION_COMMANDS_REPOSITORY),
      newVariant: () => variantFor(ctx),
      seed: (reservation) => insertReservation(ctx.db(), reservation),
      rowOf: (id) => reservationRow(ctx, id),
      setExpiryState: async (id, attempts, retryAt) => {
        await ctx
          .db()
          .query(
            'UPDATE stock_reservations SET expire_attempts = $2, expire_retry_at = $3 WHERE id = $1',
            [id, attempts, retryAt]
          );
      },
      rejectCommand: (key, reason, at) => rejectCommandRow(ctx, key, [reason, at]),
    };
  });
}

// Inserta a mano un comando de reserva con titular y línea a elección (para probar los CHECK).
const insertReservationRow = (
  ctx: Ctx,
  variantId: VariantId,
  row: [string, string | null, string | null, number | null]
) =>
  ctx.db().query(
    `INSERT INTO stock_commands (id, variant_id, type, quantity, reason, operator, idempotency_key, request_hash,
       status, type_code, reservation_id, holder_ref, line_no)
     VALUES (gen_random_uuid(), $1, $2, 1, 'Prueba', 'system:orders', $3, repeat('a', 64), 'PENDING', $4, gen_random_uuid(), $5, $6)`,
    [variantId.value, row[0], `${row[0]}:${ReservationId.generate().value}`, row[1], row[2], row[3]]
  );

// Un RESERVE y un SELL de la misma variante, sin pasar por la cola.
const reserveAndSell = (variantId: VariantId): ReservationCommand[] => [
  ReservationCommand.reserve(
    {
      ...{ variantId, units: 1, reservationId: ReservationId.generate() },
      ...{ holderRef: HolderRef.of('pedido-1'), lineNo: 1 },
    },
    new Date()
  ),
  ReservationCommand.sell(
    {
      ...{ variantId, units: 1, reservationId: ReservationId.generate() },
      ...{ orderNumber: '7', confirmedBy: 'u-1' },
    },
    new Date()
  ),
];

function reservationHolderGuard(ctx: Ctx): void {
  describe('stock_commands: titular y línea de los comandos de reserva', () => {
    it('titular y línea solo en RESERVE', async () => {
      await truncateAll(ctx.db());
      const variantId = await variantFor(ctx);

      const reserve = insertReservationRow(ctx, variantId, ['RESERVE', null, null, null]);
      await expect(reserve).rejects.toThrow('CK_stock_commands_holder');
      const sell = insertReservationRow(ctx, variantId, ['SELL', 'SALE', 'pedido-1', 1]);
      await expect(sell).rejects.toThrow('CK_stock_commands_holder');
    });
  });
}

function reservationTypeCodeGuard(ctx: Ctx): void {
  describe('stock_commands: tipo de movimiento de los comandos de reserva', () => {
    it('RESERVE queda sin código y SELL con SALE', async () => {
      await truncateAll(ctx.db());
      const variantId = await variantFor(ctx);
      await ctx.module().get(RESERVATION_COMMANDS_REPOSITORY).enqueueAll(reserveAndSell(variantId));

      const rows: { type_code: string | null }[] = await ctx
        .db()
        .query('SELECT type_code FROM stock_commands ORDER BY seq');
      expect(rows.map((row) => row.type_code)).toEqual([null, 'SALE']);
    });
  });
}

function processingContracts(ctx: Ctx): void {
  stockCommandProcessingContract('TypeORM + Postgres', async () => {
    await truncateAll(ctx.db());
    return {
      commands: ctx.module().get(STOCK_COMMANDS_REPOSITORY),
      levels: ctx.module().get(STOCK_LEVELS_REPOSITORY),
      processing: ctx.module().get(STOCK_COMMAND_PROCESSING),
      newVariant: () => variantFor(ctx),
      movementsOf: (id: VariantId): Promise<StockMovement[]> => readMovements(ctx.db(), id),
      eventsOf: (id: VariantId) => readEvents(ctx.db(), id),
    };
  });
  variantLookupContract('SQL + Postgres', async () => {
    await truncateAll(ctx.db());
    return {
      port: ctx.module().get(VARIANT_LOOKUP),
      newVariant: (active: boolean) => variantFor(ctx, { active }),
    };
  });
}

const levelRow = async (ctx: Ctx, variantId: VariantId) => {
  const rows: { onHand: number; reserved: number }[] = await ctx
    .db()
    .query('SELECT on_hand AS "onHand", reserved FROM stock_levels WHERE variant_id = $1', [
      variantId.value,
    ]);
  return rows[0] ?? null;
};

const upsertLevel = async (ctx: Ctx, variantId: VariantId, [onHand, reserved]: number[]) => {
  await ctx.db().query(
    `INSERT INTO stock_levels (variant_id, on_hand, reserved) VALUES ($1, $2, $3)
     ON CONFLICT (variant_id) DO UPDATE SET on_hand = $2, reserved = $3`,
    [variantId.value, onHand, reserved]
  );
};

const eventsOfAggregate = (ctx: Ctx, id: string) =>
  ctx
    .db()
    .query('SELECT type, payload FROM domain_events WHERE aggregate_id = $1 ORDER BY seq', [id]);

const run = async (ctx: Ctx, sql: string, params: unknown[]): Promise<void> => {
  await ctx.db().query(sql, params);
};

const RESOLVE_COMMAND =
  "UPDATE stock_commands SET status = 'APPLIED', resolved_at = now() WHERE id = $1";

// Una función y un disparador que hacen fallar toda escritura en stock_reservations (como el caso
// del disparador de domain_events de inventory-api.e2e-spec.ts); devuelve la función que los borra.
async function breakReservations(ctx: Ctx): Promise<() => Promise<void>> {
  await run(
    ctx,
    `CREATE FUNCTION fail_reservation() RETURNS trigger AS $$
     BEGIN RAISE EXCEPTION 'reserva rechazada a propósito'; END; $$ LANGUAGE plpgsql`,
    []
  );
  await run(
    ctx,
    `CREATE TRIGGER tr_fail_reservation BEFORE INSERT OR UPDATE ON stock_reservations
     FOR EACH ROW EXECUTE FUNCTION fail_reservation()`,
    []
  );
  return async () => {
    await run(ctx, 'DROP TRIGGER tr_fail_reservation ON stock_reservations', []);
    await run(ctx, 'DROP FUNCTION fail_reservation()', []);
  };
}

function recordingFailsLog(ctx: Ctx): void {
  it('si registrar el agotamiento falla, el error queda en el registro', async () => {
    await truncateAll(ctx.db());
    const variantId = await variantFor(ctx);
    const reserve = ReservationCommand.reserve(
      {
        ...{ reservationId: ReservationId.generate(), variantId, units: 1 },
        ...{ holderRef: HolderRef.of('pedido-1'), lineNo: 1 },
      },
      T0
    );
    await ctx.module().get(RESERVATION_COMMANDS_REPOSITORY).enqueueAll([reserve]);
    const restore = await breakReservations(ctx);
    const spy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      await exhaustAt(ctx, throwsFor(variantId.value));
      expect(spy.mock.calls.some((call) => String(call[0]).includes(reserve.id.value))).toBe(true);
    } finally {
      spy.mockRestore();
      await restore();
    }
  });
}

function reservationProcessingContracts(ctx: Ctx): void {
  reservationProcessingContract('TypeORM + Postgres', async () => {
    await truncateAll(ctx.db());
    return {
      commands: ctx.module().get(STOCK_COMMANDS_REPOSITORY),
      levels: ctx.module().get(STOCK_LEVELS_REPOSITORY),
      processing: ctx.module().get(STOCK_COMMAND_PROCESSING),
      newVariant: () => variantFor(ctx),
      movementsOf: (id: VariantId): Promise<StockMovement[]> => readMovements(ctx.db(), id),
      eventsOf: (id: VariantId) => readEvents(ctx.db(), id),
      reservationCommands: ctx.module().get(RESERVATION_COMMANDS_REPOSITORY),
      seedReservation: (reservation) => insertReservation(ctx.db(), reservation),
      reservationOf: (id) => reservationRow(ctx, id),
      levelOf: (variantId) => levelRow(ctx, variantId),
      setLevel: (variantId, onHand, reserved) => upsertLevel(ctx, variantId, [onHand, reserved]),
      eventsOfAggregate: (id) => eventsOfAggregate(ctx, id),
      deactivateType: (code) =>
        run(ctx, 'UPDATE movement_types SET active = false WHERE code = $1', [code]),
      resolveCommand: (commandId) => run(ctx, RESOLVE_COMMAND, [commandId]),
      breakExhaustionRecording: () => breakReservations(ctx),
    };
  });
}

// Un EXPIRE de generación 2 de una reserva ACTIVE ya sembrada, encolado.
async function queuedExpire(ctx: Ctx): Promise<StockReservation> {
  const variantId = await variantFor(ctx);
  await upsertLevel(ctx, variantId, [3, 1]);
  const row = StockReservation.restore({
    ...{ id: ReservationId.generate(), holderRef: HolderRef.of('pedido-1'), lineNo: 1, variantId },
    ...{ units: 1, status: 'ACTIVE', rejectReason: null, saleFailed: false, expireAttempts: 2 },
    ...{ expireRetryAt: null, expiresAt: new Date('2026-11-10T10:30:00Z'), frozenUntil: null },
    ...{ createdAt: T0, updatedAt: T0, resolvedAt: null },
  });
  await insertReservation(ctx.db(), row);
  const target = { reservationId: row.id, variantId, units: 1, dueAt: row.expiresAt as Date };
  const expire = ReservationCommand.expire({ ...target, generation: 2 }, T0);
  await ctx.module().get(RESERVATION_COMMANDS_REPOSITORY).enqueueAll([expire]);
  return row;
}

// Cinco pasadas, una por hora, con los decisores dados.
async function exhaustAt(ctx: Ctx, deciders: ProcessingDeciders): Promise<void> {
  for (let attempt = 1; attempt <= 5; attempt++) {
    const now = new Date(T0.getTime() + attempt * 3_600_000);
    await ctx.module().get(STOCK_COMMAND_PROCESSING).processNext(deciders, now);
  }
}

function exhaustedExpireLog(ctx: Ctx): void {
  it('un EXPIRE agotado registra un error con la reserva y la generación 2', async () => {
    await truncateAll(ctx.db());
    const row = await queuedExpire(ctx);
    const spy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      await exhaustAt(ctx, alwaysThrows);
      const messages = spy.mock.calls.map((call) => String(call[0]));
      expect(messages.some((m) => m.includes(row.id.value) && m.includes('generación 2'))).toBe(
        true
      );
    } finally {
      spy.mockRestore();
    }
  });
}

function typesContracts(ctx: Ctx): void {
  const repository = async () => {
    await truncateAll(ctx.db());
    return ctx.module().get(MOVEMENT_TYPES_REPOSITORY);
  };
  movementTypesRepositoryContract('TypeORM + Postgres', repository);
  movementTypesUpdateContract('TypeORM + Postgres', repository);
}

function typesGuards(ctx: Ctx): void {
  describe('movement_types: la base protege lo que no debe cambiar', () => {
    it('el código y la clase no cambian y un tipo no se borra', async () => {
      await truncateAll(ctx.db());

      await expect(
        ctx.db().query("UPDATE movement_types SET code = 'OTRO' WHERE code = 'SALE'")
      ).rejects.toThrow('no cambian');
      await expect(
        ctx.db().query("UPDATE movement_types SET kind = 'RECEIVE' WHERE code = 'SALE'")
      ).rejects.toThrow('no cambian');
      await expect(
        ctx.db().query("DELETE FROM movement_types WHERE code = 'SALE'")
      ).rejects.toThrow('se desactiva');
    });

    it('un tipo de sistema no puede quedar inactivo', async () => {
      await truncateAll(ctx.db());

      const off = ctx.db().query("UPDATE movement_types SET active = false WHERE code = 'RECEIVE'");

      await expect(off).rejects.toThrow();
    });
  });
}

function queryContract(ctx: Ctx): void {
  stockQueryContract('SQL + Postgres', async () => {
    await truncateAll(ctx.db());
    return {
      query: ctx.module().get(STOCK_QUERY),
      newVariant: (info: VariantInfo) => variantFor(ctx, info),
      setLevel: async (variantId, level) => {
        await ctx
          .db()
          .query(
            'INSERT INTO stock_levels (variant_id, on_hand, reserved, reorder_level, location) VALUES ($1, $2, $3, $4, $5)',
            [
              variantId.value,
              level.onHand,
              level.reserved ?? 0,
              level.reorderLevel ?? 0,
              level.location ?? null,
            ]
          );
      },
      addMovement: (variantId, movement) => insertCommandRow(ctx.db(), variantId, movement),
    };
  });
}

describe('Inventario sobre Postgres (e2e)', () => {
  let moduleRef: TestingModule;
  const ctx: Ctx = { module: () => moduleRef, db: () => moduleRef.get(DataSource) };

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  queueContracts(ctx);
  reservationQueueContracts(ctx);
  reservationsContracts(ctx);
  reservationHolderGuard(ctx);
  reservationTypeCodeGuard(ctx);
  processingContracts(ctx);
  reservationProcessingContracts(ctx);
  exhaustedExpireLog(ctx);
  recordingFailsLog(ctx);
  queryContract(ctx);
  typesContracts(ctx);
  typesGuards(ctx);
});
