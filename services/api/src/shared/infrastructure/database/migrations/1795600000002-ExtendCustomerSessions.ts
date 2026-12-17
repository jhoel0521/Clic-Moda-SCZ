import type { MigrationInterface, QueryRunner } from 'typeorm';

// Las sesiones que aún no vencieron pasan del plazo fijo de 30 días al tope de 100 años (D11): desde
// ahora solo cuenta el plazo sin uso. Las que ya vencieron se dejan como están, vencidas.
const UP = [
  `UPDATE "customer_sessions" SET "expires_at" = "created_at" + interval '36500 days'
        WHERE "expires_at" > now()`,
  // El borrado de las que llevan un año sin uso lee esta columna, que antes no tenía índice.
  `CREATE INDEX "IDX_customer_sessions_last_active" ON "customer_sessions" ("last_active_at")`,
];

// Solo recalcula el plazo desde que se abrió la sesión: no falla con ninguna fila. Una sesión de más de
// 30 días queda vencida, que es lo que la versión anterior hacía con ella.
const DOWN = [
  `DROP INDEX "IDX_customer_sessions_last_active"`,
  `UPDATE "customer_sessions" SET "expires_at" = "created_at" + interval '30 days'
        WHERE "expires_at" > "created_at" + interval '30 days'`,
];

// Sesión de la clienta sin tope fijo: plazo e índice (D11).
export class ExtendCustomerSessions1795600000002 implements MigrationInterface {
  name = 'ExtendCustomerSessions1795600000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const sql of UP) await queryRunner.query(sql);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const sql of DOWN) await queryRunner.query(sql);
  }
}
