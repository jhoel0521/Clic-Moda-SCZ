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

// Mientras el pedido está en uno de estos estados la página lo vuelve a leer sola.
export const OPEN_STATUSES: readonly OrderStatus[] = ['RESERVING', 'RESERVED', 'CONFIRMING'];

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
