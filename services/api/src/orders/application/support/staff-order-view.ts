import type {
  DescribedLine,
  OrderContact,
  OrderDispatchData,
  OrderResult,
  RefundView,
  RestockEntry,
  StaffContact,
  StaffLine,
  StaffOrderView,
  StaffRefund,
} from '../dtos/order.dtos.js';

// Las piezas que `DescribeStaffOrderUseCase` junta para armar la respuesta del personal.
export interface StaffViewParts {
  readonly contact: OrderContact;
  // Lo del pedido para el personal: el de la acción o el que se leyó.
  readonly dispatch: OrderDispatchData;
  readonly described: ReadonlyMap<string, DescribedLine>;
  readonly shelves: ReadonlyMap<string, string | null>;
  readonly restock: readonly RestockEntry[];
  // Las devoluciones de `dispatch`, con el estado del ingreso de cada par (order-refunds D4).
  readonly refunds: readonly StaffRefund[];
}

function contactOf({ contact, dispatch }: StaffViewParts): StaffContact {
  const { customerPhone, customerName } = contact;
  const { recipientName, recipientPhone, deliveryAddress, city } = dispatch;
  return { customerPhone, customerName, recipientName, recipientPhone, deliveryAddress, city };
}

// Los pares de la línea apartados en devoluciones `PAIRS` que no son `VOID` (order-refunds D4).
export function outUnitsOf(refunds: readonly RefundView[], lineNo: number): number {
  return refunds
    .filter((refund) => refund.kind === 'PAIRS' && refund.status !== 'VOID')
    .flatMap((refund) => refund.lines)
    .filter((line) => line.lineNo === lineNo)
    .reduce((total, line) => total + line.units, 0);
}

// Cada línea con su descripción, el estante de su variante (null si no tiene) y sus pares apartados.
function linesOf(order: OrderResult, parts: StaffViewParts): StaffLine[] {
  return order.lines.map((line) => ({
    ...line,
    ...(parts.described.get(line.variantId) as DescribedLine),
    location: parts.shelves.get(line.variantId) ?? null,
    outUnits: outUnitsOf(parts.dispatch.refunds, line.lineNo),
  }));
}

// La respuesta del personal (D5): el pedido sin su `linkCode` y con el contacto, la nota, el seguimiento, el
// problema, el cierre, las devoluciones y los estantes. Es lo único que sale de las rutas del personal.
export function toStaffOrderView(order: OrderResult, parts: StaffViewParts): StaffOrderView {
  const { linkCode: _linkCode, lines: _lines, ...rest } = order;
  const { note, tracking, returnNote, problem } = parts.dispatch;
  return {
    ...rest,
    ...{ note, tracking, returnNote, problem },
    ...{ contact: contactOf(parts), restock: parts.restock, refunds: parts.refunds },
    lines: linesOf(order, parts),
  };
}
