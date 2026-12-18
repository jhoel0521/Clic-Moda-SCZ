import type { FieldIssue } from '../../../shared/domain/errors/domain.error.js';
import type { RefundOutcome } from '../../domain/entities/order.entity.js';
import type { OrderRefund } from '../../domain/entities/order-refund.js';
import { isOrderId } from '../use-cases/reconcile-order.use-case.js';
import type { DeliveryRefusal } from './delivery-refusals.js';
import { raiseIfInvalid } from './dispatch-input.js';

// Los textos de los 422 de una devolución (order-refunds D4, tarea 3.1), letra por letra.
const RELOAD = 'Recarga la página y prueba otra vez.';
const MESSAGES: Readonly<Record<string, string>> = {
  lines: 'Elige pares que sigan en el pedido.',
  note: 'Escribe por qué, en 300 letras o menos.',
  method: 'Elige cómo lo devolviste.',
  kind: 'Elige un motivo.',
  ...{ at: RELOAD, key: RELOAD, no: RELOAD },
};

// El monto tiene un texto al abrir (por otro motivo, hasta Bs 20.000,00) y otro al registrar.
export type AmountText = 'OPEN' | 'SETTLE';
const AMOUNT: Readonly<Record<AmountText, string>> = {
  OPEN: 'Escribe un monto entre Bs 0,01 y Bs 20.000,00.',
  SETTLE: 'Escribe un monto entre Bs 0,01 y lo que se debe.',
};

// Un error por campo, en el orden en que llegan y sin repetir ninguno.
export function refundIssues(fields: readonly string[], amount: AmountText): FieldIssue[] {
  return [...new Set(fields)].map((field) => ({
    field,
    message: field === 'amountCents' ? AMOUNT[amount] : (MESSAGES[field] ?? RELOAD),
  }));
}

// La `key` de una ventana es un uuid, como un id de pedido.
export const isRefundKey = (raw: string | null | undefined): raw is string =>
  typeof raw === 'string' && isOrderId(raw);

// Un número de devolución: un entero de 1 o más; null si no lo es.
export function refundNoOf(raw: number | string | null | undefined): number | null {
  const value = typeof raw === 'string' ? (/^\d+$/.test(raw) ? Number(raw) : NaN) : raw;
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 ? value : null;
}

// La devolución del `:no` de la ruta, o null si el número no vale o no existe en el pedido: los dos
// son 404 `ORDER_REFUND_NOT_FOUND`, siempre después de encontrar el pedido.
export function refundAt(refunds: readonly OrderRefund[], no: number | null): OrderRefund | null {
  if (no === null) return null;
  return refunds.find((refund) => refund.no === no) ?? null;
}

// Lo que responde el dominio, sin `INVALID`: ese lanza un solo 422 con sus campos.
export function refundResultOf(
  { result, fields }: RefundOutcome,
  amount: AmountText
): 'DONE' | 'SAME' | DeliveryRefusal {
  if (result !== 'INVALID') return result;
  raiseIfInvalid(refundIssues(fields, amount));
  return 'CONFLICT';
}
