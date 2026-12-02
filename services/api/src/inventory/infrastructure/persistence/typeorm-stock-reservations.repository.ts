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

  async findDue(_now: Date, _limit: number): Promise<DueReservation[]> {
    throw new Error('no implementado: tarea 5.4');
  }

  async deferExpiry(_reservationId: string, _until: Date): Promise<void> {
    throw new Error('no implementado: tarea 5.4');
  }

  async overdueCount(_now: Date): Promise<number> {
    throw new Error('no implementado: tarea 5.5');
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
