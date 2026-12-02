import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { insertVariant } from '../inventory/inventory-sql.js';

let phoneSequence = 0;

// Una clienta real (los pedidos tienen clave foránea hacia `customers`); devuelve su id.
export async function insertCustomer(db: DataSource): Promise<string> {
  const id = randomUUID();
  const phone = `+5917${String(++phoneSequence).padStart(7, '0')}`;
  await db.query('INSERT INTO customers (id, phone) VALUES ($1, $2)', [id, phone]);
  return id;
}

// Una variante real, activa y publicada, para las líneas de un pedido; devuelve su id. Cada una en
// su propio producto, porque talla y color no se repiten dentro de un producto.
export async function insertOrderVariant(db: DataSource): Promise<string> {
  const suffix = randomUUID().slice(0, 8);
  const info = { productName: `Zapato de pedido ${suffix}`, sku: `SKU-${suffix}` };
  return (await insertVariant(db, info)).value;
}
