import type { MigrationInterface, QueryRunner } from 'typeorm';

const TS = 'TIMESTAMP WITH TIME ZONE';

const UP = [
  `CREATE TABLE "customer_accounts" (
        "id" uuid NOT NULL,
        "email" character varying(254) NOT NULL,
        "email_verified_at" ${TS},
        "name" character varying(80),
        "phone" character varying(16),
        "phone_validated_at" ${TS},
        "phone_validated_by" uuid,
        "password_hash" text,
        "google_subject" character varying(255),
        "created_at" ${TS} NOT NULL DEFAULT now(),
        "updated_at" ${TS} NOT NULL DEFAULT now(),
        CONSTRAINT "PK_customer_accounts" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_customer_accounts_email" UNIQUE ("email"),
        CONSTRAINT "UQ_customer_accounts_google_subject" UNIQUE ("google_subject"),
        CONSTRAINT "CK_customer_accounts_phone_validation" CHECK (
          ("phone_validated_at" IS NULL AND "phone_validated_by" IS NULL)
          OR ("phone_validated_at" IS NOT NULL AND "phone_validated_by" IS NOT NULL AND "phone" IS NOT NULL)
        )
      )`,
  `CREATE UNIQUE INDEX "UQ_customer_accounts_validated_phone" ON "customer_accounts" ("phone") WHERE "phone_validated_at" IS NOT NULL`,
  `CREATE INDEX "IDX_customer_accounts_phone" ON "customer_accounts" ("phone")`,
  `CREATE INDEX "IDX_customer_accounts_created" ON "customer_accounts" ("created_at")`,
  `CREATE TABLE "customer_sessions" (
        "id" text NOT NULL,
        "user_id" text NOT NULL,
        "created_at" ${TS} NOT NULL,
        "expires_at" ${TS} NOT NULL,
        "last_active_at" ${TS} NOT NULL,
        "mfa" text,
        "metadata" jsonb,
        CONSTRAINT "PK_customer_sessions" PRIMARY KEY ("id")
      )`,
  `CREATE INDEX "IDX_customer_sessions_user" ON "customer_sessions" ("user_id")`,
  `CREATE INDEX "IDX_customer_sessions_expires" ON "customer_sessions" ("expires_at")`,
  `CREATE TABLE "customer_oidc_logins" (
        "state" text NOT NULL,
        "provider" text NOT NULL,
        "nonce" text,
        "code_verifier" text NOT NULL,
        "redirect_to" text,
        "created_at" ${TS} NOT NULL,
        "expires_at" ${TS} NOT NULL,
        "link_user_id" text,
        "link_session_id" text,
        CONSTRAINT "PK_customer_oidc_logins" PRIMARY KEY ("state")
      )`,
  `CREATE INDEX "IDX_customer_oidc_logins_expires" ON "customer_oidc_logins" ("expires_at")`,
  `CREATE TABLE "customer_password_resets" (
        "id" uuid NOT NULL,
        "token_hash" character(64) NOT NULL,
        "account_id" uuid NOT NULL,
        "created_by" uuid NOT NULL,
        "expires_at" ${TS} NOT NULL,
        "used_at" ${TS},
        "created_at" ${TS} NOT NULL,
        CONSTRAINT "PK_customer_password_resets" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_customer_password_resets_token" UNIQUE ("token_hash"),
        CONSTRAINT "FK_customer_password_resets_account" FOREIGN KEY ("account_id")
          REFERENCES "customer_accounts"("id") ON DELETE CASCADE
      )`,
  `CREATE INDEX "IDX_customer_password_resets_account" ON "customer_password_resets" ("account_id")`,
  `CREATE TABLE "customer_wishlist_items" (
        "account_id" uuid NOT NULL,
        "product_id" uuid NOT NULL,
        "created_at" ${TS} NOT NULL,
        CONSTRAINT "PK_customer_wishlist_items" PRIMARY KEY ("account_id", "product_id"),
        CONSTRAINT "FK_customer_wishlist_items_account" FOREIGN KEY ("account_id")
          REFERENCES "customer_accounts"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_customer_wishlist_items_product" FOREIGN KEY ("product_id")
          REFERENCES "products"("id") ON DELETE CASCADE
      )`,
  `CREATE TABLE "customer_carts" (
        "account_id" uuid NOT NULL,
        "lines" jsonb NOT NULL,
        "updated_at" ${TS} NOT NULL,
        CONSTRAINT "PK_customer_carts" PRIMARY KEY ("account_id"),
        CONSTRAINT "FK_customer_carts_account" FOREIGN KEY ("account_id")
          REFERENCES "customer_accounts"("id") ON DELETE CASCADE
      )`,
  `ALTER TABLE "orders" ADD COLUMN "account_id" uuid`,
  `ALTER TABLE "orders" ADD CONSTRAINT "FK_orders_account" FOREIGN KEY ("account_id")
        REFERENCES "customer_accounts"("id") ON DELETE SET NULL`,
  `CREATE INDEX "IDX_orders_account_created" ON "orders" ("account_id", "created_at" DESC)`,
];

// Orden inverso: primero lo que depende de `customer_accounts`.
const DOWN = [
  `DROP INDEX "IDX_orders_account_created"`,
  `ALTER TABLE "orders" DROP CONSTRAINT "FK_orders_account"`,
  `ALTER TABLE "orders" DROP COLUMN "account_id"`,
  `DROP TABLE "customer_carts"`,
  `DROP TABLE "customer_wishlist_items"`,
  `DROP TABLE "customer_password_resets"`,
  `DROP TABLE "customer_oidc_logins"`,
  `DROP TABLE "customer_sessions"`,
  `DROP TABLE "customer_accounts"`,
];

// Cuentas de clientas: tablas, almacenes del paquete de autenticación y `orders.account_id` (D1).
export class CreateCustomerAccounts1795100000001 implements MigrationInterface {
  name = 'CreateCustomerAccounts1795100000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const sql of UP) await queryRunner.query(sql);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const sql of DOWN) await queryRunner.query(sql);
  }
}
