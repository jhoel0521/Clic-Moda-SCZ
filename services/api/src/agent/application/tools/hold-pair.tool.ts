import type { HoldLine } from '../../domain/tool-arguments.js';
import type { OrderLookup } from '../ports/order-lookup.port.js';
import { result, type AgentTool, type ToolContext } from './agent-tool.js';

export class HoldPairTool implements AgentTool<'hold_pair'> {
  readonly name = 'hold_pair';
  readonly spec = {
    name: 'hold_pair',
    description:
      'Aparta pares para esta clienta, con un código de carrito o con una lista de SKU de 1 o 2 unidades. No cobra: el pago lo confirma una persona. Solo con held true el par quedó apartado; con reason PENDING todavía se está apartando. Máximo 2 pares por clienta.',
    parameters: {
      type: 'object',
      properties: {
        cartCode: { type: 'string', description: 'Código de carrito (si no hay lines)' },
        lines: {
          type: 'array',
          description: 'Líneas por SKU (si no hay cartCode)',
          items: {
            type: 'object',
            properties: { sku: { type: 'string' }, units: { type: 'integer', enum: [1, 2] } },
            required: ['sku', 'units'],
          },
        },
      },
    },
  } as const;

  constructor(private readonly orders: OrderLookup) {}

  async execute(
    args: { cartCode: string | null; lines: readonly HoldLine[] | null },
    context: ToolContext
  ) {
    const key = `agent:${context.inboundMessageId}:${String(context.step)}`;
    const { phone, name } = context;
    const outcome = await this.orders.hold({ phone, name, key, ...args });
    if (outcome.held) return result({ held: true, ...outcome.order });
    // Con `PENDING` el par todavía no está apartado: se devuelve solo el código, nunca `held: true`.
    if ('order' in outcome)
      return result({ held: false, reason: outcome.reason, code: outcome.order.code });
    return result(outcome);
  }
}
