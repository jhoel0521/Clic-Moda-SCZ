import type { DeliveryStatus, StepBackFrom } from '../value-objects/order-values.js';
import type { OrderProps } from './order.entity.js';
import type { Change, DeliveryLogEntry } from './order-reconcile.js';

// `REFUND_CONFLICT`: un entregado con un par devuelto después de la entrega no vuelve (D2).
export type StepBackResult = Change & {
  result: 'DONE' | 'SAME' | 'CONFLICT' | 'REFUND_CONFLICT';
};

// Una devolución `PAIRS` viva abierta después de la entrega: el pedido se entregó y ella devolvió un
// par. Mientras exista, «entregado» no se deshace; si se quita, vuelve.
const pairBackAfterDelivery = (props: OrderProps): boolean =>
  props.refunds.some(
    (refund) => refund.kind === 'PAIRS' && refund.status !== 'VOID' && refund.afterDelivery
  );

// El paso anterior (D1). De «entregado» es `SENT` si hay `sentAt` y `PREPARED` si no: así cubre el
// recojo y los pedidos a domicilio entregados antes de que existiera «salió». «Salió» no existe en
// el recojo.
function previousOf(props: OrderProps, from: StepBackFrom): DeliveryStatus | null {
  if (from === 'PREPARED') return 'PENDING';
  if (from === 'SENT') return props.deliveryMode === 'PICKUP' ? null : 'PREPARED';
  return props.sentAt === null ? 'PREPARED' : 'SENT';
}

// La hora del paso que se deja, tal como está guardada.
function stepTime(props: OrderProps, from: StepBackFrom): Date | null {
  if (from === 'PREPARED') return props.preparedAt;
  if (from === 'SENT') return props.sentAt;
  return props.deliveredAt;
}

// Lo que se borra al dejar `from`: la hora y la persona de ese paso y, al quedar en «listo» o antes,
// también el seguimiento, que solo existe desde que sale.
const CLEARED: Record<StepBackFrom, Partial<OrderProps>> = {
  PREPARED: { preparedAt: null, preparedBy: null },
  SENT: { sentAt: null, sentBy: null },
  DELIVERED: { deliveredAt: null, deliveredBy: null },
};

function stepped(props: OrderProps, from: StepBackFrom, to: DeliveryStatus): OrderProps {
  const tracking = to === 'PREPARED' || to === 'PENDING' ? null : props.tracking;
  return { ...props, ...CLEARED[from], deliveryStatus: to, tracking };
}

// «Listo» vuelve a «por preparar» con su anotación, como `stepBackChange`, sin mirar la hora: lo usan
// apartar un par y quitar esa devolución, para que el almacén rehaga el paquete (D2).
export function backToPending(change: Change, by: string, now: Date): void {
  const entry: DeliveryLogEntry = { kind: 'STEP_BACK', detail: 'PREPARED', by, at: now };
  change.props = stepped(change.props, 'PREPARED', 'PENDING');
  change.log = [...(change.log ?? []), entry];
}

// Volver un paso (D1). Con `from` y la hora `at` de ese paso se vuelve; ya en el anterior es `SAME`
// y el reintento no da error; otro paso u otra hora (al milisegundo) es `CONFLICT`. Sin `at`, un
// «Deshacer» que llega tarde borraría el paso que otra persona acaba de rehacer.
export function stepBackChange(
  props: OrderProps,
  from: StepBackFrom,
  at: Date,
  by: string,
  now: Date
): StepBackResult {
  const change: Change = { props, events: [] };
  const to = previousOf(props, from);
  if (props.status !== 'PAID' || to === null) return { ...change, result: 'CONFLICT' };
  if (props.deliveryStatus === to) return { ...change, result: 'SAME' };
  const time = stepTime(props, from);
  const sameStep = props.deliveryStatus === from && time?.getTime() === at.getTime();
  if (!sameStep) return { ...change, result: 'CONFLICT' };
  if (from === 'DELIVERED' && pairBackAfterDelivery(props)) {
    return { ...change, result: 'REFUND_CONFLICT' };
  }
  const log: DeliveryLogEntry[] = [{ kind: 'STEP_BACK', detail: from, by, at: now }];
  return { ...change, props: stepped(props, from, to), log, result: 'DONE' };
}
