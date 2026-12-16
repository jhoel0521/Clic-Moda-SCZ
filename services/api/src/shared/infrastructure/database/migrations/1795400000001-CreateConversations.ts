import type { MigrationInterface, QueryRunner } from 'typeorm';

const TS = 'TIMESTAMP WITH TIME ZONE';
const IN_STATES = `'PENDING', 'PROCESSING', 'DONE', 'SKIPPED'`;
const OUT_STATES = `'DRAFT', 'PENDING', 'SENDING', 'SENT', 'UNKNOWN', 'FAILED', 'DISCARDED'`;

const CONVERSATIONS = [
  `CREATE TABLE "conversations" (
        "id" uuid NOT NULL,
        "channel" character varying(16) NOT NULL,
        "contact_phone" character varying(16) NOT NULL,
        "contact_name" character varying(80),
        "state" character varying(16) NOT NULL,
        "handoff_reason" character varying(32),
        "state_since" ${TS} NOT NULL,
        "last_inbound_at" ${TS},
        "created_at" ${TS} NOT NULL DEFAULT now(),
        "updated_at" ${TS} NOT NULL DEFAULT now(),
        CONSTRAINT "PK_conversations" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_conversations_contact" UNIQUE ("channel", "contact_phone"),
        CONSTRAINT "CK_conversations_state" CHECK ("state" IN ('AGENT', 'WAITING_PERSON', 'PERSON', 'CLOSED'))
      )`,
  `CREATE INDEX "IDX_conversations_activity" ON "conversations" ("updated_at" DESC)`,
  `CREATE TABLE "chat_attachments" (
        "id" uuid NOT NULL,
        "conversation_id" uuid NOT NULL,
        "content_type" character varying(32) NOT NULL,
        "size_bytes" integer NOT NULL,
        "bytes" bytea NOT NULL,
        "created_at" ${TS} NOT NULL DEFAULT now(),
        CONSTRAINT "PK_chat_attachments" PRIMARY KEY ("id"),
        CONSTRAINT "FK_chat_attachments_conversation" FOREIGN KEY ("conversation_id")
          REFERENCES "conversations"("id") ON DELETE CASCADE
      )`,
  `CREATE INDEX "IDX_chat_attachments_conversation" ON "chat_attachments" ("conversation_id")`,
];

const MESSAGES = [
  `CREATE TABLE "conversation_messages" (
        "id" uuid NOT NULL,
        "conversation_id" uuid NOT NULL,
        "seq" bigint GENERATED ALWAYS AS IDENTITY,
        "channel" character varying(16) NOT NULL,
        "direction" character varying(3) NOT NULL,
        "author" character varying(8) NOT NULL,
        "body" text,
        "attachment_id" uuid,
        "external_id" character varying(128),
        "status" character varying(12) NOT NULL,
        "reply_to" uuid,
        "staff_id" uuid,
        "attempts" integer NOT NULL DEFAULT 0,
        "lease_until" ${TS},
        "provider_message_id" character varying(128),
        "failure" character varying(32),
        "created_at" ${TS} NOT NULL DEFAULT now(),
        "sent_at" ${TS},
        CONSTRAINT "PK_conversation_messages" PRIMARY KEY ("id"),
        CONSTRAINT "FK_conversation_messages_conversation" FOREIGN KEY ("conversation_id")
          REFERENCES "conversations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_conversation_messages_attachment" FOREIGN KEY ("attachment_id")
          REFERENCES "chat_attachments"("id"),
        CONSTRAINT "CK_conversation_messages_direction" CHECK ("direction" IN ('IN', 'OUT')),
        CONSTRAINT "CK_conversation_messages_author" CHECK ("author" IN ('CUSTOMER', 'AGENT', 'STAFF', 'SYSTEM')),
        CONSTRAINT "CK_conversation_messages_body" CHECK ("body" IS NULL OR char_length("body") <= 4096),
        CONSTRAINT "CK_conversation_messages_status" CHECK (
          ("direction" = 'IN' AND "status" IN (${IN_STATES}))
          OR ("direction" = 'OUT' AND "status" IN (${OUT_STATES}))
        )
      )`,
  `CREATE UNIQUE INDEX "UQ_conversation_messages_external" ON "conversation_messages" ("channel", "external_id") WHERE "direction" = 'IN'`,
  `CREATE UNIQUE INDEX "UQ_conversation_messages_reply" ON "conversation_messages" ("reply_to", "author") WHERE "reply_to" IS NOT NULL`,
  `CREATE INDEX "IDX_conversation_messages_inbound" ON "conversation_messages" ("conversation_id", "seq") WHERE "direction" = 'IN' AND "status" IN ('PENDING', 'PROCESSING')`,
  `CREATE INDEX "IDX_conversation_messages_conversation" ON "conversation_messages" ("conversation_id", "seq")`,
  `CREATE INDEX "IDX_conversation_messages_sending" ON "conversation_messages" ("lease_until") WHERE "direction" = 'OUT' AND "status" = 'SENDING'`,
];

const SETTINGS = [
  `CREATE TABLE "channel_settings" (
        "id" smallint NOT NULL,
        "agent_enabled" boolean NOT NULL DEFAULT true,
        "changed_at" ${TS} NOT NULL DEFAULT now(),
        "changed_by" uuid,
        CONSTRAINT "PK_channel_settings" PRIMARY KEY ("id"),
        CONSTRAINT "CK_channel_settings_single" CHECK ("id" = 1)
      )`,
  `INSERT INTO "channel_settings" ("id") VALUES (1)`,
  `CREATE TABLE "simulator_deliveries" (
        "id" uuid NOT NULL,
        "provider_message_id" character varying(128) NOT NULL,
        "to_phone" character varying(16) NOT NULL,
        "body" text NOT NULL,
        "created_at" ${TS} NOT NULL DEFAULT now(),
        CONSTRAINT "PK_simulator_deliveries" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_simulator_deliveries_provider" UNIQUE ("provider_message_id")
      )`,
];

// `retention_runs` la crea la migración 1795300000001, que corre antes.
const RETENTION_UP = [
  `ALTER TABLE "retention_runs" ADD COLUMN "conversations_deleted" integer NOT NULL DEFAULT 0`,
  `ALTER TABLE "retention_runs" ADD COLUMN "conversations_held_by_case" integer NOT NULL DEFAULT 0`,
];

const UP = [...CONVERSATIONS, ...MESSAGES, ...SETTINGS, ...RETENTION_UP];

// Orden inverso: primero lo que depende de `conversations`.
const DOWN = [
  `ALTER TABLE "retention_runs" DROP COLUMN "conversations_held_by_case"`,
  `ALTER TABLE "retention_runs" DROP COLUMN "conversations_deleted"`,
  `DROP TABLE "simulator_deliveries"`,
  `DROP TABLE "channel_settings"`,
  `DROP TABLE "conversation_messages"`,
  `DROP TABLE "chat_attachments"`,
  `DROP TABLE "conversations"`,
];

// Canal de chat: conversaciones, mensajes, adjuntos privados, interruptor del agente y el simulador (D1, D12).
export class CreateConversations1795400000001 implements MigrationInterface {
  name = 'CreateConversations1795400000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const sql of UP) await queryRunner.query(sql);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const sql of DOWN) await queryRunner.query(sql);
  }
}
