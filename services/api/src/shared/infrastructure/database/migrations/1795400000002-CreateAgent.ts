import type { MigrationInterface, QueryRunner } from 'typeorm';

const TS = 'TIMESTAMP WITH TIME ZONE';
const KEYS = `'ENVIOS', 'PAGOS', 'CAMBIOS', 'TALLAS', 'HORARIOS', 'DIRECCION'`;

const RUNS = [
  `CREATE TABLE "agent_runs" (
        "id" uuid NOT NULL,
        "conversation_id" uuid NOT NULL,
        "inbound_message_id" uuid NOT NULL,
        "outcome" character varying(8) NOT NULL,
        "handoff_reason" character varying(32),
        "tool_steps" integer NOT NULL DEFAULT 0,
        "model_calls" integer NOT NULL DEFAULT 0,
        "latency_ms" integer NOT NULL DEFAULT 0,
        "draft" text,
        "findings" jsonb,
        "created_at" ${TS} NOT NULL DEFAULT now(),
        CONSTRAINT "PK_agent_runs" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_agent_runs_inbound" UNIQUE ("inbound_message_id"),
        CONSTRAINT "CK_agent_runs_outcome" CHECK ("outcome" IN ('REPLY', 'DRAFT', 'HANDOFF')),
        CONSTRAINT "FK_agent_runs_conversation" FOREIGN KEY ("conversation_id")
          REFERENCES "conversations"("id") ON DELETE CASCADE
      )`,
  `CREATE INDEX "IDX_agent_runs_conversation_day" ON "agent_runs" ("conversation_id", "created_at")`,
];

const CALLS = [
  `CREATE TABLE "agent_model_calls" (
        "id" uuid NOT NULL,
        "run_id" uuid NOT NULL,
        "request" jsonb,
        "response" jsonb,
        "input_tokens" integer NOT NULL DEFAULT 0,
        "cached_tokens" integer NOT NULL DEFAULT 0,
        "output_tokens" integer NOT NULL DEFAULT 0,
        "cost_micro_usd" bigint NOT NULL DEFAULT 0,
        "latency_ms" integer NOT NULL DEFAULT 0,
        "error" character varying(64),
        "created_at" ${TS} NOT NULL DEFAULT now(),
        CONSTRAINT "PK_agent_model_calls" PRIMARY KEY ("id"),
        CONSTRAINT "FK_agent_model_calls_run" FOREIGN KEY ("run_id")
          REFERENCES "agent_runs"("id") ON DELETE CASCADE
      )`,
  `CREATE INDEX "IDX_agent_model_calls_created" ON "agent_model_calls" ("created_at")`,
  `CREATE INDEX "IDX_agent_model_calls_run" ON "agent_model_calls" ("run_id")`,
  `CREATE TABLE "agent_tool_calls" (
        "id" uuid NOT NULL,
        "run_id" uuid NOT NULL,
        "conversation_id" uuid NOT NULL,
        "name" character varying(32) NOT NULL,
        "arguments" jsonb,
        "valid" boolean NOT NULL,
        "result" jsonb,
        "created_at" ${TS} NOT NULL DEFAULT now(),
        CONSTRAINT "PK_agent_tool_calls" PRIMARY KEY ("id"),
        CONSTRAINT "FK_agent_tool_calls_run" FOREIGN KEY ("run_id")
          REFERENCES "agent_runs"("id") ON DELETE CASCADE
      )`,
  `CREATE INDEX "IDX_agent_tool_calls_conversation" ON "agent_tool_calls" ("conversation_id", "created_at")`,
  `CREATE INDEX "IDX_agent_tool_calls_run" ON "agent_tool_calls" ("run_id")`,
];

const TEXTS = [
  `CREATE TABLE "agent_texts" (
        "key" character varying(16) NOT NULL,
        "body" text NOT NULL,
        "updated_at" ${TS} NOT NULL DEFAULT now(),
        "updated_by" uuid,
        CONSTRAINT "PK_agent_texts" PRIMARY KEY ("key"),
        CONSTRAINT "CK_agent_texts_key" CHECK ("key" IN (${KEYS})),
        CONSTRAINT "CK_agent_texts_body" CHECK (char_length("body") <= 4000)
      )`,
];

const RETENTION_UP = [
  `ALTER TABLE "retention_runs" ADD COLUMN IF NOT EXISTS "agent_logs_cleared" integer NOT NULL DEFAULT 0`,
];

const UP = [...RUNS, ...CALLS, ...TEXTS, ...RETENTION_UP];

// Orden inverso: primero lo que depende de `agent_runs`.
const DOWN = [
  `ALTER TABLE "retention_runs" DROP COLUMN IF EXISTS "agent_logs_cleared"`,
  `DROP TABLE "agent_texts"`,
  `DROP TABLE "agent_tool_calls"`,
  `DROP TABLE "agent_model_calls"`,
  `DROP TABLE "agent_runs"`,
];

// Agente de ventas: corridas, llamadas al modelo, llamadas a herramientas (el libro de hechos) y los textos
// del negocio (D1). Ninguna tabla guarda el teléfono ni el nombre del contacto.
export class CreateAgent1795400000002 implements MigrationInterface {
  name = 'CreateAgent1795400000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const sql of UP) await queryRunner.query(sql);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const sql of DOWN) await queryRunner.query(sql);
  }
}
