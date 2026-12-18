import { deliveryStepText, type DeliveryStatus, type Order } from '../../lib/orders';

const full = (iso: string): string =>
  new Date(iso).toLocaleString('es-BO', { timeZone: 'America/La_Paz', dateStyle: 'long', timeStyle: 'short' });

// La fecha que respalda el texto de cada paso.
const STEP_DATE: Record<DeliveryStatus, (order: Order) => string | null> = {
  PENDING: (order) => order.paidAt,
  PREPARED: (order) => order.preparedAt,
  SENT: (order) => order.sentAt,
  DELIVERED: (order) => order.deliveredAt,
  RETURNED: (order) => order.returnedAt,
};

// El paso de la entrega en palabras; con fecha, la completa va en `title` y en `datetime`.
export default function DeliveryStep({ order }: { order: Order }) {
  const text = deliveryStepText(order, Date.now());
  const iso = STEP_DATE[order.deliveryStatus](order);
  if (!iso) return <span className="font-semibold">{text}</span>;
  return (
    <time dateTime={iso} title={full(iso)} className="font-semibold">
      {text}
    </time>
  );
}
