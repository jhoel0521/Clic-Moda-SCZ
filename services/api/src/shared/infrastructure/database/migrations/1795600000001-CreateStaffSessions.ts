import type { MigrationInterface, QueryRunner } from 'typeorm';

// Sesiones del personal en la base (D4). Las dos tablas de renovación salen: su contenido vence a las
// 8 horas y nadie lo lee. `down` las vuelve a crear VACÍAS, con los mismos nombres de antes.
const UP = [
  `CREATE TABLE "staff_sessions" (
     "id" text NOT NULL,
     "key_hash" text NOT NULL,
     "user_id" uuid NOT NULL,
     "created_at" TIMESTAMP WITH TIME ZONE NOT NULL,
     "last_used_at" TIMESTAMP WITH TIME ZONE NOT NULL,
     CONSTRAINT "PK_staff_sessions" PRIMARY KEY ("id"),
     CONSTRAINT "FK_staff_sessions_user" FOREIGN KEY ("user_id")
       REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
   )`,
  `CREATE INDEX "IDX_staff_sessions_user" ON "staff_sessions" ("user_id")`,
  `CREATE INDEX "IDX_staff_sessions_last_used" ON "staff_sessions" ("last_used_at")`,
  `DROP TABLE "refresh_tokens"`,
  `DROP TABLE "revoked_refresh_families"`,
];

const DOWN = [
  `CREATE TABLE "revoked_refresh_families" ("family_id" text NOT NULL, "revoked_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "expires_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_426b14c3134b270c01c8eeb96b8" PRIMARY KEY ("family_id"))`,
  `CREATE TABLE "refresh_tokens" ("id" text NOT NULL, "family_id" text NOT NULL, "user_id" text NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "family_expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "used_at" TIMESTAMP WITH TIME ZONE, "claims" jsonb, CONSTRAINT "PK_7d8bee0204106019488c4c50ffa" PRIMARY KEY ("id"))`,
  `CREATE INDEX "IDX_d5e27da0cd39bc3bb2811fc8ba" ON "refresh_tokens"  ("family_id") `,
  `CREATE INDEX "IDX_3ddc983c5f7bcf132fd8732c3f" ON "refresh_tokens"  ("user_id") `,
  `DROP TABLE "staff_sessions"`,
];

export class CreateStaffSessions1795600000001 implements MigrationInterface {
  name = 'CreateStaffSessions1795600000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const sql of UP) await queryRunner.query(sql);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const sql of DOWN) await queryRunner.query(sql);
  }
}
