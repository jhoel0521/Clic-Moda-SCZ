import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  FieldValidationError,
  type FieldIssue,
} from '../../../shared/domain/errors/domain.error.js';
import { Cart } from '../../domain/entities/cart.entity.js';
import { CARTS_REPOSITORY, type CartsRepository } from '../../domain/carts.repository.port.js';
import { CartCodeUnavailableError, InvalidRefError } from '../../domain/errors/order.errors.js';
import { CartCode } from '../../domain/value-objects/cart-code.vo.js';
import { Ref } from '../../domain/value-objects/ref.vo.js';
import type { IssueCartCommand, IssueCartResult } from '../dtos/cart.dtos.js';
import { CATALOG_PRICING, type CatalogPricingPort } from '../ports/catalog-pricing.port.js';
import { ORDER_SETTINGS, type OrderSettings } from '../ports/order-settings.js';

const ATTEMPTS = 4;
const PURGE_LIMIT = 100;

// Emite un carrito con su código (D9): valida por campo, lee los precios, purga los vencidos y guarda,
// con hasta 4 intentos si el código choca. Cada paso es una función privada.
@Injectable()
export class IssueCartUseCase implements UseCase<IssueCartCommand, IssueCartResult> {
  constructor(
    @Inject(CARTS_REPOSITORY) private readonly carts: CartsRepository,
    @Inject(CATALOG_PRICING) private readonly pricing: CatalogPricingPort,
    @Inject(CLOCK) private readonly clock: ClockPort,
    @Inject(ORDER_SETTINGS) private readonly settings: OrderSettings
  ) {}

  async execute(command: IssueCartCommand): Promise<IssueCartResult> {
    const ref = this.validate(command);
    await this.checkVariants(command);
    const now = this.clock.now();
    await this.carts.purgeExpired(now, PURGE_LIMIT);
    const cart = await this.insert(command, ref, now);
    return { code: cart.code.value, expiresAt: cart.expiresAt };
  }

  // Junta los errores de forma de negocio: `ref`, `lines`, `lines[i].units` y variantes repetidas.
  private validate(command: IssueCartCommand): Ref | null {
    const issues = [...refIssues(command), ...lineIssues(command), ...this.sizeIssues(command)];
    if (issues.length > 0) throw new FieldValidationError(issues);
    return command.ref === null ? null : Ref.of(command.ref);
  }

  // Los máximos de líneas y de unidades los revisa `Cart.issue`.
  private sizeIssues(command: IssueCartCommand): readonly FieldIssue[] {
    try {
      this.newCart(command, null, this.clock.now());
      return [];
    } catch (error) {
      if (error instanceof FieldValidationError) return error.issues;
      throw error;
    }
  }

  // Una variante ausente, inactiva o no publicada da 422 en `lines[i].variantId`.
  private async checkVariants(command: IssueCartCommand): Promise<void> {
    const found = await this.pricing.price(command.lines.map((line) => line.variantId));
    const issues = command.lines.flatMap((line, index) =>
      found.get(line.variantId)?.published
        ? []
        : [
            {
              field: `lines[${index}].variantId`,
              message: 'La variante no existe o no está disponible',
            },
          ]
    );
    if (issues.length > 0) throw new FieldValidationError(issues);
  }

  // Genera un código nuevo en cada intento; si los cuatro chocan no guarda nada.
  private async insert(command: IssueCartCommand, ref: Ref | null, now: Date): Promise<Cart> {
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const cart = this.newCart(command, ref, now);
      if (await this.carts.insert(cart)) return cart;
    }
    throw new CartCodeUnavailableError();
  }

  private newCart(command: IssueCartCommand, ref: Ref | null, now: Date): Cart {
    const { cartMaxLines, cartMaxUnits, cartTtlSeconds } = this.settings;
    const limits = { maxLines: cartMaxLines, maxUnits: cartMaxUnits, ttlSeconds: cartTtlSeconds };
    const lines = command.lines.map(({ variantId, units }) => ({ variantId, units }));
    return Cart.issue({ code: CartCode.generate(), lines, ref }, now, limits);
  }
}

function refIssues(command: IssueCartCommand): FieldIssue[] {
  if (command.ref === null) return [];
  try {
    Ref.of(command.ref);
    return [];
  } catch (error) {
    if (!(error instanceof InvalidRefError)) throw error;
    return [{ field: 'ref', message: error.message }];
  }
}

// Las unidades de cada línea y las variantes repetidas (la segunda aparición).
function lineIssues(command: IssueCartCommand): FieldIssue[] {
  const seen = new Set<string>();
  return command.lines.flatMap((line, index) => {
    const found: FieldIssue[] = [];
    if (!Number.isInteger(line.units) || line.units < 1) {
      found.push({
        field: `lines[${index}].units`,
        message: 'Las unidades deben ser un entero de 1 o más',
      });
    }
    if (seen.has(line.variantId)) {
      found.push({ field: `lines[${index}].variantId`, message: 'La variante está repetida' });
    }
    seen.add(line.variantId);
    return found;
  });
}
