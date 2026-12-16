import type { MigrationInterface, QueryRunner } from 'typeorm';

const TS = 'TIMESTAMP WITH TIME ZONE';
const COUNTS = [
  'orders_deleted',
  'customers_deleted',
  'accounts_deleted',
  'orders_held_by_case',
  'orders_held_by_stock',
];

// Una clienta se registró por última vez cuando hizo su pedido más nuevo (o, sin pedidos, cuando se creó).
const UP = [
  `ALTER TABLE "customers" ADD "seen_at" ${TS} NOT NULL DEFAULT now()`,
  `UPDATE customers c SET seen_at = COALESCE(
     (SELECT max(o.created_at) FROM orders o WHERE o.customer_id = c.id), c.created_at)`,
  `ALTER TABLE "customer_accounts" ADD "last_sign_in_at" ${TS} NOT NULL DEFAULT now()`,
  `CREATE TABLE "retention_runs" (
        "id" uuid NOT NULL,
        "started_at" ${TS} NOT NULL,
        "finished_at" ${TS} NOT NULL,
        "mode" character varying(8) NOT NULL,
        "trigger" character varying(7) NOT NULL,
        "never_paid_days" integer NOT NULL,
        "idle_account_days" integer NOT NULL,
        ${COUNTS.map((name) => `"${name}" integer NOT NULL`).join(',\n        ')},
        CONSTRAINT "PK_retention_runs" PRIMARY KEY ("id"),
        CONSTRAINT "CK_retention_runs_mode" CHECK ("mode" IN ('SIMULATE', 'APPLY')),
        CONSTRAINT "CK_retention_runs_trigger" CHECK ("trigger" IN ('SWEEPER', 'CLI')),
        ${COUNTS.map((name) => `CONSTRAINT "CK_retention_runs_${name}" CHECK ("${name}" >= 0)`).join(',\n        ')}
      )`,
];

const DOWN = [
  `DROP TABLE "retention_runs"`,
  `ALTER TABLE "customer_accounts" DROP "last_sign_in_at"`,
  `ALTER TABLE "customers" DROP "seen_at"`,
];

// Borrado por plazo: cuándo se vio a la clienta, cuándo entró la cuenta y el registro de cada pasada (D2, D4, D7).
export class AddRetention1795300000001 implements MigrationInterface {
  name = 'AddRetention1795300000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const sql of UP) await queryRunner.query(sql);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const sql of DOWN) await queryRunner.query(sql);
  }
}
