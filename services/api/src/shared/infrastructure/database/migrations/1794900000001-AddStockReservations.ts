import type { MigrationInterface, QueryRunner } from 'typeorm';

// Reservar es un comando más de la cola de stock (D2): cuatro tipos nuevos, tres columnas y la tabla
// `stock_reservations`. RESERVE, RELEASE y EXPIRE no son movimientos del kardex, así que `type_code` acepta
// nulos exactamente en esos tres.
const UP = [
  `ALTER TABLE "stock_commands" DROP CONSTRAINT "CK_stock_commands_type"`,
  `ALTER TABLE "stock_commands" ADD CONSTRAINT "CK_stock_commands_type"
     CHECK ("type" IN ('RECEIVE','WITHDRAW','ADJUST','RESERVE','RELEASE','EXPIRE','SELL'))`,
  `ALTER TABLE "stock_commands" ADD COLUMN "reservation_id" uuid`,
  `ALTER TABLE "stock_commands" ADD COLUMN "holder_ref" character varying(64)`,
  `ALTER TABLE "stock_commands" ADD COLUMN "line_no" smallint`,
  `ALTER TABLE "stock_commands" ALTER COLUMN "type_code" DROP NOT NULL`,
  `ALTER TABLE "stock_commands" ADD CONSTRAINT "CK_stock_commands_reservation"
     CHECK (("reservation_id" IS NOT NULL) = ("type" IN ('RESERVE','RELEASE','EXPIRE','SELL')))`,
  `ALTER TABLE "stock_commands" ADD CONSTRAINT "CK_stock_commands_holder"
     CHECK ((("holder_ref" IS NOT NULL) = ("type" = 'RESERVE')) AND (("line_no" IS NOT NULL) = ("type" = 'RESERVE')))`,
  `ALTER TABLE "stock_commands" ADD CONSTRAINT "CK_stock_commands_type_code"
     CHECK (("type_code" IS NULL) = ("type" IN ('RESERVE','RELEASE','EXPIRE')))`,
  `CREATE INDEX "IDX_stock_commands_reservation" ON "stock_commands" ("reservation_id")`,
  `CREATE TABLE "stock_reservations" (
        "id" uuid NOT NULL,
        "variant_id" uuid NOT NULL,
        "holder_ref" character varying(64),
        "line_no" smallint,
        "units" integer NOT NULL,
        "status" character varying(10) NOT NULL,
        "reject_reason" character varying(20),
        "sale_failed" boolean NOT NULL DEFAULT false,
        "expire_attempts" integer NOT NULL DEFAULT 0,
        "expire_retry_at" TIMESTAMP WITH TIME ZONE,
        "expires_at" TIMESTAMP WITH TIME ZONE,
        "frozen_until" TIMESTAMP WITH TIME ZONE,
        "resolved_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_stock_reservations" PRIMARY KEY ("id"),
        CONSTRAINT "FK_stock_reservations_variant" FOREIGN KEY ("variant_id")
          REFERENCES "product_variants"("id") ON DELETE RESTRICT,
        CONSTRAINT "CK_stock_reservations_units" CHECK ("units" >= 0),
        CONSTRAINT "CK_stock_reservations_status"
          CHECK ("status" IN ('ACTIVE','FROZEN','SOLD','RELEASED','EXPIRED','REJECTED')),
        CONSTRAINT "CK_stock_reservations_reject_reason"
          CHECK ("reject_reason" IS NULL OR "reject_reason" IN ('INSUFFICIENT_STOCK','LINE_ALREADY_HELD','PROCESSING_FAILED')),
        CONSTRAINT "CK_stock_reservations_expire_attempts" CHECK ("expire_attempts" BETWEEN 0 AND 999999),
        CONSTRAINT "CK_stock_reservations_rejected" CHECK (("reject_reason" IS NOT NULL) = ("status" = 'REJECTED')),
        CONSTRAINT "CK_stock_reservations_active" CHECK ("status" <> 'ACTIVE' OR "expires_at" IS NOT NULL),
        CONSTRAINT "CK_stock_reservations_frozen" CHECK ("status" <> 'FROZEN' OR "frozen_until" IS NOT NULL),
        CONSTRAINT "CK_stock_reservations_holder"
          CHECK (("holder_ref" IS NOT NULL AND "line_no" IS NOT NULL) OR ("status" = 'RELEASED' AND "units" = 0))
      )`,
  `CREATE INDEX "IDX_stock_reservations_due_active" ON "stock_reservations" ("expires_at") WHERE "status" = 'ACTIVE'`,
  `CREATE INDEX "IDX_stock_reservations_due_frozen" ON "stock_reservations" ("frozen_until") WHERE "status" = 'FROZEN'`,
  `CREATE INDEX "IDX_stock_reservations_holder" ON "stock_reservations" ("holder_ref")`,
  `CREATE UNIQUE INDEX "UQ_stock_reservations_line" ON "stock_reservations" ("holder_ref", "line_no") WHERE "status" IN ('ACTIVE','FROZEN','SOLD')`,
];

const DOWN = [
  `DROP TABLE "stock_reservations"`,
  `DROP INDEX "IDX_stock_commands_reservation"`,
  `ALTER TABLE "stock_commands" DROP CONSTRAINT "CK_stock_commands_type_code"`,
  `ALTER TABLE "stock_commands" DROP CONSTRAINT "CK_stock_commands_holder"`,
  `ALTER TABLE "stock_commands" DROP CONSTRAINT "CK_stock_commands_reservation"`,
  `ALTER TABLE "stock_commands" DROP COLUMN "line_no"`,
  `ALTER TABLE "stock_commands" DROP COLUMN "holder_ref"`,
  `ALTER TABLE "stock_commands" DROP COLUMN "reservation_id"`,
  `ALTER TABLE "stock_commands" ALTER COLUMN "type_code" SET NOT NULL`,
  `ALTER TABLE "stock_commands" DROP CONSTRAINT "CK_stock_commands_type"`,
  `ALTER TABLE "stock_commands" ADD CONSTRAINT "CK_stock_commands_type"
     CHECK ("type" IN ('RECEIVE', 'WITHDRAW', 'ADJUST'))`,
];

export class AddStockReservations1794900000001 implements MigrationInterface {
  name = 'AddStockReservations1794900000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const sql of UP) await queryRunner.query(sql);
  }

  // Con comandos de reserva guardados no se puede volver al esquema anterior sin perderlos.
  public async down(queryRunner: QueryRunner): Promise<void> {
    const rows: { n: number }[] = await queryRunner.query(
      `SELECT count(*)::int AS n FROM stock_commands WHERE type IN ('RESERVE','RELEASE','EXPIRE','SELL')`
    );
    const n = rows[0]?.n ?? 0;
    if (n > 0)
      throw new Error(`No se puede deshacer AddStockReservations: hay ${n} comandos de reserva`);
    for (const sql of DOWN) await queryRunner.query(sql);
  }
}
