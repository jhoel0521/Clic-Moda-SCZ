import type { MigrationInterface, QueryRunner } from 'typeorm';

// Color de la foto (D12): el texto de una variante del producto; nulo = vale para todos los colores. Las
// fotos que ya existen quedan sin color, así que todo se ve igual que antes hasta que se cargue el dato.
const UP = [
  `ALTER TABLE "product_photos" ADD COLUMN "color" varchar(30)`,
  `ALTER TABLE "product_photos" ADD CONSTRAINT "CK_product_photos_color" CHECK ("color" <> '')`,
];

const DOWN = [
  `ALTER TABLE "product_photos" DROP CONSTRAINT "CK_product_photos_color"`,
  `ALTER TABLE "product_photos" DROP COLUMN "color"`,
];

export class AddPhotoColor1795500000002 implements MigrationInterface {
  name = 'AddPhotoColor1795500000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const sql of UP) await queryRunner.query(sql);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const sql of DOWN) await queryRunner.query(sql);
  }
}
