import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import type { BoardOrderSpec } from '../../src/orders/testing/dispatch-board.reader.contract.js';
import { insertOrderVariant, seedDeskOrder } from './orders-sql.js';

// La nota del almacén y el problema abierto de un pedido ya sembrado: son columnas de `orders` que
// `seedDeskOrder` no escribe. La persona del problema es una cualquiera (no tiene clave foránea).
async function annotate(db: DataSource, id: string, input: BoardOrderSpec): Promise<void> {
  if (input.note !== undefined) {
    await db.query('UPDATE orders SET warehouse_note = $2 WHERE id = $1', [id, input.note]);
  }
  const { problem } = input;
  if (!problem) return;
  await db.query(
    `UPDATE orders SET problem_kind = $2, problem_note = $3, problem_at = $4, problem_by = $5
     WHERE id = $1`,
    [id, problem.kind, problem.note, problem.at, randomUUID()]
  );
}

// Siembra un pedido del tablero: el pedido de la lista con `seedDeskOrder` y, encima, su nota y su
// problema. Devuelve su id y su número.
export async function seedBoardOrder(
  db: DataSource,
  input: BoardOrderSpec
): Promise<{ id: string; number: number }> {
  const seeded = await seedDeskOrder(db, input.order);
  await annotate(db, seeded.id, input);
  return seeded;
}

// El comando de ingreso de la línea de un pedido que dejaría `EnqueueOrderReturnUseCase` (D6): su clave
// es `order-return:<orderId>:<lineNo>` para el cierre y `order-refund:<orderId>:<refundNo>:<lineNo>`
// para una devolución que aparta pares (order-refunds D5). El pedido no necesita existir: la clave es
// solo texto. Un comando resuelto lleva su hora; uno rechazado, su motivo.
export async function insertReturnCommand(
  db: DataSource,
  input: {
    orderId: string;
    lineNo: number;
    status: 'PENDING' | 'APPLIED' | 'REJECTED';
    refundNo?: number | null;
  }
): Promise<void> {
  const variantId = await insertOrderVariant(db);
  const resolved = input.status === 'PENDING' ? null : new Date();
  const rejected = input.status === 'REJECTED' ? 'NOT_APPLICABLE' : null;
  const { orderId, lineNo, refundNo } = input;
  const key =
    refundNo === undefined || refundNo === null
      ? `order-return:${orderId}:${lineNo}`
      : `order-refund:${orderId}:${refundNo}:${lineNo}`;
  await db.query(
    `INSERT INTO stock_commands (id, variant_id, type, type_code, quantity, reason, operator,
       idempotency_key, request_hash, status, resolved_at, reject_reason)
     VALUES ($1, $2, 'RECEIVE', 'CUSTOMER_RETURN', 1, 'Devolución pedido de prueba', 'u-1', $3,
       repeat('a', 64), $4, $5, $6)`,
    [...[randomUUID(), variantId, key], ...[input.status, resolved, rejected]]
  );
}
