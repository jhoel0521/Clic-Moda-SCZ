import type { LineStatus, OrderRejectReason } from '../value-objects/order-values.js';

export interface OrderLineProps {
  lineNo: number;
  variantId: string;
  sku: string;
  units: number;
  priceCents: number;
  reservationId: string;
  status: LineStatus;
  rejectReason: OrderRejectReason | null;
}

export type NewOrderLine = Omit<OrderLineProps, 'status' | 'rejectReason'>;

// Avance del estado de una línea (D6 «Líneas»): REQUESTED, después ACTIVE, después uno de los tres
// finales sin vender. SOLD queda aparte: se llega desde cualquiera y no retrocede.
const RANK: Record<Exclude<LineStatus, 'SOLD'>, number> = {
  REQUESTED: 0,
  ACTIVE: 1,
  RELEASED: 2,
  EXPIRED: 2,
  REJECTED: 2,
};

const advances = (from: LineStatus, to: LineStatus): boolean => {
  if (from === 'SOLD') return false;
  return to === 'SOLD' || RANK[to] > RANK[from];
};

export class OrderLine {
  private constructor(private props: OrderLineProps) {}

  static request(input: NewOrderLine): OrderLine {
    return new OrderLine({ ...input, status: 'REQUESTED', rejectReason: null });
  }

  static restore(props: OrderLineProps): OrderLine {
    return new OrderLine({ ...props });
  }

  copy(): OrderLine {
    return new OrderLine({ ...this.props });
  }

  // Solo avanza; devuelve false (sin cambiar nada) si el estado nuevo no es un avance. Con `SOLD`,
  // `reservationId` es la reserva vendida, que puede no ser la vigente de la línea.
  advanceTo(
    status: LineStatus,
    reservationId?: string,
    rejectReason?: OrderRejectReason | null
  ): boolean {
    if (!advances(this.props.status, status)) return false;
    this.props = {
      ...this.props,
      status,
      reservationId: reservationId ?? this.props.reservationId,
      rejectReason: status === 'REJECTED' ? (rejectReason ?? null) : null,
    };
    return true;
  }

  // Intento nuevo (pago tardío): reserva nueva y la línea vuelve a REQUESTED. Es la única excepción
  // a «solo avanza».
  restartWith(reservationId: string): void {
    this.props = { ...this.props, reservationId, status: 'REQUESTED', rejectReason: null };
  }

  get lineNo(): number {
    return this.props.lineNo;
  }

  get variantId(): string {
    return this.props.variantId;
  }

  get sku(): string {
    return this.props.sku;
  }

  get units(): number {
    return this.props.units;
  }

  get priceCents(): number {
    return this.props.priceCents;
  }

  get reservationId(): string {
    return this.props.reservationId;
  }

  get status(): LineStatus {
    return this.props.status;
  }

  get rejectReason(): OrderRejectReason | null {
    return this.props.rejectReason;
  }

  get subtotalCents(): number {
    return this.props.units * this.props.priceCents;
  }

  snapshot(): OrderLineProps {
    return { ...this.props };
  }
}
