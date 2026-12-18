import type { MigrationInterface, QueryRunner } from 'typeorm';

// Devoluciones de dinero (order-refunds D6): cada devolución de un pedido con su estado y, si aparta
// pares, sus líneas. Los pedidos cancelados o rechazados con un pago anotado de antes de este cambio
// quedan con una devolución `UNUSED` `DUE` por su total. La migración no importa código del proyecto.

const KINDS = `'RETURN','UNUSED','PAIRS','EXTRA'`;
const METHODS = `'QR','TRANSFER','CASH'`;

// Una nota obligatoria: un `CHECK` deja pasar un resultado nulo, así que se pide `IS NOT NULL` antes de
// medirla sin los espacios de los extremos.
const filled = (column: string): string =>
  `("${column}" IS NOT NULL AND length(btrim("${column}")) > 0)`;

// `DUE`: nada de registrar ni de quitar; `last_key` puede quedar de un registro o una quita corregidos.
const DUE_RULE = `("status" = 'DUE'
    AND "returned_cents" IS NULL AND "method" IS NULL AND "done_note" IS NULL
    AND "done_at" IS NULL AND "done_by" IS NULL
    AND "void_note" IS NULL AND "voided_at" IS NULL AND "voided_by" IS NULL)`;

// `DONE`: lo devuelto (de 1 al monto), el medio, la hora, la persona y la `key`; con menos que el
// monto, una nota; nada de quitar.
const DONE_RULE = `("status" = 'DONE'
    AND "returned_cents" IS NOT NULL AND "returned_cents" >= 1
    AND "returned_cents" <= "amount_cents"
    AND "method" IS NOT NULL AND "method" IN (${METHODS})
    AND "done_at" IS NOT NULL AND "done_by" IS NOT NULL AND "last_key" IS NOT NULL
    AND ("returned_cents" = "amount_cents" OR ${filled('done_note')})
    AND "void_note" IS NULL AND "voided_at" IS NULL AND "voided_by" IS NULL)`;

// `VOID`: la nota, la hora, la persona y la `key`; nada de registrar.
const VOID_RULE = `("status" = 'VOID'
    AND ${filled('void_note')}
    AND "voided_at" IS NOT NULL AND "voided_by" IS NOT NULL AND "last_key" IS NOT NULL
    AND "returned_cents" IS NULL AND "method" IS NULL AND "done_note" IS NULL
    AND "done_at" IS NULL AND "done_by" IS NULL)`;

const REFUNDS_TABLE = `CREATE TABLE "order_refunds" (
     "order_id" uuid NOT NULL,
     "refund_no" smallint NOT NULL,
     "kind" varchar(8) NOT NULL,
     "status" varchar(8) NOT NULL,
     "amount_cents" integer NOT NULL,
     "note" varchar(300),
     "opened_at" timestamptz NOT NULL,
     "opened_by" uuid,
     "after_delivery" boolean NOT NULL DEFAULT false,
     "returned_cents" integer,
     "method" varchar(10),
     "done_note" varchar(300),
     "done_at" timestamptz,
     "done_by" uuid,
     "void_note" varchar(300),
     "voided_at" timestamptz,
     "voided_by" uuid,
     "last_key" uuid,
     CONSTRAINT "PK_order_refunds" PRIMARY KEY ("order_id", "refund_no"),
     CONSTRAINT "FK_order_refunds_order" FOREIGN KEY ("order_id")
       REFERENCES "orders"("id") ON DELETE CASCADE,
     CONSTRAINT "CK_order_refunds_no" CHECK ("refund_no" >= 1),
     CONSTRAINT "CK_order_refunds_kind" CHECK ("kind" IN (${KINDS})),
     CONSTRAINT "CK_order_refunds_amount" CHECK ("amount_cents" > 0),
     CONSTRAINT "CK_order_refunds_extra" CHECK ("kind" <> 'EXTRA' OR ${filled('note')}),
     CONSTRAINT "CK_order_refunds_opened_by" CHECK ("opened_by" IS NOT NULL OR "kind" = 'UNUSED'),
     CONSTRAINT "CK_order_refunds_state" CHECK (${DUE_RULE} OR ${DONE_RULE} OR ${VOID_RULE})
   )`;

// Las líneas de una devolución que aparta pares. Se van con su devolución y con su línea del pedido:
// el borrado por plazo borra primero las líneas del pedido y después el pedido.
const LINES_TABLE = `CREATE TABLE "order_refund_lines" (
     "order_id" uuid NOT NULL,
     "refund_no" smallint NOT NULL,
     "line_no" smallint NOT NULL,
     "units" integer NOT NULL,
     "restock" boolean NOT NULL,
     CONSTRAINT "PK_order_refund_lines" PRIMARY KEY ("order_id", "refund_no", "line_no"),
     CONSTRAINT "FK_order_refund_lines_refund" FOREIGN KEY ("order_id", "refund_no")
       REFERENCES "order_refunds"("order_id", "refund_no") ON DELETE CASCADE,
     CONSTRAINT "FK_order_refund_lines_line" FOREIGN KEY ("order_id", "line_no")
       REFERENCES "order_lines"("order_id", "line_no") ON DELETE CASCADE,
     CONSTRAINT "CK_order_refund_lines_units" CHECK ("units" > 0)
   )`;

// Los pedidos de antes que deben su dinero: cancelados o rechazados con el caso del pago, o con
// `SALE_AFTER_CLOSE` y el pago anotado. El total sale de sus líneas: uno sin líneas no entra.
const BACKFILL_REFUNDS = `INSERT INTO "order_refunds"
     ("order_id", "refund_no", "kind", "status", "amount_cents", "opened_at", "opened_by")
   SELECT o."id", 1, 'UNUSED', 'DUE', SUM(l."units" * l."price_cents"), o."status_since",
     o."payment_claimed_by"
   FROM "orders" o
   JOIN "order_lines" l ON l."order_id" = o."id"
   WHERE o."status" IN ('CANCELLED','REJECTED')
     AND (o."attention_reason" IN ('CANCELLED_WITH_PAYMENT','PAYMENT_ON_CLOSED_ORDER')
          OR (o."attention_reason" = 'SALE_AFTER_CLOSE' AND o."payment_claimed_at" IS NOT NULL))
   GROUP BY o."id", o."status_since", o."payment_claimed_by"`;

// Su anotación en el historial, solo si se sabe quién anotó el pago (`done_by` es obligatoria).
const BACKFILL_LOG = `INSERT INTO "order_delivery_log" ("order_id", "kind", "detail", "done_by", "done_at")
   SELECT "order_id", 'REFUND_DUE', 'UNUSED ' || "amount_cents", "opened_by", "opened_at"
   FROM "order_refunds"
   WHERE "opened_by" IS NOT NULL
   ORDER BY "opened_at", "order_id"`;

const UP = [
  REFUNDS_TABLE,
  LINES_TABLE,
  `CREATE INDEX "IDX_order_refunds_due" ON "order_refunds" ("opened_at", "order_id")
     WHERE "status" = 'DUE'`,
  BACKFILL_REFUNDS,
  BACKFILL_LOG,
];

// Las anotaciones de las devoluciones y las dos tablas; nada más. Los casos que se cerraron con su
// devolución siguen cerrados.
const DOWN = [
  `DELETE FROM "order_delivery_log"
     WHERE "kind" IN ('REFUND_DUE','REFUND_DONE','REFUND_BACK','REFUND_VOID')`,
  `DROP TABLE "order_refund_lines"`,
  `DROP TABLE "order_refunds"`,
];

export class AddOrderRefunds1795800000001 implements MigrationInterface {
  name = 'AddOrderRefunds1795800000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const sql of UP) await queryRunner.query(sql);
  }

  // Ningún pedido se pierde. Se pierden las devoluciones y su historial: antes de revertir se anotan
  // los códigos de «Por devolver» y los pares apartados de los pedidos sin entregar.
  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const sql of DOWN) await queryRunner.query(sql);
  }
}
