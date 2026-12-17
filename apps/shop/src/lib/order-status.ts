// Estado del pedido en palabras, con su paso siguiente (requisito «The order page explains each state»).
export const ORDER_STATUSES = [
  'RESERVING',
  'RESERVED',
  'CONFIRMING',
  'PAID',
  'EXPIRED',
  'REJECTED',
  'CANCELLED',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export interface StatusText {
  title: string;
  next: string;
}

export const ORDER_STATUS_TEXT: Record<OrderStatus, StatusText> = {
  RESERVING: {
    title: 'Estamos apartando tus pares',
    next: 'Espera unos segundos: esta página se actualiza sola.',
  },
  RESERVED: {
    title: 'Apartado',
    next: 'Paga por WhatsApp antes de que venza el apartado.',
  },
  CONFIRMING: {
    title: 'Pago recibido, lo estamos confirmando',
    next: 'Te escribimos por WhatsApp apenas quede confirmado.',
  },
  PAID: {
    title: 'Pagado',
    next: 'El equipo te escribe por WhatsApp para coordinar la entrega o el recojo.',
  },
  EXPIRED: {
    title: 'Venció el apartado',
    next: 'Arma tu pedido otra vez. Si ya pagaste, escríbenos por WhatsApp con tu código.',
  },
  REJECTED: {
    title: 'No pudimos apartar tus pares',
    next: 'No se te cobró nada. Mira el catálogo y arma tu pedido con otros pares.',
  },
  CANCELLED: {
    title: 'Cancelado',
    next: 'Si quieres, arma un pedido nuevo desde el catálogo.',
  },
};

export type DeliveryStatus = 'PENDING' | 'PREPARED' | 'DELIVERED';
export type DeliveryMode = 'DELIVERY' | 'PICKUP';

const PREPARED_TEXT: Record<DeliveryMode, StatusText> = {
  PICKUP: {
    title: 'Listo para recoger',
    next: 'Ya puedes recogerlo en el showroom. Muestra tu código al llegar.',
  },
  DELIVERY: {
    title: 'Listo para enviar',
    next: 'Te escribimos por WhatsApp cuando salga.',
  },
};

const DELIVERED_TEXT: StatusText = {
  title: 'Entregado',
  next: 'Ya tienes tu pedido. Gracias por tu compra. Si algo no está bien, escríbenos por WhatsApp con tu código.',
};

// Texto del estado: un PAID preparado o entregado nombra su paso; sin paso se lee como por preparar.
export function orderStatusText(
  status: OrderStatus,
  deliveryStatus: DeliveryStatus | undefined,
  deliveryMode: DeliveryMode
): StatusText {
  // Un estado que esta tienda no conoce (API más nueva) se muestra tal cual.
  const known: Partial<Record<string, StatusText>> = ORDER_STATUS_TEXT;
  if (status !== 'PAID') return known[status] ?? { title: status, next: '' };
  const step = deliveryStatus ?? 'PENDING';
  if (step === 'DELIVERED') return DELIVERED_TEXT;
  if (step === 'PREPARED') return PREPARED_TEXT[deliveryMode];
  return ORDER_STATUS_TEXT.PAID;
}

// Final: ya no va a cambiar. Entregado, cancelado o rechazado; `EXPIRED` no lo es porque un pago tardío lo revive.
// Un estado que esta tienda no conoce no es final: la página sigue leyéndolo. El servidor lo escribe en `data-final`.
export function isFinalOrder(status: string, deliveryStatus: DeliveryStatus | undefined): boolean {
  if (status === 'PAID') return deliveryStatus === 'DELIVERED';
  return status === 'CANCELLED' || status === 'REJECTED';
}

const HOLD_FORMAT = new Intl.DateTimeFormat('es-BO', {
  timeZone: 'America/La_Paz',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

// Hora de Bolivia con reloj de 24 horas: '2026-12-08T19:40:00Z' -> '15:40'.
export function holdUntil(expiresAt: string): string {
  return HOLD_FORMAT.format(new Date(expiresAt));
}
