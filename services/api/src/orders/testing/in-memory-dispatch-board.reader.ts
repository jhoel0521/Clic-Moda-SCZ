import type {
  BoardProblem,
  BoardRow,
  DispatchBoardReader,
} from '../domain/dispatch-board.reader.port.js';
import type { DeskRow } from '../domain/order-desk.reader.port.js';
import type { BoardOrderSpec } from './dispatch-board.reader.contract.js';
import { deskRowOf } from './in-memory-order-desk.reader.js';
import type { DeskRefundSpec } from './order-desk.reader.contract.js';

const OPEN_STEPS = new Set(['PENDING', 'PREPARED', 'SENT']);

// Un pedido sembrado: su fila de la lista, lo que el tablero lee de más (la nota y el problema) y sus
// devoluciones, que apartan pares.
interface SeededBoardOrder {
  row: DeskRow;
  note: string | null;
  problem: BoardProblem | null;
  refunds: readonly DeskRefundSpec[];
}

// Los pares de la línea apartados en devoluciones `PAIRS` que no están `VOID` (order-refunds D3).
function outUnits(refunds: readonly DeskRefundSpec[], lineNo: number): number {
  return refunds
    .filter((refund) => refund.kind === 'PAIRS' && refund.status !== 'VOID')
    .flatMap((refund) => refund.lines ?? [])
    .filter((line) => line.lineNo === lineNo)
    .reduce((total, line) => total + line.units, 0);
}

// Mayor primero; sin hora va primero, como `DESC` en Postgres (los nulos son los mayores).
const time = (date: Date | null): number => date?.getTime() ?? Infinity;

const isOpen = (order: SeededBoardOrder): boolean =>
  order.row.status === 'PAID' && OPEN_STEPS.has(order.row.deliveryStatus);

// Cada línea con los pares que salen; las que quedan sin pares no van.
function toBoardRow({ row, note, problem, refunds }: SeededBoardOrder): BoardRow {
  const { id, number, deliveryMode, deliveryStatus, deliveryAddress, deliveryCity } = row;
  const { paidAt, preparedAt, sentAt, pickupAt, recipientName } = row;
  const { customerName, customerPhone } = row;
  const lines = row.lines
    .map(({ lineNo, variantId, sku, units }) => ({
      ...{ lineNo, variantId, sku },
      units: units - outUnits(refunds, lineNo),
    }))
    .filter((line) => line.units > 0);
  return {
    ...{ id, number, deliveryMode, deliveryStatus, deliveryAddress, deliveryCity },
    ...{ paidAt, preparedAt, sentAt, pickupAt, recipientName, note, problem },
    ...{ customerName, customerPhone, lines },
  };
}

// Fake del puerto: la prueba siembra cada pedido con `seed` (el mismo `DeskOrderSpec` de la lista, más la
// nota y el problema); `number` crece desde 1 si no llega.
export class InMemoryDispatchBoardReader implements DispatchBoardReader {
  protected readonly orders: SeededBoardOrder[] = [];
  private counter = 0;

  seed(input: BoardOrderSpec): { id: string; number: number } {
    const number = input.order.number ?? this.counter + 1;
    this.counter = Math.max(this.counter, number);
    const row = deskRowOf(input.order, number);
    const refunds = input.order.refunds ?? [];
    this.orders.push({ row, note: input.note ?? null, problem: input.problem ?? null, refunds });
    return { id: row.id, number };
  }

  async open(limit: number): Promise<BoardRow[]> {
    return (
      this.orders
        .filter(isOpen)
        .sort((a, b) => time(b.row.paidAt) - time(a.row.paidAt) || b.row.number - a.row.number)
        .slice(0, limit)
        .map(toBoardRow)
        // Sin ningún par que salga, el pedido no tiene líneas en la consulta y no aparece, como en SQL.
        .filter((row) => row.lines.length > 0)
    );
  }

  async deliveredSince(from: Date): Promise<number> {
    return this.orders.filter(({ row }) => deliveredFrom(row, from)).length;
  }
}

function deliveredFrom(row: DeskRow, from: Date): boolean {
  if (row.status !== 'PAID' || row.deliveryStatus !== 'DELIVERED') return false;
  return row.deliveredAt !== null && row.deliveredAt.getTime() >= from.getTime();
}
