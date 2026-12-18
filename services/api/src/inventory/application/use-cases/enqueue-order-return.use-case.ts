import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import { StockCommand } from '../../domain/entities/stock-command.entity.js';
import { IdempotencyConflictError } from '../../domain/errors/inventory.errors.js';
import {
  MOVEMENT_TYPES_REPOSITORY,
  type MovementTypesRepository,
} from '../../domain/movement-types.repository.port.js';
import {
  STOCK_COMMANDS_REPOSITORY,
  type StockCommandsRepository,
} from '../../domain/stock-commands.repository.port.js';
import { VariantId } from '../../domain/value-objects/ids.vo.js';
import {
  IdempotencyKey,
  Operator,
  Quantity,
  Reason,
} from '../../domain/value-objects/stock-values.vo.js';
import { TypeCode } from '../../domain/value-objects/type-values.vo.js';

const RETURN_TYPE = 'CUSTOMER_RETURN';

// Un par (o varios de la misma variante) que vuelve a la venta, tal como lo trae `order.returned`.
export interface ReturnedLineInput {
  readonly lineNo: number;
  readonly variantId: string;
  readonly units: number;
}

export interface EnqueueOrderReturn {
  readonly orderId: string;
  readonly number: number;
  readonly returnedBy: string;
  readonly lines: readonly ReturnedLineInput[];
  // El número de la devolución `PAIRS` que los trae; null en el cierre del pedido (`order.returned`).
  readonly refundNo: number | null;
}

// `created`: los ingresos nuevos; los que ya estaban encolados no cuentan.
export interface EnqueueOrderReturnResult {
  readonly created: number;
}

// La clave de una línea: si la entrega se repite, la misma línea no suma dos veces (D6). Sin `refundNo`
// (el cierre, también el ya guardado) es la clave de siempre; con él, dos devoluciones de la misma línea
// suman dos veces (D5). La más larga: 13 + 36 + 1 + 5 + 1 + 5 = 61 de 64 caracteres.
export const orderReturnKey = (
  orderId: string,
  lineNo: number,
  refundNo: number | null = null
): string =>
  refundNo === null
    ? `order-return:${orderId}:${lineNo}`
    : `order-refund:${orderId}:${refundNo}:${lineNo}`;

// Encola un ingreso por cada línea que vuelve a la venta (D6). No pasa por `EnqueueStockCommandUseCase`:
// ese rechaza una variante desactivada, y el par devuelto existe y hay que contarlo. Usa solo
// inventario (suscriptor de pedidos): no se exporta.
@Injectable()
export class EnqueueOrderReturnUseCase implements UseCase<
  EnqueueOrderReturn,
  EnqueueOrderReturnResult
> {
  constructor(
    @Inject(STOCK_COMMANDS_REPOSITORY) private readonly commands: StockCommandsRepository,
    @Inject(MOVEMENT_TYPES_REPOSITORY) private readonly types: MovementTypesRepository,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(input: EnqueueOrderReturn): Promise<EnqueueOrderReturnResult> {
    if (input.lines.length === 0) return { created: 0 };
    const typeCode = await this.returnTypeCode();
    const now = this.clock.now();
    let created = 0;
    let failure: unknown = null;
    for (const line of input.lines) {
      try {
        const command = this.commandOf(input, line, typeCode, now);
        if ((await this.commands.enqueue(command)).created) created += 1;
      } catch (error) {
        if (error instanceof IdempotencyConflictError) continue;
        failure ??= error;
      }
    }
    // Una línea que falla no frena a las demás; el error sube al final para reintentar la entrega.
    if (failure !== null) throw failure;
    return { created };
  }

  // «Devolución de cliente», o «Ingreso» si el Gerente lo desactivó.
  private async returnTypeCode(): Promise<TypeCode> {
    const type = await this.types.findByCode(TypeCode.of(RETURN_TYPE));
    const usable = type !== null && type.active && type.kind === 'RECEIVE';
    return TypeCode.of(usable ? RETURN_TYPE : 'RECEIVE');
  }

  private commandOf(
    input: EnqueueOrderReturn,
    line: ReturnedLineInput,
    typeCode: TypeCode,
    now: Date
  ): StockCommand {
    return StockCommand.accept(
      {
        variantId: VariantId.of(line.variantId),
        type: 'RECEIVE',
        typeCode,
        quantity: Quantity.positive(line.units),
        reason: Reason.of(`Devolución pedido ${input.number}`),
        operator: Operator.of(input.returnedBy),
        idempotencyKey: IdempotencyKey.of(
          orderReturnKey(input.orderId, line.lineNo, input.refundNo ?? null)
        ),
      },
      now
    );
  }
}
