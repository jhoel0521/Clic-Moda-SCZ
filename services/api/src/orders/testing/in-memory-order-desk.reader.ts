import { randomUUID } from 'node:crypto';
import type { DeskSearch } from '../domain/desk-query.js';
import type {
  DeskDelivery,
  DeskFilter,
  DeskRefundDue,
  DeskRow,
  DeskRowLine,
  OrderDeskReader,
} from '../domain/order-desk.reader.port.js';
import type { DeliveryStatus } from '../domain/value-objects/order-values.js';
import type { DeskLineSpec, DeskOrderSpec, DeskRefundSpec } from './order-desk.reader.contract.js';

const AWAITING = new Set(['RESERVING', 'RESERVED', 'CONFIRMING']);
const WEB_HOLD = new Set(['RESERVING', 'RESERVED']);

const OPEN_STEPS = new Set<DeliveryStatus>(['PENDING', 'PREPARED', 'SENT']);
const CLOSED_STEPS = new Set<DeliveryStatus>(['DELIVERED', 'RETURNED']);

// Un pedido sembrado: su fila y los nombres de producto de sus líneas (la búsqueda de texto los usa).
interface SeededOrder {
  row: DeskRow;
  productNames: string[];
}

// Fake del puerto: la prueba siembra cada pedido con `seed`; `number` crece desde 1 si no llega.
export class InMemoryOrderDeskReader implements OrderDeskReader {
  protected readonly orders: SeededOrder[] = [];
  private counter = 0;

  seed(input: DeskOrderSpec): { id: string; number: number } {
    const number = input.number ?? this.counter + 1;
    this.counter = Math.max(this.counter, number);
    const row = deskRowOf(input, number);
    const productNames = input.lines.map((line) => line.productName);
    this.orders.push({ row, productNames });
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

  async refundsDue(): Promise<number> {
    return this.orders.filter((order) => order.row.refundDue !== null).length;
  }
}

// La suma de las devoluciones `DUE` sembradas y la hora de la más antigua, o null sin ninguna.
function refundDueOf(refunds: readonly DeskRefundSpec[]): DeskRefundDue | null {
  const due = refunds.filter((refund) => refund.status === 'DUE');
  if (due.length === 0) return null;
  const cents = due.reduce((sum, refund) => sum + refund.amountCents, 0);
  const since = Math.min(...due.map((refund) => refund.openedAt.getTime()));
  return { cents, since: new Date(since) };
}

// El menor vencimiento de las reservas activas de las líneas, o nulo.
function earliestExpiry(lines: DeskLineSpec[]): Date | null {
  const active = lines.flatMap((line) =>
    line.reservation?.status === 'ACTIVE' ? [line.reservation.expiresAt.getTime()] : []
  );
  return active.length > 0 ? new Date(Math.min(...active)) : null;
}

// La hora de cada paso de un pedido sembrado: la que fija la prueba o, si el pedido ya hizo ese paso y
// no la fija, la del pago (o, sin pago, la de creación). Nula en los pasos que no hizo.
function stepTimes(input: DeskOrderSpec): Pick<DeskRow, StepTimeKey> {
  const status = input.deliveryStatus ?? 'PENDING';
  const base = input.paidAt ?? input.createdAt;
  const prepared = status !== 'PENDING';
  return {
    preparedAt: input.preparedAt ?? (prepared ? base : null),
    sentAt: input.sentAt ?? (status === 'SENT' ? base : null),
    deliveredAt: input.deliveredAt ?? (status === 'DELIVERED' ? base : null),
    returnedAt: input.returnedAt ?? (status === 'RETURNED' ? base : null),
    pickupAt: input.pickupAt ?? null,
  };
}

type StepTimeKey = 'preparedAt' | 'sentAt' | 'deliveredAt' | 'returnedAt' | 'pickupAt';

const compare = (a: number, b: number): number => (a === b ? 0 : a < b ? -1 : 1);

// El orden de la lista: el de siempre, o el del filtro de entrega pedido (D3, D5). Un pedido sin la
// hora que ordena va al final, como `NULLS LAST` en la base.
function orderFor(filter: DeskFilter): (a: SeededOrder, b: SeededOrder) => number {
  if (filter.delivery === 'DELIVERED' || filter.delivery === 'RETURNED') {
    const field = filter.delivery === 'DELIVERED' ? 'deliveredAt' : 'returnedAt';
    const time = (o: SeededOrder) => o.row[field]?.getTime() ?? -Infinity;
    return (a, b) => compare(time(b), time(a)) || b.row.number - a.row.number;
  }
  if (filter.delivery === 'CLOSED') {
    const time = (o: SeededOrder) =>
      (o.row.deliveredAt ?? o.row.returnedAt)?.getTime() ?? -Infinity;
    return (a, b) => compare(time(b), time(a)) || b.row.number - a.row.number;
  }
  if (filter.delivery) {
    const time = (o: SeededOrder) => o.row.paidAt?.getTime() ?? Infinity;
    return (a, b) => compare(time(a), time(b)) || a.row.number - b.row.number;
  }
  if (filter.group === 'refund' && !filter.onlyPaid) {
    const since = (o: SeededOrder) => o.row.refundDue?.since.getTime() ?? Infinity;
    return (a, b) => compare(since(a), since(b)) || a.row.number - b.row.number;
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

export function deskRowOf(input: DeskOrderSpec, number: number): DeskRow {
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
    ...stepTimes(input),
    deliveryAddress: input.deliveryAddress ?? null,
    deliveryCity: input.deliveryCity ?? null,
    customerPhone: input.customer.phone,
    customerName: input.customer.name,
    recipientName: input.recipientName,
    lines,
    refundDue: refundDueOf(input.refunds ?? []),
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

// ¿El paso del pedido entra en el filtro de entrega? `OPEN` y `CLOSED` agrupan pasos (D3).
function matchesDelivery(step: DeliveryStatus, delivery: DeskDelivery): boolean {
  if (delivery === 'OPEN') return OPEN_STEPS.has(step);
  if (delivery === 'CLOSED') return CLOSED_STEPS.has(step);
  return step === delivery;
}

// El filtro de entrega manda sobre el grupo; sin él, el grupo y `onlyPaid` de siempre.
function matchesScope(row: DeskRow, filter: DeskFilter): boolean {
  if (filter.delivery) {
    return row.status === 'PAID' && matchesDelivery(row.deliveryStatus, filter.delivery);
  }
  if (filter.onlyPaid) return row.status === 'PAID';
  if (filter.group === 'awaiting') return AWAITING.has(row.status);
  if (filter.group === 'attention') return row.attentionReason !== null;
  if (filter.group === 'refund') return row.refundDue !== null;
  if (filter.group === 'paid') return row.status === 'PAID';
  return true;
}
