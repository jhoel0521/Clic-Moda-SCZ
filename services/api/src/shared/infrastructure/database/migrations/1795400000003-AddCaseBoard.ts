import type { MigrationInterface, QueryRunner } from 'typeorm';

const TS = 'TIMESTAMP WITH TIME ZONE';

const UP = [
  // Quién tomó el caso y cuándo: los dos nulos o los dos con valor.
  `ALTER TABLE "conversations" ADD COLUMN "taken_by" uuid, ADD COLUMN "taken_at" ${TS}`,
  `ALTER TABLE "conversations" ADD CONSTRAINT "CK_conversations_taken"
        CHECK (("taken_by" IS NULL) = ("taken_at" IS NULL))`,
  // Los avisos de casos sin tomar leen solo estos.
  `CREATE INDEX "IDX_conversations_unclaimed" ON "conversations" ("state_since")
        WHERE "state" = 'WAITING_PERSON' AND "taken_by" IS NULL`,
  // La búsqueda de clientas encuentra el chat de cada una por su teléfono.
  `CREATE INDEX "IDX_conversations_phone" ON "conversations" ("contact_phone")`,
  // «En cobro»: la primera toma de una persona y la prórroga por adjunto ya usada.
  `ALTER TABLE "stock_reservations" ADD COLUMN "held_since" ${TS}, ADD COLUMN "attachment_extended_at" ${TS}`,
  // Revisión de un borrador del agente.
  `ALTER TABLE "conversation_messages" ADD COLUMN "reviewed_by" uuid, ADD COLUMN "reviewed_at" ${TS},
        ADD COLUMN "review_outcome" character varying(8), ADD COLUMN "review_reason" character varying(220),
        ADD COLUMN "original_body" text`,
  `ALTER TABLE "conversation_messages" ADD CONSTRAINT "CK_conversation_messages_review_outcome"
        CHECK ("review_outcome" IS NULL OR "review_outcome" IN ('APPROVED', 'EDITED', 'REJECTED'))`,
  // Los borradores pendientes: el tablero los busca por chat y `GET /drafts` los lista.
  `CREATE INDEX "IDX_conversation_messages_draft" ON "conversation_messages" ("conversation_id", "seq")
        WHERE "status" = 'DRAFT'`,
];

// Orden inverso: primero los índices y las restricciones, después las columnas.
const DOWN = [
  `DROP INDEX "IDX_conversation_messages_draft"`,
  `ALTER TABLE "conversation_messages" DROP CONSTRAINT "CK_conversation_messages_review_outcome"`,
  `ALTER TABLE "conversation_messages" DROP COLUMN "original_body", DROP COLUMN "review_reason",
        DROP COLUMN "review_outcome", DROP COLUMN "reviewed_at", DROP COLUMN "reviewed_by"`,
  `ALTER TABLE "stock_reservations" DROP COLUMN "attachment_extended_at", DROP COLUMN "held_since"`,
  `DROP INDEX "IDX_conversations_phone"`,
  `DROP INDEX "IDX_conversations_unclaimed"`,
  `ALTER TABLE "conversations" DROP CONSTRAINT "CK_conversations_taken"`,
  `ALTER TABLE "conversations" DROP COLUMN "taken_at", DROP COLUMN "taken_by"`,
];

// Tablero de casos: dueño del caso, «en cobro» de las reservas y revisión de borradores (D1).
export class AddCaseBoard1795400000003 implements MigrationInterface {
  name = 'AddCaseBoard1795400000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const sql of UP) await queryRunner.query(sql);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const sql of DOWN) await queryRunner.query(sql);
  }
}
