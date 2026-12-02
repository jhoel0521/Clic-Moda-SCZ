import type { MigrationInterface, QueryRunner } from 'typeorm';

const UP = [
  `CREATE TABLE "customers" (
        "id" uuid NOT NULL,
        "phone" character varying(16) NOT NULL,
        "name" character varying(80),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_customers" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_customers_phone" UNIQUE ("phone")
      )`,
];

const DOWN = [`DROP TABLE "customers"`];

export class CreateCustomers1794900000002 implements MigrationInterface {
  name = 'CreateCustomers1794900000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const sql of UP) await queryRunner.query(sql);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const sql of DOWN) await queryRunner.query(sql);
  }
}
