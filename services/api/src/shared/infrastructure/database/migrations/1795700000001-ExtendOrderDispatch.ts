import type { MigrationInterface, QueryRunner } from 'typeorm';

// Despacho (D7): el paso «salió» y el cierre con devolución, la modalidad «terminal», los datos de la
// entrega, el problema abierto, las notas y el historial de entrega. Los pedidos que ya existen quedan
// como estaban: ningún `CHECK` nuevo les exige nada que no tengan.

const PROBLEM_KINDS = `'PAIR_MISSING','PAIR_DAMAGED','NOT_RECEIVED','OTHER'`;
const RETURN_REASONS = `'PAIR_MISSING','PAIR_DAMAGED','NOT_DELIVERED','CUSTOMER_DECLINED','OTHER'`;

const NEW_COLUMNS = `ALTER TABLE "orders"
     ADD COLUMN "sent_at" timestamptz,
     ADD COLUMN "sent_by" uuid,
     ADD COLUMN "pickup_at" timestamptz,
     ADD COLUMN "problem_at" timestamptz,
     ADD COLUMN "problem_by" uuid,
     ADD COLUMN "returned_at" timestamptz,
     ADD COLUMN "returned_by" uuid,
     ADD COLUMN "delivery_city" varchar(60),
     ADD COLUMN "recipient_phone" varchar(16),
     ADD COLUMN "tracking" varchar(200),
     ADD COLUMN "warehouse_note" varchar(300),
     ADD COLUMN "problem_note" varchar(300),
     ADD COLUMN "return_note" varchar(300),
     ADD COLUMN "problem_kind" varchar(12),
     ADD COLUMN "return_reason" varchar(20),
     ADD COLUMN "returned_lines" smallint[]`;

// Los cuatro `CHECK` que ya existen y cambian de texto; conservan su nombre.
const CHANGED = ['mode', 'status', 'prepared', 'ready_address'];
const NEW_CHECKS = ['sent', 'terminal', 'pickup_at', 'tracking', 'problem', 'returned'];

const dropChecks = (names: string[]): string =>
  `ALTER TABLE "orders" ${names.map((n) => `DROP CONSTRAINT "CK_orders_delivery_${n}"`).join(', ')}`;

const addCheck = (name: string, rule: string): string =>
  `ALTER TABLE "orders" ADD CONSTRAINT "CK_orders_delivery_${name}" CHECK (${rule})`;

// Cada regla de abajo se escribe de modo que un nulo nunca la deje pasar por error (un `CHECK` acepta
// un resultado nulo): lo que hay que tener se pide con `IS NOT NULL`.
const PROBLEM_RULE = `
  ("problem_kind" IS NULL AND "problem_note" IS NULL AND "problem_at" IS NULL AND "problem_by" IS NULL)
  OR ("problem_kind" IS NOT NULL AND "problem_kind" IN (${PROBLEM_KINDS})
      AND "problem_at" IS NOT NULL AND "problem_by" IS NOT NULL
      AND ("problem_kind" <> 'OTHER' OR "problem_note" IS NOT NULL)
      AND "delivery_status" IN ('PENDING','PREPARED','SENT'))`;

const RETURNED_RULE = `
  ("delivery_status" = 'RETURNED' AND "returned_at" IS NOT NULL AND "returned_by" IS NOT NULL
      AND "return_reason" IS NOT NULL AND "return_reason" IN (${RETURN_REASONS})
      AND "returned_lines" IS NOT NULL
      AND ("return_reason" <> 'OTHER' OR "return_note" IS NOT NULL))
  OR ("delivery_status" <> 'RETURNED' AND "returned_at" IS NULL AND "returned_by" IS NULL
      AND "return_reason" IS NULL AND "return_note" IS NULL AND "returned_lines" IS NULL)`;

// Los cuatro `CHECK` cambiados, con su texto nuevo (D7).
const CHANGED_UP = [
  addCheck('mode', `"delivery_mode" IN ('DELIVERY','PICKUP','TERMINAL')`),
  addCheck('status', `"delivery_status" IN ('PENDING','PREPARED','SENT','DELIVERED','RETURNED')`),
  addCheck(
    'prepared',
    `"delivery_status" IN ('PENDING','RETURNED') OR ("prepared_at" IS NOT NULL AND "prepared_by" IS NOT NULL)`
  ),
  addCheck(
    'ready_address',
    `"delivery_status" IN ('PENDING','RETURNED') OR "delivery_mode" <> 'DELIVERY' OR "delivery_address" IS NOT NULL`
  ),
];

const NEW_CHECKS_UP = [
  addCheck(
    'sent',
    `"delivery_status" <> 'SENT' OR ("delivery_mode" <> 'PICKUP' AND "sent_at" IS NOT NULL AND "sent_by" IS NOT NULL)`
  ),
  addCheck('terminal', `("delivery_mode" = 'TERMINAL') = ("delivery_city" IS NOT NULL)`),
  addCheck('pickup_at', `"pickup_at" IS NULL OR "delivery_mode" = 'PICKUP'`),
  addCheck(
    'tracking',
    `"tracking" IS NULL OR ("delivery_mode" <> 'PICKUP' AND "delivery_status" IN ('SENT','DELIVERED','RETURNED'))`
  ),
  addCheck('problem', PROBLEM_RULE),
  addCheck('returned', RETURNED_RULE),
];

const LOG_TABLE = `CREATE TABLE "order_delivery_log" (
     "id" bigint GENERATED ALWAYS AS IDENTITY,
     "order_id" uuid NOT NULL,
     "kind" varchar(20) NOT NULL,
     "detail" varchar(340),
     "done_by" uuid NOT NULL,
     "done_at" timestamptz NOT NULL,
     CONSTRAINT "PK_order_delivery_log" PRIMARY KEY ("id"),
     CONSTRAINT "FK_order_delivery_log_order" FOREIGN KEY ("order_id")
       REFERENCES "orders"("id") ON DELETE CASCADE
   )`;

// Una entrada por cada pedido que ya tenía la hora de ese paso, con la hora y la persona que ya guarda.
const backfill = (kind: string, at: string, by: string): string =>
  `INSERT INTO "order_delivery_log" ("order_id", "kind", "detail", "done_by", "done_at")
   SELECT "id", '${kind}', NULL, "${by}", "${at}" FROM "orders"
   WHERE "${at}" IS NOT NULL AND "${by}" IS NOT NULL ORDER BY "${at}", "id"`;

const UP = [
  NEW_COLUMNS,
  dropChecks(CHANGED),
  ...CHANGED_UP,
  ...NEW_CHECKS_UP,
  LOG_TABLE,
  `CREATE INDEX "IDX_order_delivery_log_order" ON "order_delivery_log" ("order_id", "done_at", "id")`,
  backfill('PREPARED', 'prepared_at', 'prepared_by'),
  backfill('DELIVERED', 'delivered_at', 'delivered_by'),
  `CREATE INDEX "IDX_orders_dispatch_open" ON "orders" ("paid_at" DESC, "number" DESC)
     WHERE "status" = 'PAID' AND "delivery_status" IN ('PENDING','PREPARED','SENT')`,
];

// Lo que la reversa le hace a los datos, en este orden: los `CHECK` viejos rechazan los valores nuevos.
const DATA_DOWN = [
  // «Terminal» pasa a domicilio con la ciudad en la dirección de entrega.
  `UPDATE "orders" SET "delivery_mode" = 'DELIVERY', "delivery_address" = 'Terminal · ' || "delivery_city"
   WHERE "delivery_mode" = 'TERMINAL'`,
  // «Salió» vuelve a «preparado».
  `UPDATE "orders" SET "delivery_status" = 'PREPARED' WHERE "delivery_status" = 'SENT'`,
  // El cierre con devolución se ve «entregado», con la hora y la persona del cierre.
  `UPDATE "orders" SET "delivery_status" = 'DELIVERED',
     "delivered_at" = "returned_at", "delivered_by" = "returned_by",
     "prepared_at" = COALESCE("prepared_at", "returned_at"),
     "prepared_by" = COALESCE("prepared_by", "returned_by"),
     "delivery_address" = CASE WHEN "delivery_mode" = 'DELIVERY' AND "delivery_address" IS NULL
                               THEN 'Sin dirección' ELSE "delivery_address" END
   WHERE "delivery_status" = 'RETURNED'`,
];

// Los cuatro `CHECK` con su nombre y su texto originales, copiados de `CreateOrders1794900000003` y de
// `AddOrderDelivery1795200000002`.
const ORIGINAL_CHECKS = [
  addCheck('mode', `"delivery_mode" IN ('DELIVERY','PICKUP')`),
  addCheck('status', `"delivery_status" IN ('PENDING','PREPARED','DELIVERED')`),
  addCheck(
    'prepared',
    `"delivery_status" = 'PENDING' OR ("prepared_at" IS NOT NULL AND "prepared_by" IS NOT NULL)`
  ),
  addCheck(
    'ready_address',
    `"delivery_status" = 'PENDING' OR "delivery_mode" = 'PICKUP' OR "delivery_address" IS NOT NULL`
  ),
];

const DROP_COLUMNS = `ALTER TABLE "orders"
     DROP COLUMN "returned_lines",
     DROP COLUMN "return_reason",
     DROP COLUMN "problem_kind",
     DROP COLUMN "return_note",
     DROP COLUMN "problem_note",
     DROP COLUMN "warehouse_note",
     DROP COLUMN "tracking",
     DROP COLUMN "recipient_phone",
     DROP COLUMN "delivery_city",
     DROP COLUMN "returned_by",
     DROP COLUMN "returned_at",
     DROP COLUMN "problem_by",
     DROP COLUMN "problem_at",
     DROP COLUMN "pickup_at",
     DROP COLUMN "sent_by",
     DROP COLUMN "sent_at"`;

const DOWN = [
  dropChecks([...NEW_CHECKS, ...CHANGED]),
  ...DATA_DOWN,
  ...ORIGINAL_CHECKS,
  `DROP INDEX "IDX_orders_dispatch_open"`,
  `DROP TABLE "order_delivery_log"`,
  DROP_COLUMNS,
];

export class ExtendOrderDispatch1795700000001 implements MigrationInterface {
  name = 'ExtendOrderDispatch1795700000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const sql of UP) await queryRunner.query(sql);
  }

  // Ningún pedido se pierde. Se pierden el historial, las notas, las citas, los problemas, las guías y
  // las ciudades. Un cerrado con devolución se ve «Entregado»: antes de revertir se anotan sus códigos.
  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const sql of DOWN) await queryRunner.query(sql);
  }
}
