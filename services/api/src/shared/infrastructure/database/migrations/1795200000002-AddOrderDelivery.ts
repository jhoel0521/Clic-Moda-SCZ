import type { MigrationInterface, QueryRunner } from 'typeorm';

// El paso de entrega es un dato aparte del estado del pedido (D1): un pedido `PAID` sigue `PAID`
// mientras se prepara y se entrega. Los pedidos que ya existen quedan `PENDING`.
const UP = [
  `ALTER TABLE "orders"
     ADD COLUMN "delivery_status" varchar(10) NOT NULL DEFAULT 'PENDING',
     ADD COLUMN "prepared_at" timestamptz,
     ADD COLUMN "prepared_by" uuid,
     ADD COLUMN "delivered_at" timestamptz,
     ADD COLUMN "delivered_by" uuid,
     ADD COLUMN "delivery_address" varchar(300)`,
  `ALTER TABLE "orders" ADD CONSTRAINT "CK_orders_delivery_status"
     CHECK ("delivery_status" IN ('PENDING','PREPARED','DELIVERED'))`,
  `ALTER TABLE "orders" ADD CONSTRAINT "CK_orders_delivery_paid"
     CHECK ("delivery_status" = 'PENDING' OR "status" = 'PAID')`,
  `ALTER TABLE "orders" ADD CONSTRAINT "CK_orders_delivery_address"
     CHECK ("delivery_address" IS NULL OR "delivery_mode" = 'DELIVERY')`,
  `ALTER TABLE "orders" ADD CONSTRAINT "CK_orders_delivery_prepared"
     CHECK ("delivery_status" = 'PENDING' OR ("prepared_at" IS NOT NULL AND "prepared_by" IS NOT NULL))`,
  `ALTER TABLE "orders" ADD CONSTRAINT "CK_orders_delivery_delivered"
     CHECK ("delivery_status" <> 'DELIVERED' OR ("delivered_at" IS NOT NULL AND "delivered_by" IS NOT NULL))`,
  `ALTER TABLE "orders" ADD CONSTRAINT "CK_orders_delivery_ready_address"
     CHECK ("delivery_status" = 'PENDING' OR "delivery_mode" = 'PICKUP' OR "delivery_address" IS NOT NULL)`,
];

const DOWN = [
  `ALTER TABLE "orders"
     DROP CONSTRAINT "CK_orders_delivery_ready_address",
     DROP CONSTRAINT "CK_orders_delivery_delivered",
     DROP CONSTRAINT "CK_orders_delivery_prepared",
     DROP CONSTRAINT "CK_orders_delivery_address",
     DROP CONSTRAINT "CK_orders_delivery_paid",
     DROP CONSTRAINT "CK_orders_delivery_status"`,
  `ALTER TABLE "orders"
     DROP COLUMN "delivery_address",
     DROP COLUMN "delivered_by",
     DROP COLUMN "delivered_at",
     DROP COLUMN "prepared_by",
     DROP COLUMN "prepared_at",
     DROP COLUMN "delivery_status"`,
];

export class AddOrderDelivery1795200000002 implements MigrationInterface {
  name = 'AddOrderDelivery1795200000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const sql of UP) await queryRunner.query(sql);
  }

  // Se pierden los pasos de entrega y las direcciones guardadas.
  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const sql of DOWN) await queryRunner.query(sql);
  }
}
