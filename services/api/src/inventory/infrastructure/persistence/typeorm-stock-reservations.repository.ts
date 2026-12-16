import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { rowsOf } from '../../../shared/infrastructure/database/rows-of.js';
import type {
  DueReservation,
  HolderReservationRow,
  StockReservationsRepository,
} from '../../domain/stock-reservations.repository.port.js';
import type {
  ReservationRejectReason,
  ReservationStatus,
} from '../../domain/value-objects/reservation-values.js';

// Una reserva viva cuenta como retenida desde 60 s después de su vencimiento (D4 «Vigilancia»).
const OVERDUE_AFTER_SECONDS = 60;

interface LockedRow {
  id: string;
  status: string;
  expires_at: Date | null;
  frozen_until: Date | null;
}

interface HolderRow {
  id: string;
  line_no: number;
  status: string;
  reject_reason: string | null;
  expires_at: Date | null;
  frozen_until: Date | null;
  sale_failed: boolean;
  sale_pending: boolean;
}

const LOCK_REQUESTED = `
  SELECT id, status, expires_at, frozen_until FROM stock_reservations
  WHERE id = ANY($1::uuid[]) AND holder_ref = $2 ORDER BY id FOR UPDATE`;

// Solo las ACTIVE pasan a FROZEN, sin plazo: una FROZEN no cambia (D1).
const FREEZE_ACTIVE = `
  UPDATE stock_reservations
  SET status = 'FROZEN', frozen_until = NULL, expire_attempts = 0, expire_retry_at = NULL, updated_at = $2
  WHERE id = ANY($1::uuid[]) AND status = 'ACTIVE'`;

// «En cobro» (D3): cada UPDATE toma el candado de la fila, así que compite con el barrido en el mismo
// orden: si el EXPIRE ya cerró la reserva, `status = 'ACTIVE'` ya no se cumple (se vuelve a evaluar tras
// esperar el candado) y no revive; si el UPDATE va primero, el EXPIRE ve el vencimiento nuevo (NOT_DUE).
const HOLD_FOR_COLLECTION = `
  UPDATE stock_reservations
  SET held_since = COALESCE(held_since, $2::timestamptz),
      expires_at = GREATEST(expires_at, COALESCE(held_since, $2::timestamptz) + make_interval(secs => $3)),
      updated_at = $2
  WHERE holder_ref = $1 AND status = 'ACTIVE' AND expires_at > $2
  RETURNING id`;

const RELEASE_COLLECTION_HOLD = `
  UPDATE stock_reservations
  SET expires_at = LEAST(expires_at, $2::timestamptz + make_interval(secs => $3)), updated_at = $2
  WHERE holder_ref = $1 AND status = 'ACTIVE' AND expires_at > $2 AND held_since IS NOT NULL
  RETURNING id`;

const EXTEND_FOR_ATTACHMENT = `
  UPDATE stock_reservations
  SET expires_at = LEAST(
        expires_at + make_interval(secs => $3),
        COALESCE(held_since + make_interval(secs => $4), 'infinity'::timestamptz)),
      attachment_extended_at = $2, updated_at = $2
  WHERE holder_ref = $1 AND status = 'ACTIVE' AND expires_at > $2 AND attachment_extended_at IS NULL
    AND (held_since IS NULL OR expires_at < held_since + make_interval(secs => $4))
  RETURNING id`;

// Las ACTIVE vencidas sin EXPIRE pendiente y sin espera por delante, por hora de vencimiento (D4,
// paso 1). Una FROZEN no vence nunca.
const DUE = `
  SELECT id, variant_id, units, expires_at AS due_at, expire_attempts AS generation
  FROM stock_reservations r
  WHERE status = 'ACTIVE' AND expires_at <= $1
    AND (expire_retry_at IS NULL OR expire_retry_at <= $1)
    AND NOT EXISTS (SELECT 1 FROM stock_commands c
                    WHERE c.reservation_id = r.id AND c.type = 'EXPIRE' AND c.status = 'PENDING')
  ORDER BY due_at LIMIT $2`;

interface DueRow {
  id: string;
  variant_id: string;
  units: number;
  due_at: Date;
  generation: number;
}

// Retenidas (D4 «Vigilancia»): las ACTIVE vencidas hace 60 s o más, o las vivas con un RELEASE
// agotado. Una FROZEN no cuenta por su hora.
const OVERDUE = `
  SELECT count(*)::int AS n FROM stock_reservations r
  WHERE (r.status = 'ACTIVE' AND r.expires_at <= $1)
     OR (r.status IN ('ACTIVE','FROZEN')
         AND EXISTS (SELECT 1 FROM stock_commands c
                     WHERE c.reservation_id = r.id AND c.type = 'RELEASE' AND c.status = 'REJECTED'
                       AND c.reject_reason = 'PROCESSING_FAILED'))`;

// `sale_pending`: existe un SELL PENDING de la reserva, o sea, su venta sigue en camino (D4).
const BY_HOLDER = `
  SELECT r.id, r.line_no, r.status, r.reject_reason, r.expires_at, r.frozen_until, r.sale_failed,
         EXISTS (SELECT 1 FROM stock_commands c
                 WHERE c.reservation_id = r.id AND c.type = 'SELL' AND c.status = 'PENDING') AS sale_pending
  FROM stock_reservations r WHERE r.holder_ref = $1 ORDER BY r.line_no, r.created_at`;

// ACTIVE que no venció, o cualquier FROZEN: lo único que se puede congelar (D1).
const freezable = (row: LockedRow, now: Date): boolean => {
  if (row.status === 'FROZEN') return true;
  return (
    row.status === 'ACTIVE' && row.expires_at !== null && row.expires_at.getTime() > now.getTime()
  );
};

@Injectable()
export class TypeOrmStockReservationsRepository implements StockReservationsRepository {
  constructor(private readonly dataSource: DataSource) {}

  // Todas o ninguna (D3): si alguna falta, es de otro titular o no se puede congelar, no cambia nada.
  async freezeAll(holderRef: string, reservationIds: string[], now: Date): Promise<boolean> {
    const ids = [...new Set(reservationIds)];
    if (ids.length === 0) return true;
    return this.dataSource.transaction(async (manager) => {
      const rows = await this.lockRequested(manager, holderRef, ids);
      if (!this.allFreezable(rows, ids, now)) return false;
      await manager.query(FREEZE_ACTIVE, [ids, now]);
      return true;
    });
  }

  holdForCollection(holderRef: string, now: Date, capSeconds: number): Promise<number> {
    return this.write(HOLD_FOR_COLLECTION, [holderRef, now, capSeconds]);
  }

  releaseCollectionHold(holderRef: string, now: Date, ttlSeconds: number): Promise<number> {
    return this.write(RELEASE_COLLECTION_HOLD, [holderRef, now, ttlSeconds]);
  }

  extendForAttachment(
    holderRef: string,
    now: Date,
    extension: { seconds: number; capSeconds: number }
  ): Promise<number> {
    return this.write(EXTEND_FOR_ATTACHMENT, [
      ...[holderRef, now, extension.seconds, extension.capSeconds],
    ]);
  }

  // TypeORM devuelve `[filas, cantidad]` en un UPDATE ... RETURNING de PostgreSQL.
  private async write(sql: string, params: unknown[]): Promise<number> {
    return rowsOf(await this.dataSource.query(sql, params)).length;
  }

  async findByHolder(holderRef: string): Promise<HolderReservationRow[]> {
    const rows: HolderRow[] = await this.dataSource.query(BY_HOLDER, [holderRef]);
    return rows.map((row) => ({
      reservationId: row.id,
      lineNo: row.line_no,
      status: row.status as ReservationStatus,
      rejectReason: row.reject_reason as ReservationRejectReason | null,
      expiresAt: row.expires_at,
      frozenUntil: row.frozen_until,
      saleFailed: row.sale_failed,
      salePending: row.sale_pending,
    }));
  }

  async findDue(now: Date, limit: number): Promise<DueReservation[]> {
    const rows: DueRow[] = await this.dataSource.query(DUE, [now, limit]);
    return rows.map((row) => ({
      reservationId: row.id,
      variantId: row.variant_id,
      units: row.units,
      dueAt: row.due_at,
      generation: row.generation,
    }));
  }

  // Aparta la reserva del barrido hasta `until` tras un encolado fallido (D4).
  async deferExpiry(reservationId: string, until: Date): Promise<void> {
    await this.dataSource.query(
      'UPDATE stock_reservations SET expire_retry_at = $2, updated_at = now() WHERE id = $1',
      [reservationId, until]
    );
  }

  async overdueCount(now: Date): Promise<number> {
    const limit = new Date(now.getTime() - OVERDUE_AFTER_SECONDS * 1000);
    const rows: { n: number }[] = await this.dataSource.query(OVERDUE, [limit]);
    return rows[0]?.n ?? 0;
  }

  private lockRequested(
    manager: EntityManager,
    holderRef: string,
    ids: string[]
  ): Promise<LockedRow[]> {
    return manager.query(LOCK_REQUESTED, [ids, holderRef]);
  }

  private allFreezable(rows: LockedRow[], ids: string[], now: Date): boolean {
    return rows.length === ids.length && rows.every((row) => freezable(row, now));
  }
}
