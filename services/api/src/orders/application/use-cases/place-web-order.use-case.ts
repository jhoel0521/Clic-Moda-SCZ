import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  FieldValidationError,
  type FieldIssue,
} from '../../../shared/domain/errors/domain.error.js';
import type { PlaceOrderResult } from '../dtos/order.dtos.js';
import type { PlaceWebOrderCommand, PlaceWebOrderResult } from '../dtos/web-order.dtos.js';
import { CATALOG_PRICING, type CatalogPricingPort } from '../ports/catalog-pricing.port.js';
import { toPublicOrder } from '../support/public-order.js';
import { DescribeOrderLinesUseCase } from './describe-order-lines.use-case.js';
import { PlaceOrderUseCase } from './place-order.use-case.js';

const NAME_MAX_LENGTH = 80;
const NAME_MESSAGE = 'Escribe tu nombre (hasta 80 caracteres)';
// Los caracteres de control salvo los saltos de línea, y los que invierten la dirección del texto.
const CONTROL = /(?![\n\r])\p{Cc}/gu;
const DIRECTION = /[‎‏‪-‮⁦-⁩]/gu;
const LINE_FIELD = /^lines\[(\d+)\]\.variantId$/;

// Crea un pedido desde la tienda (D3): limpia el nombre, resuelve los SKU y delega en el pedido del
// personal con origen `WEB`. Cada paso es una función privada.
@Injectable()
export class PlaceWebOrderUseCase implements UseCase<PlaceWebOrderCommand, PlaceWebOrderResult> {
  constructor(
    private readonly placeOrder: PlaceOrderUseCase,
    @Inject(CATALOG_PRICING) private readonly pricing: CatalogPricingPort,
    private readonly describeLines: DescribeOrderLinesUseCase
  ) {}

  async execute(command: PlaceWebOrderCommand): Promise<PlaceWebOrderResult> {
    const name = this.cleanName(command.customer.name);
    const variantIds = await this.resolveSkus(command);
    const placed = await this.delegate(command, name, variantIds).catch((error: unknown) =>
      this.renameLineFields(error)
    );
    return this.toView(placed);
  }

  // Paso 1: el nombre limpio, de 1 a 80 caracteres.
  private cleanName(raw: string | null): string {
    const name = (raw ?? '')
      .replace(CONTROL, '')
      .replace(DIRECTION, '')
      .replace(/[\n\r]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (name.length === 0 || name.length > NAME_MAX_LENGTH) {
      throw new FieldValidationError([{ field: 'customer.name', message: NAME_MESSAGE }]);
    }
    return name;
  }

  // Paso 2: el id de la variante de cada línea. Los problemas salen juntos, antes de registrar a nadie.
  private async resolveSkus(command: PlaceWebOrderCommand): Promise<string[]> {
    const keys = command.lines.map((line) => line.sku.toLowerCase());
    const found =
      keys.length > 0 ? await this.pricing.variantIdsBySku([...new Set(keys)]) : new Map();
    const issues: FieldIssue[] = [];
    const seen = new Set<string>();
    keys.forEach((key, index) => {
      if (seen.has(key)) issues.push(skuIssue(index, 'Ese producto está repetido'));
      else if (!found.has(key)) issues.push(skuIssue(index, 'Ese producto ya no existe'));
      seen.add(key);
    });
    if (issues.length > 0) throw new FieldValidationError(issues);
    return keys.map((key) => found.get(key) as string);
  }

  // Paso 3: el pedido del personal con origen `WEB`, sin creador.
  private delegate(
    command: PlaceWebOrderCommand,
    name: string,
    variantIds: string[]
  ): Promise<PlaceOrderResult> {
    const lines = command.lines.map((line, index) => ({
      variantId: variantIds[index] as string,
      units: line.units,
    }));
    return this.placeOrder.execute({
      ...{ source: 'WEB', cartCode: null, lines, deliveryMode: command.deliveryMode },
      ...{ customer: { phone: command.customer.phone, name }, recipientName: name },
      ...{ ref: command.ref, idempotencyKey: command.idempotencyKey, createdBy: null },
    });
  }

  // Paso 4: el campo de la variante pasa a ser el del SKU; lo demás sale tal cual.
  private renameLineFields(error: unknown): never {
    if (!(error instanceof FieldValidationError)) throw error;
    throw new FieldValidationError(
      error.issues.map((issue) => {
        const index = LINE_FIELD.exec(issue.field)?.[1];
        return index === undefined
          ? issue
          : skuIssue(Number(index), 'Ese producto no está disponible');
      })
    );
  }

  // Paso 5: la vista pública, con las líneas descritas.
  private async toView(placed: PlaceOrderResult): Promise<PlaceWebOrderResult> {
    const descriptions = await this.describeLines.execute(placed.order.lines);
    return { order: toPublicOrder(placed.order, descriptions), replayed: placed.replayed };
  }
}

const skuIssue = (index: number, message: string): FieldIssue => ({
  field: `lines[${index}].sku`,
  message,
});
