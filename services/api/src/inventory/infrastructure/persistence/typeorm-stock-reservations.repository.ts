import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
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
}

const LOCK_REQUESTED = `
  SELECT id, status, expires_at, frozen_until FROM stock_reservations
  WHERE id = ANY($1::uuid[]) AND holder_ref = $2 ORDER BY id FOR UPDATE`;

// Solo las ACTIVE pasan a FROZEN: una FROZEN vigente conserva su plazo y su estado de vencimiento (D3).
const FREEZE_ACTIVE = `
  UPDATE stock_reservations
  SET status = 'FROZEN', frozen_until = $2, expire_attempts = 0, expire_retry_at = NULL, updated_at = $3
  WHERE id = ANY($1::uuid[]) AND status = 'ACTIVE'`;

// Vencidas sin EXPIRE pendiente y sin espera por delante, por hora de vencimiento (D4, paso 1).
const DUE = `
  SELECT id, variant_id, units,
         CASE status WHEN 'ACTIVE' THEN expires_at ELSE frozen_until END AS due_at,
         expire_attempts AS generation
  FROM stock_reservations r
  WHERE ((status = 'ACTIVE' AND expires_at <= $1) OR (status = 'FROZEN' AND frozen_until <= $1))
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

// Retenidas (D4 «Vigilancia»): vivas vencidas hace 60 s o más, o con un RELEASE agotado.
const OVERDUE = `
  SELECT count(*)::int AS n FROM stock_reservations r
  WHERE r.status IN ('ACTIVE','FROZEN')
    AND ((CASE r.status WHEN 'ACTIVE' THEN r.expires_at ELSE r.frozen_until END) <= $1
         OR EXISTS (SELECT 1 FROM stock_commands c
                    WHERE c.reservation_id = r.id AND c.type = 'RELEASE' AND c.status = 'REJECTED'
                      AND c.reject_reason = 'PROCESSING_FAILED'))`;

const BY_HOLDER = `
  SELECT id, line_no, status, reject_reason, expires_at, frozen_until, sale_failed
  FROM stock_reservations WHERE holder_ref = $1 ORDER BY line_no, created_at`;

// ACTIVE sin vencer o FROZEN dentro de su plazo: lo único que se puede congelar.
const freezable = (row: LockedRow, now: Date): boolean => {
  const due = row.status === 'ACTIVE' ? row.expires_at : row.frozen_until;
  const live = row.status === 'ACTIVE' || row.status === 'FROZEN';
  return live && due !== null && due.getTime() > now.getTime();
};

@Injectable()
export class TypeOrmStockReservationsRepository implements StockReservationsRepository {
  constructor(private readonly dataSource: DataSource) {}

  // Todas o ninguna (D3): si alguna falta, es de otro titular o no se puede congelar, no cambia nada.
  async freezeAll(
    holderRef: string,
    reservationIds: string[],
    now: Date,
    holdSeconds: number
  ): Promise<boolean> {
    const ids = [...new Set(reservationIds)];
    if (ids.length === 0) return true;
    return this.dataSource.transaction(async (manager) => {
      const rows = await this.lockRequested(manager, holderRef, ids);
      if (!this.allFreezable(rows, ids, now)) return false;
      await this.freezeActive(manager, ids, new Date(now.getTime() + holdSeconds * 1000), now);
      return true;
    });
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

  private async freezeActive(
    manager: EntityManager,
    ids: string[],
    frozenUntil: Date,
    now: Date
  ): Promise<void> {
    await manager.query(FREEZE_ACTIVE, [ids, frozenUntil, now]);
  }
}
