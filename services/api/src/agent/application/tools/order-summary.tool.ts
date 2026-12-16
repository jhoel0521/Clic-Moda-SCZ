import type { OrderLookup } from '../ports/order-lookup.port.js';
import { result, type AgentTool, type ToolContext } from './agent-tool.js';

export class OrderSummaryTool implements AgentTool<'order_summary'> {
  readonly name = 'order_summary';
  readonly spec = {
    name: 'order_summary',
    description:
      'Lista los pedidos abiertos o pagados de esta clienta (hasta 5, el más nuevo primero).',
    parameters: { type: 'object', properties: {} },
  } as const;

  constructor(private readonly orders: OrderLookup) {}

  async execute(_args: unknown, context: ToolContext) {
    return result({ orders: await this.orders.list(context.phone) });
  }
}
