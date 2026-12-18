import { formatBs } from './format';
import { centsToDecimal } from './order-message';
import type { PublicRefund } from './orders';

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

// Lo que dice la página: el título, el paso siguiente y, aparte, los textos del dinero (uno por párrafo).
export interface OrderStatusLines extends StatusText {
  extra: string[];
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

export type DeliveryStatus = 'PENDING' | 'PREPARED' | 'SENT' | 'DELIVERED' | 'RETURNED';
export type DeliveryMode = 'DELIVERY' | 'PICKUP' | 'TERMINAL';

// Lo que la API manda llega como texto: un paso o una modalidad que esta tienda no conoce no debe romper la página.
const own = <T>(map: Record<string, T>, key: string | undefined): T | undefined =>
  key !== undefined && Object.hasOwn(map, key) ? map[key] : undefined;

// Cómo se entrega, en palabras de la clienta. Sin la cita, la ciudad, la dirección, la guía ni las notas.
const MODE_LABEL: Record<DeliveryMode, string> = {
  PICKUP: 'Recojo en el showroom',
  DELIVERY: 'Entrega a domicilio',
  TERMINAL: 'Envío por terminal',
};

// La línea de entrega, o null si la modalidad no se conoce (la página no dice nada).
export function deliveryModeLabel(deliveryMode: string): string | null {
  return own(MODE_LABEL, deliveryMode) ?? null;
}

const PREPARED_TEXT: Record<DeliveryMode, StatusText> = {
  PICKUP: {
    title: 'Listo para recoger',
    next: 'Te esperamos en el showroom a la hora acordada. Muestra tu código al llegar. Si no tienes cita, escríbenos por WhatsApp.',
  },
  DELIVERY: {
    title: 'Listo para enviar',
    next: 'Ya lo preparamos para ti. Te escribimos por WhatsApp cuando salga.',
  },
  TERMINAL: {
    title: 'Listo para enviar',
    next: 'Ya lo preparamos para ti. Lo llevamos a la terminal y te escribimos por WhatsApp.',
  },
};

// El recojo no tiene este paso: si llegara, se lee como «Pagado».
const SENT_TEXT: Partial<Record<DeliveryMode, StatusText>> = {
  DELIVERY: {
    title: 'En camino',
    next: 'Tu pedido va hacia ti. Ten tu celular a mano por si te llaman. El viaje lo pagas al recibirlo.',
  },
  TERMINAL: {
    title: 'En camino',
    next: 'Tu pedido va rumbo a tu ciudad. Te escribimos por WhatsApp con los datos para recogerlo. El envío lo pagas ahí.',
  },
};

const DELIVERED_TEXT: StatusText = {
  title: 'Entregado',
  next: 'Gracias por elegirnos. ¡Que disfrutes cada paso! Si algo no está bien, escríbenos por WhatsApp con tu código.',
};

// Un cierre sin dinero vivo: la clienta no tiene nada por recibir (sus devoluciones están quitadas, o no hay).
const NOTHING_DUE_TEXT: StatusText = {
  title: 'Pedido con devolución',
  next: 'No hay dinero por devolver en este pedido. Si tienes alguna duda, escríbenos por WhatsApp con tu código.',
};

// Texto del paso de un PAID. Lo que no se conoce (paso, o modalidad que el paso necesita) se lee como «Pagado».
function paidStepText(step: string, deliveryMode: string): StatusText {
  if (step === 'DELIVERED') return DELIVERED_TEXT;
  if (step === 'RETURNED') return NOTHING_DUE_TEXT;
  if (step === 'PREPARED') return own(PREPARED_TEXT, deliveryMode) ?? ORDER_STATUS_TEXT.PAID;
  if (step === 'SENT') return own(SENT_TEXT, deliveryMode) ?? ORDER_STATUS_TEXT.PAID;
  return ORDER_STATUS_TEXT.PAID;
}

// Lo que la página dice del dinero (requisitos «The order page says where her money is» y «A partial refund is
// told next to the delivery step»). Nunca nombra el monto de una devolución pendiente, porque puede cambiar.
const MONEY_DUE_TEXT =
  'Tu dinero está seguro y te lo devolvemos. Te escribimos por WhatsApp para coordinarlo; si prefieres, escríbenos tú con tu código.';
const MONEY_DUE_ALSO_TEXT =
  'Además, tenemos dinero para devolverte en este pedido. Está seguro: te escribimos por WhatsApp para contarte el detalle y coordinarlo.';
const THANKS_TEXT = 'Gracias por tu confianza. Aquí estamos cuando quieras tu próximo par.';

const DAY_FORMAT = new Intl.DateTimeFormat('es-BO', {
  timeZone: 'America/La_Paz',
  day: '2-digit',
  month: '2-digit',
});

// Día y mes de Bolivia: '2026-12-17T15:00:00Z' -> '17/12'.
function dayAndMonth(at: string): string {
  const parts = DAY_FORMAT.formatToParts(new Date(at));
  const pick = (type: string): string => parts.find((part) => part.type === type)?.value ?? '';
  return `${pick('day')}/${pick('month')}`;
}

// «Te devolvimos Bs 280,00 el 17/12.»; si la API no mandó monto o día, lo dice sin ellos.
function givenBackText({ cents, at }: PublicRefund): string {
  if (cents === null || at === null) return 'Te devolvimos tu dinero.';
  return `Te devolvimos ${formatBs(centsToDecimal(cents))} el ${dayAndMonth(at)}.`;
}

// Un pedido cerrado (con devolución, cancelado o rechazado) cuenta su dinero y nada más: con alguna devolución
// registrada, todo va en `extra` (primero cada «Te devolvimos…», al final lo pendiente o el cierre).
function closedLines(base: StatusText, refunds: PublicRefund[], closing: string): OrderStatusLines {
  const done = refunds.filter((refund) => refund.status === 'DONE');
  const due = refunds.some((refund) => refund.status === 'DUE');
  if (done.length === 0 && !due) return { ...base, extra: [] };
  if (done.length === 0) return { title: base.title, next: MONEY_DUE_TEXT, extra: [] };
  const last = due ? MONEY_DUE_TEXT : closing;
  return { title: base.title, next: '', extra: [...done.map(givenBackText), last] };
}

// Un PAID que sigue su camino conserva el texto de su paso y suma lo del dinero después.
function openLines(base: StatusText, refunds: PublicRefund[]): OrderStatusLines {
  const done = refunds.filter((refund) => refund.status === 'DONE').map(givenBackText);
  const due = refunds.some((refund) => refund.status === 'DUE');
  return { ...base, extra: due ? [...done, MONEY_DUE_ALSO_TEXT] : done };
}

// Texto del estado: un PAID que avanzó nombra su paso; sin paso se lee como por preparar. `next` va debajo del
// título y `extra`, un párrafo por texto, después.
export function orderStatusText(
  status: OrderStatus,
  deliveryStatus: string | undefined,
  deliveryMode: string,
  refunds: PublicRefund[] = []
): OrderStatusLines {
  // Un estado que esta tienda no conoce (API más nueva) se muestra tal cual.
  const known: Partial<Record<string, StatusText>> = ORDER_STATUS_TEXT;
  if (status === 'CANCELLED' || status === 'REJECTED') {
    return closedLines(ORDER_STATUS_TEXT[status], refunds, ORDER_STATUS_TEXT.CANCELLED.next);
  }
  if (status !== 'PAID') return { ...(known[status] ?? { title: status, next: '' }), extra: [] };
  const step = deliveryStatus ?? 'PENDING';
  const base = paidStepText(step, deliveryMode);
  if (step === 'RETURNED') return closedLines(base, refunds, THANKS_TEXT);
  return openLines(base, refunds);
}

// Final: ya no va a cambiar. Entregado, cerrado con devolución, cancelado o rechazado, y sin dinero por devolver;
// `EXPIRED` no lo es porque un pago tardío lo revive. Un estado que esta tienda no conoce no es final: la página
// sigue leyéndolo. El servidor lo escribe en `data-final`.
export function isFinalOrder(
  status: string,
  deliveryStatus: string | undefined,
  refunds: PublicRefund[] = []
): boolean {
  if (refunds.some((refund) => refund.status === 'DUE')) return false;
  if (status === 'PAID') return deliveryStatus === 'DELIVERED' || deliveryStatus === 'RETURNED';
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
