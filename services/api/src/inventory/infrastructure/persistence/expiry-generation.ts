import type { EntityManager } from 'typeorm';
import { parseExpireKey } from '../../domain/value-objects/expire-key.js';
import { EXPIRE_RETRY_SECONDS } from '../../domain/value-objects/reservation-values.js';
import { rowsOf } from './inventory.rows.js';

// Solo escribe si el vencimiento de la clave es el vigente de la fila y su generación es la de la fila.
const ADVANCE = `
  UPDATE stock_reservations
  SET expire_attempts = expire_attempts + 1, expire_retry_at = $4, updated_at = $5
  WHERE id = $1 AND expire_attempts = $2 AND status IN ('ACTIVE','FROZEN')
    AND floor(extract(epoch FROM CASE status WHEN 'ACTIVE' THEN expires_at ELSE frozen_until END) * 1000) = $3
  RETURNING id`;

// El único auxiliar que avanza la generación del vencimiento (D4 «Avanzar la generación»): lo usan el
// manejador, cuando un EXPIRE queda NOT_DUE, y `failed()`, cuando un EXPIRE agota sus reintentos.
// Devuelve si actualizó la fila.
export async function advanceExpiryGeneration(
  manager: EntityManager,
  key: string,
  resolvedAt: Date
): Promise<boolean> {
  const parsed = parseExpireKey(key);
  if (!parsed) return false;
  const retryAt = new Date(resolvedAt.getTime() + EXPIRE_RETRY_SECONDS * 1000);
  const result: unknown = await manager.query(ADVANCE, [
    parsed.reservationId,
    parsed.generation,
    parsed.dueAtMs,
    retryAt,
    resolvedAt,
  ]);
  return rowsOf(result).length > 0;
}
