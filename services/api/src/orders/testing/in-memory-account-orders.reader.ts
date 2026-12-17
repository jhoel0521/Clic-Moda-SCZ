import { randomUUID } from 'node:crypto';
import type { AccountOrderRow, AccountOrdersReader } from '../domain/account-orders.reader.port.js';
import type { DeskRowLine } from '../domain/order-desk.reader.port.js';
import { OrderLinkCode } from '../domain/value-objects/order-link-code.vo.js';
import type { AccountOrderSpec } from './account-orders.reader.contract.js';
import type { DeskLineSpec } from './order-desk.reader.contract.js';

interface StoredOrder {
  accountId: string | null;
  row: AccountOrderRow;
}

// El menor vencimiento de las reservas activas de las líneas, o nulo.
function earliestExpiry(lines: readonly DeskLineSpec[]): Date | null {
  const active = lines.flatMap((line) =>
    line.reservation?.status === 'ACTIVE' ? [line.reservation.expiresAt.getTime()] : []
  );
  return active.length > 0 ? new Date(Math.min(...active)) : null;
}

const linesOf = (specs: readonly DeskLineSpec[]): DeskRowLine[] =>
  specs.map((line, index) => ({
    lineNo: index + 1,
    variantId: randomUUID(),
    sku: line.sku,
    units: line.units,
    priceCents: line.priceCents,
    status: line.status,
  }));

// Fake del puerto: la prueba siembra cada pedido con `seed`; `number` crece desde 1.
export class InMemoryAccountOrdersReader implements AccountOrdersReader {
  private readonly orders: StoredOrder[] = [];

  seedAccount(): string {
    return randomUUID();
  }

  seed(spec: AccountOrderSpec): { id: string; number: number; linkCode: string } {
    const [id, number] = [randomUUID(), this.orders.length + 1];
    const linkCode = OrderLinkCode.generate().value;
    const { status, createdAt } = spec;
    const row: AccountOrderRow = {
      ...{ id, linkCode, number, status, createdAt, deliveryMode: spec.deliveryMode ?? 'PICKUP' },
      deliveryStatus: spec.deliveryStatus ?? 'PENDING',
      expiresAt: earliestExpiry(spec.lines),
      lines: linesOf(spec.lines),
    };
    this.orders.push({ accountId: spec.accountId, row });
    return { id, number, linkCode };
  }

  async page(accountId: string, page: number, pageSize: number) {
    const mine = this.orders
      .filter((order) => order.accountId === accountId)
      .map((order) => order.row)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id));
    const start = (page - 1) * pageSize;
    const rows = mine.slice(start, start + pageSize);
    return { total: mine.length, rows: rows.map((row) => ({ ...row, lines: [...row.lines] })) };
  }
}
