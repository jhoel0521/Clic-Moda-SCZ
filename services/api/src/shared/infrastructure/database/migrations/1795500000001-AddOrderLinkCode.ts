import { randomBytes } from 'node:crypto';
import type { MigrationInterface, QueryRunner } from 'typeorm';

// Código de enlace del pedido (D8): 10 caracteres al azar (50 bits) con el alfabeto de Crockford, único
// y obligatorio. Los pedidos que ya existen lo reciben AQUÍ, en tandas. Una migración no puede importar
// código del proyecto (las pruebas la cargan como .ts nativo), así que repite lo que hace
// `OrderLinkCode.generate()`: 7 bytes y sus primeros 50 bits en grupos de 5.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const BATCH = 500;

function newCode(): string {
  const bits = Array.from(randomBytes(7), (byte) => byte.toString(2).padStart(8, '0')).join('');
  const groups = bits.slice(0, 50).match(/.{5}/g) ?? [];
  return groups.map((group) => ALPHABET[Number.parseInt(group, 2)]).join('');
}

// Un código para cada id, distintos entre sí y de los ya dados (el índice único los vigila además).
function codesFor(ids: string[], used: Set<string>): string[] {
  return ids.map(() => {
    let code = newCode();
    while (used.has(code)) code = newCode();
    used.add(code);
    return code;
  });
}

async function fillCodes(queryRunner: QueryRunner): Promise<void> {
  const used = new Set<string>();
  for (;;) {
    const rows: { id: string }[] = await queryRunner.query(
      `SELECT "id" FROM "orders" WHERE "link_code" IS NULL ORDER BY "id" LIMIT ${BATCH}`
    );
    if (rows.length === 0) return;
    const ids = rows.map((row) => row.id);
    await queryRunner.query(
      `UPDATE "orders" SET "link_code" = given."code"
       FROM unnest($1::uuid[], $2::text[]) AS given("id", "code")
       WHERE "orders"."id" = given."id"`,
      [ids, codesFor(ids, used)]
    );
  }
}

export class AddOrderLinkCode1795500000001 implements MigrationInterface {
  name = 'AddOrderLinkCode1795500000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "orders" ADD COLUMN "link_code" varchar(10)`);
    await fillCodes(queryRunner);
    await queryRunner.query(`ALTER TABLE "orders" ALTER COLUMN "link_code" SET NOT NULL`);
    await queryRunner.query(
      `ALTER TABLE "orders" ADD CONSTRAINT "UQ_orders_link_code" UNIQUE ("link_code")`
    );
    await queryRunner.query(
      `ALTER TABLE "orders" ADD CONSTRAINT "CK_orders_link_code"
         CHECK ("link_code" ~ '^[0-9A-HJKMNP-TV-Z]{10}$')`
    );
  }

  // Se pierden los códigos: los enlaces cortos ya mandados dejan de abrir; los de id siguen.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "orders" DROP CONSTRAINT "CK_orders_link_code"`);
    await queryRunner.query(`ALTER TABLE "orders" DROP CONSTRAINT "UQ_orders_link_code"`);
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "link_code"`);
  }
}
