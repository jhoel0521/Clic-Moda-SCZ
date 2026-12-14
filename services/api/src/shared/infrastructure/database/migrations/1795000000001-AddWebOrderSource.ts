import type { MigrationInterface, QueryRunner } from 'typeorm';

const DROP_CHECK = `ALTER TABLE "orders" DROP CONSTRAINT "CK_orders_source"`;
const addCheck = (sources: string): string =>
  `ALTER TABLE "orders" ADD CONSTRAINT "CK_orders_source" CHECK ("source" IN (${sources}))`;

// Pedidos de la tienda web: el origen `WEB` se suma a los dos anteriores (D2).
export class AddWebOrderSource1795000000001 implements MigrationInterface {
  name = 'AddWebOrderSource1795000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(DROP_CHECK);
    await queryRunner.query(addCheck(`'AGENT','STAFF','WEB'`));
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const rows: { count: string }[] = await queryRunner.query(
      `SELECT count(*) FROM orders WHERE source = 'WEB'`
    );
    const total = Number(rows[0].count);
    if (total > 0) throw new Error(`Hay ${total} pedidos WEB: no se puede volver atrás`);
    await queryRunner.query(DROP_CHECK);
    await queryRunner.query(addCheck(`'AGENT','STAFF'`));
  }
}
