import type { MigrationInterface, QueryRunner } from 'typeorm';
import { createHash, randomUUID } from 'node:crypto';

// Una reserva congelada ya no tiene plazo (D6): sin la regla que exige `frozen_until` y sin el índice
// del barrido. Los comandos del paso 4 se escriben con los mismos campos que `ReservationCommand.release`.
const DROP_RULE = `ALTER TABLE "stock_reservations" DROP CONSTRAINT "CK_stock_reservations_frozen"`;
const DROP_INDEX = `DROP INDEX "IDX_stock_reservations_due_frozen"`;
const CLEAR_DEADLINES = `UPDATE "stock_reservations"
  SET "frozen_until" = NULL, "expire_attempts" = 0, "expire_retry_at" = NULL
  WHERE "status" = 'FROZEN'`;

// Las congeladas cuyo titular es un pedido que ya no está abierto: nadie las va a vender.
const CLOSED_HOLDS = `SELECT r.id, r.variant_id, r.units FROM "stock_reservations" r
  JOIN "orders" o ON o.id::text = r.holder_ref
  WHERE r.status = 'FROZEN' AND o.status NOT IN ('RESERVING','RESERVED','CONFIRMING')`;

const INSERT_RELEASE = `INSERT INTO "stock_commands"
  ("id", "variant_id", "type", "quantity", "reason", "operator", "idempotency_key", "request_hash",
   "status", "attempts", "type_code", "reservation_id")
  VALUES ($1, $2, 'RELEASE', $3, 'Liberación de reserva', 'system:orders', $4, $5, 'PENDING', 0,
          NULL, $6)
  ON CONFLICT ("idempotency_key") DO NOTHING`;

// Misma huella que `hashOf` de `ReservationCommand`: clave, unidades y variante.
const hashOf = (key: string, units: number, variantId: string): string =>
  createHash('sha256')
    .update(JSON.stringify([key, units, variantId]))
    .digest('hex');

interface HeldRow {
  id: string;
  variant_id: string;
  units: number;
}

const DOWN = [
  `UPDATE "stock_reservations" SET "frozen_until" = now() + interval '900 seconds'
     WHERE "status" = 'FROZEN' AND "frozen_until" IS NULL`,
  `ALTER TABLE "stock_reservations" ADD CONSTRAINT "CK_stock_reservations_frozen"
     CHECK ("status" <> 'FROZEN' OR "frozen_until" IS NOT NULL)`,
  `CREATE INDEX "IDX_stock_reservations_due_frozen" ON "stock_reservations" ("frozen_until") WHERE "status" = 'FROZEN'`,
];

// Un pedido con el pago anotado no vence: sus reservas congeladas no tienen plazo.
export class HoldPaidReservations1795200000001 implements MigrationInterface {
  name = 'HoldPaidReservations1795200000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(DROP_RULE);
    await queryRunner.query(DROP_INDEX);
    await queryRunner.query(CLEAR_DEADLINES);
    const held: HeldRow[] = await queryRunner.query(CLOSED_HOLDS);
    for (const row of held) await this.queueRelease(queryRunner, row);
  }

  // Los `RELEASE` del paso 4 quedan: no se pueden deshacer sin perder lo que la cola ya aplicó.
  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const sql of DOWN) await queryRunner.query(sql);
  }

  private async queueRelease(queryRunner: QueryRunner, row: HeldRow): Promise<void> {
    const key = `RELEASE:${row.id}`;
    const hash = hashOf(key, row.units, row.variant_id);
    await queryRunner.query(INSERT_RELEASE, [
      ...[randomUUID(), row.variant_id, row.units, key, hash, row.id],
    ]);
  }
}
