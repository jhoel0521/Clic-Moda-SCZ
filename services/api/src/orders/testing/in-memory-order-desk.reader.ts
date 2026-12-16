import { randomUUID } from 'node:crypto';
import type { DeskSearch } from '../domain/desk-query.js';
import type {
  DeskFilter,
  DeskRow,
  DeskRowLine,
  OrderDeskReader,
} from '../domain/order-desk.reader.port.js';
import type { DeskLineSpec, DeskOrderSpec } from './order-desk.reader.contract.js';

const AWAITING = new Set(['RESERVING', 'RESERVED', 'CONFIRMING']);
const WEB_HOLD = new Set(['RESERVING', 'RESERVED']);

// Un pedido sembrado: su fila y los nombres de producto de sus líneas (la búsqueda de texto los usa).
interface SeededOrder {
  row: DeskRow;
  productNames: string[];
  // La hora de la entrega, que la fila no lleva pero el orden de «entregados» usa.
  deliveredAt: Date | null;
}

// Fake del puerto: la prueba siembra cada pedido con `seed`; `number` crece desde 1 si no llega.
export class InMemoryOrderDeskReader implements OrderDeskReader {
  protected readonly orders: SeededOrder[] = [];
  private counter = 0;

  seed(input: DeskOrderSpec): { id: string; number: number } {
    const number = input.number ?? this.counter + 1;
    this.counter = Math.max(this.counter, number);
    const row = rowOf(input, number);
    const productNames = input.lines.map((line) => line.productName);
    this.orders.push({ row, productNames, deliveredAt: deliveredAtOf(input) });
    return { id: row.id, number };
  }

  async list(filter: DeskFilter): Promise<{ rows: DeskRow[]; total: number }> {
    const matching = this.orders
      .filter((order) => matchesScope(order.row, filter) && matchesSearch(order, filter.search))
      .sort(orderFor(filter))
      .map((order) => order.row);
    const start = (filter.page - 1) * filter.pageSize;
    const rows = matching.slice(start, start + filter.pageSize);
    return { rows: rows.map((row) => ({ ...row, lines: [...row.lines] })), total: matching.length };
  }

  async webHold(): Promise<{ pairs: number; orders: number }> {
    const held = this.orders
      .map((order) => order.row)
      .filter((row) => row.source === 'WEB' && WEB_HOLD.has(row.status));
    const pairs = held.reduce((sum, row) => sum + row.lines.reduce((n, l) => n + l.units, 0), 0);
    return { pairs, orders: held.length };
  }
}

// El menor vencimiento de las reservas activas de las líneas, o nulo.
function earliestExpiry(lines: DeskLineSpec[]): Date | null {
  const active = lines.flatMap((line) =>
    line.reservation?.status === 'ACTIVE' ? [line.reservation.expiresAt.getTime()] : []
  );
  return active.length > 0 ? new Date(Math.min(...active)) : null;
}

// La hora de la entrega de un pedido sembrado como entregado; nula en los demás pasos.
function deliveredAtOf(input: DeskOrderSpec): Date | null {
  if (input.deliveryStatus !== 'DELIVERED') return null;
  return input.deliveredAt ?? input.paidAt ?? input.createdAt;
}

const compare = (a: number, b: number): number => (a === b ? 0 : a < b ? -1 : 1);

// El orden de la lista: el de siempre, o el del paso de entrega pedido (D5). Un pedido sin la hora que
// ordena va al final, como `NULLS LAST` en la base.
function orderFor(filter: DeskFilter): (a: SeededOrder, b: SeededOrder) => number {
  if (filter.delivery === 'DELIVERED') {
    const time = (o: SeededOrder) => o.deliveredAt?.getTime() ?? -Infinity;
    return (a, b) => compare(time(b), time(a)) || b.row.number - a.row.number;
  }
  if (filter.delivery) {
    const time = (o: SeededOrder) => o.row.paidAt?.getTime() ?? Infinity;
    return (a, b) => compare(time(a), time(b)) || a.row.number - b.row.number;
  }
  const created = (o: SeededOrder) => o.row.createdAt.getTime();
  return (a, b) => compare(created(b), created(a)) || b.row.number - a.row.number;
}

function linesOf(input: DeskOrderSpec): DeskRowLine[] {
  return input.lines.map((line, index) => ({
    lineNo: index + 1,
    variantId: randomUUID(),
    sku: line.sku,
    units: line.units,
    priceCents: line.priceCents,
    status: line.status,
  }));
}

function rowOf(input: DeskOrderSpec, number: number): DeskRow {
  const lines = linesOf(input);
  return {
    id: randomUUID(),
    number,
    status: input.status,
    source: input.source,
    deliveryMode: input.deliveryMode ?? 'DELIVERY',
    totalCents: lines.reduce((sum, line) => sum + line.units * line.priceCents, 0),
    createdAt: input.createdAt,
    expiresAt: earliestExpiry(input.lines),
    attentionReason: input.attentionReason ?? null,
    paymentClaimedAt: input.paymentClaimedAt ?? null,
    paidAt: input.paidAt ?? null,
    deliveryStatus: input.deliveryStatus ?? 'PENDING',
    deliveryAddress: input.deliveryAddress ?? null,
    customerPhone: input.customer.phone,
    customerName: input.customer.name,
    recipientName: input.recipientName,
    lines,
  };
}

// Una búsqueda ya clasificada: el código, los dígitos del teléfono o el texto en los nombres y las líneas.
function matchesSearch(order: SeededOrder, search: DeskSearch | null): boolean {
  if (search === null) return true;
  const { row } = order;
  if (search.kind === 'code') return row.number === search.number;
  if (search.kind === 'phone') return row.customerPhone.includes(search.digits);
  const needle = search.text.toLowerCase();
  const haystack = [row.customerName, row.recipientName, ...order.productNames];
  haystack.push(...row.lines.map((line) => line.sku));
  return haystack.some((value) => value?.toLowerCase().includes(needle));
}

// El paso de entrega manda sobre el grupo; sin él, el grupo y `onlyPaid` de siempre.
function matchesScope(row: DeskRow, filter: DeskFilter): boolean {
  if (filter.delivery) return row.status === 'PAID' && row.deliveryStatus === filter.delivery;
  if (filter.onlyPaid) return row.status === 'PAID';
  if (filter.group === 'awaiting') return AWAITING.has(row.status);
  if (filter.group === 'attention') return row.attentionReason !== null;
  if (filter.group === 'paid') return row.status === 'PAID';
  return true;
}
