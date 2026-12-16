import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import type { CartCode } from '../value-objects/cart-code.vo.js';
import type { Ref } from '../value-objects/ref.vo.js';

export interface CartLine {
  readonly variantId: string;
  readonly units: number;
}

export interface CartProps {
  code: CartCode;
  lines: readonly CartLine[];
  ref: Ref | null;
  expiresAt: Date;
  consumedAt: Date | null;
  orderId: string | null;
  createdAt: Date;
}

export interface CartLimits {
  maxLines: number;
  maxUnits: number;
  ttlSeconds: number;
}

export interface IssueCartInput {
  code: CartCode;
  lines: readonly CartLine[];
  ref: Ref | null;
}

export type CartStatus = 'ACTIVE' | 'EXPIRED' | 'CONSUMED';

const invalidLines = (message: string): FieldValidationError =>
  new FieldValidationError([{ field: 'lines', message }]);

function assertWithinLimits(lines: readonly CartLine[], limits: CartLimits): void {
  if (lines.length === 0) throw invalidLines('El carrito necesita al menos una línea');
  if (lines.length > limits.maxLines) {
    throw invalidLines(`El carrito admite como máximo ${limits.maxLines} líneas`);
  }
  const units = lines.reduce((total, line) => total + line.units, 0);
  if (units > limits.maxUnits) {
    throw invalidLines(`El carrito admite como máximo ${limits.maxUnits} unidades`);
  }
}

// Carrito que la tienda emite y que después consume un pedido (D9). Las líneas no llevan precio:
// el precio se lee del catálogo en cada lectura y al crear el pedido.
export class Cart {
  private constructor(private readonly props: CartProps) {}

  static issue(input: IssueCartInput, now: Date, limits: CartLimits): Cart {
    assertWithinLimits(input.lines, limits);
    return new Cart({
      code: input.code,
      lines: input.lines.map((line) => ({ ...line })),
      ref: input.ref,
      expiresAt: new Date(now.getTime() + limits.ttlSeconds * 1000),
      consumedAt: null,
      orderId: null,
      createdAt: now,
    });
  }

  // Reconstruye un carrito ya guardado (lo usan los repositorios).
  static restore(props: CartProps): Cart {
    return new Cart({ ...props, lines: props.lines.map((line) => ({ ...line })) });
  }

  // Consumido manda sobre vencido; vencido es `expiresAt <= now` (el plazo o más).
  statusAt(now: Date): CartStatus {
    if (this.props.consumedAt) return 'CONSUMED';
    return this.props.expiresAt.getTime() <= now.getTime() ? 'EXPIRED' : 'ACTIVE';
  }

  get code(): CartCode {
    return this.props.code;
  }

  get lines(): readonly CartLine[] {
    return this.props.lines;
  }

  get ref(): Ref | null {
    return this.props.ref;
  }

  get expiresAt(): Date {
    return this.props.expiresAt;
  }

  get consumedAt(): Date | null {
    return this.props.consumedAt;
  }

  get orderId(): string | null {
    return this.props.orderId;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }
}
