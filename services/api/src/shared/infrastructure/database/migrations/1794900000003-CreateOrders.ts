import type { MigrationInterface, QueryRunner } from 'typeorm';

const REF_CHECK = `"ref" IS NULL OR "ref" ~ '^[a-z0-9_-]{1,32}$'`;
const REJECT_REASONS = `'INSUFFICIENT_STOCK','LINE_ALREADY_HELD','PROCESSING_FAILED'`;

const UP = [
  `CREATE TABLE "orders" (
        "id" uuid NOT NULL,
        "number" bigint GENERATED ALWAYS AS IDENTITY,
        "customer_id" uuid NOT NULL,
        "source" character varying(5) NOT NULL,
        "status" character varying(10) NOT NULL,
        "delivery_mode" character varying(8) NOT NULL,
        "ref" character varying(32),
        "recipient_name" character varying(80),
        "attempt" smallint NOT NULL,
        "status_since" TIMESTAMP WITH TIME ZONE NOT NULL,
        "payment_claimed_at" TIMESTAMP WITH TIME ZONE,
        "payment_claimed_by" uuid,
        "paid_at" TIMESTAMP WITH TIME ZONE,
        "reject_reason" character varying(30),
        "expire_reason" character varying(30),
        "attention_reason" character varying(30),
        "cart_code" character(8),
        "created_by" uuid,
        "idempotency_key" character varying(64) NOT NULL,
        "request_hash" character(64) NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_orders" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_orders_number" UNIQUE ("number"),
        CONSTRAINT "UQ_orders_idempotency_key" UNIQUE ("idempotency_key"),
        CONSTRAINT "FK_orders_customer" FOREIGN KEY ("customer_id")
          REFERENCES "customers"("id") ON DELETE RESTRICT,
        CONSTRAINT "CK_orders_source" CHECK ("source" IN ('AGENT','STAFF')),
        CONSTRAINT "CK_orders_status"
          CHECK ("status" IN ('RESERVING','RESERVED','CONFIRMING','PAID','CANCELLED','EXPIRED','REJECTED')),
        CONSTRAINT "CK_orders_delivery_mode" CHECK ("delivery_mode" IN ('DELIVERY','PICKUP')),
        CONSTRAINT "CK_orders_ref" CHECK (${REF_CHECK}),
        CONSTRAINT "CK_orders_attempt" CHECK ("attempt" >= 1),
        CONSTRAINT "CK_orders_reject_reason"
          CHECK ("reject_reason" IS NULL OR "reject_reason" IN ('INSUFFICIENT_STOCK','PROCESSING_FAILED','LINE_ALREADY_HELD')),
        CONSTRAINT "CK_orders_expire_reason"
          CHECK ("expire_reason" IS NULL OR "expire_reason" IN ('TTL','SALE_NOT_APPLIED','LATE_PAYMENT_NO_STOCK','STOCK_PROCESSING_FAILED','RESERVING_TIMEOUT')),
        CONSTRAINT "CK_orders_attention_reason"
          CHECK ("attention_reason" IS NULL OR "attention_reason" IN ('PAYMENT_TO_CONFIRM','LATE_PAYMENT_NO_STOCK','SALE_NOT_APPLIED','STOCK_PROCESSING_FAILED','RESERVING_TIMEOUT','EXPIRED_WITH_PAYMENT','SALE_AFTER_CLOSE','CANCELLED_WITH_PAYMENT','PAYMENT_ON_CLOSED_ORDER'))
      )`,
  `CREATE INDEX "IDX_orders_customer_status" ON "orders" ("customer_id", "status")`,
  `CREATE TABLE "order_lines" (
        "order_id" uuid NOT NULL,
        "line_no" smallint NOT NULL,
        "variant_id" uuid NOT NULL,
        "units" integer NOT NULL,
        "price_cents" integer NOT NULL,
        "sku" citext NOT NULL,
        "reservation_id" uuid NOT NULL,
        "reservation_status" character varying(10) NOT NULL,
        "reject_reason" character varying(20),
        CONSTRAINT "PK_order_lines" PRIMARY KEY ("order_id", "line_no"),
        CONSTRAINT "UQ_order_lines_reservation_id" UNIQUE ("reservation_id"),
        CONSTRAINT "FK_order_lines_order" FOREIGN KEY ("order_id")
          REFERENCES "orders"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_order_lines_variant" FOREIGN KEY ("variant_id")
          REFERENCES "product_variants"("id") ON DELETE RESTRICT,
        CONSTRAINT "CK_order_lines_line_no" CHECK ("line_no" >= 1),
        CONSTRAINT "CK_order_lines_units" CHECK ("units" > 0),
        CONSTRAINT "CK_order_lines_price_cents" CHECK ("price_cents" > 0),
        CONSTRAINT "CK_order_lines_reservation_status"
          CHECK ("reservation_status" IN ('REQUESTED','ACTIVE','SOLD','RELEASED','EXPIRED','REJECTED')),
        CONSTRAINT "CK_order_lines_reject_reason"
          CHECK ("reject_reason" IS NULL OR "reject_reason" IN (${REJECT_REASONS}))
      )`,
  `CREATE TABLE "carts" (
        "code" character(8) NOT NULL,
        "lines" jsonb NOT NULL,
        "ref" character varying(32),
        "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "consumed_at" TIMESTAMP WITH TIME ZONE,
        "order_id" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_carts" PRIMARY KEY ("code"),
        CONSTRAINT "CK_carts_ref" CHECK (${REF_CHECK})
      )`,
  `CREATE INDEX "IDX_carts_expires_at" ON "carts" ("expires_at")`,
];

const DOWN = [`DROP TABLE "carts"`, `DROP TABLE "order_lines"`, `DROP TABLE "orders"`];

export class CreateOrders1794900000003 implements MigrationInterface {
  name = 'CreateOrders1794900000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const sql of UP) await queryRunner.query(sql);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const sql of DOWN) await queryRunner.query(sql);
  }
}
