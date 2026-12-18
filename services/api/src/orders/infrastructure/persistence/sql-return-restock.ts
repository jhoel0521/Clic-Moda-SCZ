import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { RestockRef, ReturnRestockPort } from '../../application/ports/return-restock.port.js';
import type { RestockCommandStatus } from '../../domain/restock-state.js';

// La clave del comando de ingreso de un par (D6; order-refunds D5). La arma `inventory`; aquí solo se
// lee: la de un cierre no lleva número de devolución, y la de una devolución sí.
const keyOf = (orderId: string, { refundNo, lineNo }: RestockRef): string =>
  refundNo === null
    ? `order-return:${orderId}:${lineNo}`
    : `order-refund:${orderId}:${refundNo}:${lineNo}`;

// Los estados que `stock_commands.status` admite (`CK_stock_commands_status`): son los de
// `RestockCommandStatus`, uno a uno.
const STATUSES: readonly RestockCommandStatus[] = ['PENDING', 'APPLIED', 'REJECTED'];

const isStatus = (value: string): value is RestockCommandStatus =>
  STATUSES.some((status) => status === value);

const STATUS_OF = `
  SELECT idempotency_key, status
  FROM stock_commands
  WHERE idempotency_key = ANY($1::text[])`;

// Lectura SQL de solo lectura sobre `stock_commands`, de `inventory` (patrón `SqlShelfLocations`): `orders`
// no importa código de ese contexto. Una sola consulta para todas las referencias.
@Injectable()
export class SqlReturnRestock implements ReturnRestockPort {
  constructor(private readonly dataSource: DataSource) {}

  async statusOf(
    orderId: string,
    refs: readonly RestockRef[]
  ): Promise<(RestockCommandStatus | null)[]> {
    if (refs.length === 0) return [];
    const keys = refs.map((ref) => keyOf(orderId, ref));
    const rows: { idempotency_key: string; status: string }[] = await this.dataSource.query(
      STATUS_OF,
      [keys]
    );
    const byKey = new Map(rows.map((row) => [row.idempotency_key, row.status]));
    return keys.map((key) => {
      const status = byKey.get(key);
      return status !== undefined && isStatus(status) ? status : null;
    });
  }
}
