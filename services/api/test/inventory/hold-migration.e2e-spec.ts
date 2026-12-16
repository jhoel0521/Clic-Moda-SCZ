import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { ReservationCommand } from '../../src/inventory/domain/entities/reservation-command.entity.js';
import { ReservationId, VariantId } from '../../src/inventory/domain/value-objects/ids.vo.js';
import { TypeOrmStockReservationsRepository } from '../../src/inventory/infrastructure/persistence/typeorm-stock-reservations.repository.js';
import type { OrderStatus } from '../../src/orders/domain/value-objects/order-values.js';
import { truncateAll } from '../support/db.js';
import { insertCustomer, insertDeskLine } from '../orders/orders-sql.js';
import { insertVariant } from './inventory-sql.js';
import { newDataSource, restoreMigrations, undoUntil } from './legacy-migrations.js';

const MIGRATION = 'HoldPaidReservations1795200000001';
const HOUR = 3_600_000;
let db: DataSource;

beforeAll(async () => {
  db = await newDataSource();
});

beforeEach(async () => {
  await truncateAll(db);
});

afterAll(async () => {
  await restoreMigrations(db);
  await db.destroy();
});

// El pedido con solo las columnas que existen en este punto de las migraciones (la entrega es posterior).
async function insertOrder(status: OrderStatus): Promise<string> {
  const id = randomUUID();
  await db.query(
    `INSERT INTO orders (id, customer_id, source, status, delivery_mode, attempt, status_since,
       idempotency_key, request_hash, created_at, updated_at)
     VALUES ($1, $2, 'STAFF', $3, 'PICKUP', 1, now(), $4, repeat('a', 64), now(), now())`,
    [id, await insertCustomer(db), status, randomUUID()]
  );
  return id;
}

// Un pedido en `status` con una reserva FROZEN (con plazo, como en el esquema anterior).
async function seedHeld(status: OrderStatus, frozenUntil: Date): Promise<string> {
  const id = await insertOrder(status);
  const line = {
    ...{ sku: `SKU-${randomUUID()}`, productName: `Zapato ${randomUUID()}` },
    ...{ units: 1, priceCents: 10000, status: 'ACTIVE' as const },
    reservation: { status: 'FROZEN' as const, expiresAt: frozenUntil },
  };
  await insertDeskLine(db, id, line, 1);
  const rows: { id: string }[] = await db.query(
    'SELECT id FROM stock_reservations WHERE holder_ref = $1',
    [id]
  );
  return rows[0]!.id;
}

type Held = { id: string; status: string; frozen_until: Date | null; expire_attempts: number };
const reservationsOf = (): Promise<Held[]> =>
  db.query(
    'SELECT id, status, frozen_until, expire_attempts FROM stock_reservations ORDER BY created_at, id'
  );

// El RELEASE que `ReservationCommand.release` armaría para la reserva: la huella tiene que coincidir.
async function expectedRelease(reservationId: string): Promise<Record<string, unknown>> {
  const [row] = await db.query('SELECT variant_id, units FROM stock_reservations WHERE id = $1', [
    reservationId,
  ]);
  const target = {
    reservationId: ReservationId.of(reservationId),
    variantId: VariantId.of(row.variant_id),
    units: row.units,
  };
  const command = ReservationCommand.release(target, new Date());
  return {
    ...{ type: 'RELEASE', quantity: row.units, variant_id: row.variant_id },
    ...{ idempotency_key: command.idempotencyKey.value, request_hash: command.requestHash },
    ...{ reason: command.reason.value, operator: command.operator.value },
    ...{ status: 'PENDING', attempts: 0, type_code: null, holder_ref: null, line_no: null },
  };
}

const commandsOf = (): Promise<Record<string, unknown>[]> =>
  db.query(
    `SELECT type, quantity, variant_id, idempotency_key, request_hash, reason, operator, status,
            attempts, type_code, holder_ref, line_no, reservation_id
     FROM stock_commands ORDER BY seq`
  );

async function seedThree(): Promise<{ closed: string; reservations: string[] }> {
  await undoUntil(db, MIGRATION);
  const past = await seedHeld('CONFIRMING', new Date(Date.now() - HOUR));
  const future = await seedHeld('CONFIRMING', new Date(Date.now() + HOUR));
  const closed = await seedHeld('CANCELLED', new Date(Date.now() + HOUR));
  return { closed, reservations: [past, future, closed] };
}

// Un solo RELEASE, el del pedido cerrado, igual al que arma `ReservationCommand.release`.
async function expectOneRelease(closed: string, reservations: string[]): Promise<void> {
  const commands = await commandsOf();
  expect(commands).toHaveLength(1);
  expect(commands[0]).toMatchObject({
    ...(await expectedRelease(closed)),
    reservation_id: closed,
  });
  expect(reservations).toContain(commands[0]!.reservation_id);
}

// SR «Frozen reservations after the migration»
describe('migración HoldPaidReservations: el up', () => {
  it('deja las congeladas sin plazo y libera solo la de un pedido cerrado', async () => {
    const { closed, reservations } = await seedThree();
    await restoreMigrations(db);

    const rows = await reservationsOf();
    expect(rows.map((row) => [row.status, row.frozen_until, row.expire_attempts])).toEqual([
      ['FROZEN', null, 0],
      ['FROZEN', null, 0],
      ['FROZEN', null, 0],
    ]);
    await expectOneRelease(closed, reservations);
  });

  it('el barrido no vence ninguna, ni siquiera 7 días después', async () => {
    await seedThree();
    await restoreMigrations(db);

    const repository = new TypeOrmStockReservationsRepository(db);
    const later = new Date(Date.now() + 7 * 24 * HOUR);

    expect(await repository.findDue(later, 10)).toEqual([]);
  });
});

async function insertFrozenWithoutDeadline(): Promise<void> {
  const variant = await insertVariant(db, {
    sku: `SKU-${randomUUID()}`,
    productName: randomUUID(),
  });
  await db.query(
    `INSERT INTO stock_reservations (id, variant_id, holder_ref, line_no, units, status)
     VALUES ($1, $2, 'h-1', 1, 1, 'FROZEN')`,
    [randomUUID(), variant.value]
  );
}

describe('migración HoldPaidReservations: el down', () => {
  it('acepta una FROZEN sin plazo; deshacerla les pone uno y vuelve la regla', async () => {
    await restoreMigrations(db);
    await insertFrozenWithoutDeadline();

    await undoUntil(db, MIGRATION);

    const [row] = await reservationsOf();
    expect(row!.frozen_until).toBeInstanceOf(Date);
    await expect(insertFrozenWithoutDeadline()).rejects.toThrow('CK_stock_reservations_frozen');
  });
});
