import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import type { Cart, CartLine } from '../../domain/entities/cart.entity.js';
import { CARTS_REPOSITORY, type CartsRepository } from '../../domain/carts.repository.port.js';
import { InvalidCartCodeError } from '../../domain/errors/order.errors.js';
import { CartCode } from '../../domain/value-objects/cart-code.vo.js';
import type { CartLineView, CartReadResult } from '../dtos/cart.dtos.js';
import {
  CATALOG_PRICING,
  type CatalogPricingPort,
  type VariantPricing,
} from '../ports/catalog-pricing.port.js';

// Lee un código sin consumirlo (D9): normaliza el texto, mira su estado y, si sirve, recalcula cada
// línea con el precio y el disponible actuales. Un código mal formado da `NOT_FOUND`.
@Injectable()
export class ReadCartUseCase implements UseCase<string, CartReadResult> {
  constructor(
    @Inject(CARTS_REPOSITORY) private readonly carts: CartsRepository,
    @Inject(CATALOG_PRICING) private readonly pricing: CatalogPricingPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(raw: string): Promise<CartReadResult> {
    const code = parse(raw);
    const cart = code ? await this.carts.findByCode(code) : null;
    if (!cart) return { status: 'NOT_FOUND' };
    const status = cart.statusAt(this.clock.now());
    if (status === 'EXPIRED') return { status: 'EXPIRED' };
    if (status === 'CONSUMED') return { status: 'CONSUMED', orderId: cart.orderId as string };
    return this.valid(cart);
  }

  private async valid(cart: Cart): Promise<CartReadResult> {
    const found = await this.pricing.price(cart.lines.map((line) => line.variantId));
    const lines = cart.lines.flatMap((line) => {
      const pricing = found.get(line.variantId);
      return pricing ? [lineView(line, pricing)] : [];
    });
    const totalCents = lines.reduce((total, line) => total + line.subtotalCents, 0);
    const { expiresAt } = cart;
    const ref = cart.ref?.value ?? null;
    return { status: 'VALID', code: cart.code.value, ref, expiresAt, lines, totalCents };
  }
}

// La línea con el precio y el disponible de hoy; el precio que llegó al emitir no se guarda. Una
// variante que dejó de estar publicada se lee con disponible 0, así que no alcanza (D9).
function lineView(line: CartLine, pricing: VariantPricing): CartLineView {
  const { productName, size, color, sku, priceCents, published } = pricing;
  const available = published ? pricing.available : 0;
  const { variantId, units } = line;
  const subtotalCents = priceCents * units;
  const enough = available >= units;
  return {
    ...{ variantId, productName, size, color, sku, units, priceCents },
    ...{ subtotalCents, available, enough },
  };
}

function parse(raw: string): CartCode | null {
  try {
    return CartCode.parse(raw);
  } catch (error) {
    if (error instanceof InvalidCartCodeError) return null;
    throw error;
  }
}
