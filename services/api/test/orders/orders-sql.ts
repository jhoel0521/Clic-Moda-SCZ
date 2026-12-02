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

// Una variante real, activa y publicada, para las líneas de un pedido; devuelve su id.
export async function insertOrderVariant(db: DataSource): Promise<string> {
  const sku = `SKU-${randomUUID().slice(0, 8)}`;
  return (await insertVariant(db, { productName: 'Zapato de pedido', sku })).value;
}
