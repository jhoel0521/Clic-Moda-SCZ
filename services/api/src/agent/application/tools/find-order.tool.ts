import type { OrderLookup } from '../ports/order-lookup.port.js';
import { result, type AgentTool, type ToolContext, type ToolOutcome } from './agent-tool.js';

export class FindOrderTool implements AgentTool<'find_order'> {
  readonly name = 'find_order';
  readonly spec = {
    name: 'find_order',
    description:
      'Busca un pedido de esta clienta por su código, por ejemplo A-0001. Solo ve los pedidos de su propio número.',
    parameters: {
      type: 'object',
      properties: { code: { type: 'string', description: 'El código del pedido, como A-0001' } },
      required: ['code'],
    },
  } as const;

  constructor(private readonly orders: OrderLookup) {}

  // Un código bien formado que no se encuentra termina la corrida: una persona busca el pedido (D5).
  async execute(args: { code: string }, context: ToolContext): Promise<ToolOutcome> {
    const order = await this.orders.find(args.code, context.phone);
    if (!order) return { kind: 'stop', reason: 'ORDER_NOT_FOUND', result: { found: false } };
    return result({ found: true, ...order });
  }
}
