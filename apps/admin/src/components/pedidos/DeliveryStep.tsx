import { deliveryStepText, type Order } from '../../lib/orders';

const full = (iso: string): string =>
  new Date(iso).toLocaleString('es-BO', { timeZone: 'America/La_Paz', dateStyle: 'long', timeStyle: 'short' });

// La fecha que respalda el texto del paso.
const stepDate = (order: Order): string | null => {
  if (order.deliveryStatus === 'DELIVERED') return order.deliveredAt;
  return order.deliveryStatus === 'PREPARED' ? order.preparedAt : order.paidAt;
};

// El paso de la entrega en palabras; con fecha, la completa va en `title` y en `datetime`.
export default function DeliveryStep({ order }: { order: Order }) {
  const text = deliveryStepText(order, Date.now());
  const iso = stepDate(order);
  if (!iso) return <span className="font-semibold">{text}</span>;
  return (
    <time dateTime={iso} title={full(iso)} className="font-semibold">
      {text}
    </time>
  );
}
