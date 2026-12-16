import type { OrderLookup } from '../ports/order-lookup.port.js';
import { result, type AgentTool } from './agent-tool.js';

export class ReadCartTool implements AgentTool<'read_cart'> {
  readonly name = 'read_cart';
  readonly spec = {
    name: 'read_cart',
    description:
      'Lee un código de carrito de la tienda: las líneas con el precio y la disponibilidad de hoy. No lo consume.',
    parameters: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'El código del carrito, de 8 caracteres' },
      },
      required: ['code'],
    },
  } as const;

  constructor(private readonly orders: OrderLookup) {}

  async execute(args: { code: string }) {
    const cart = await this.orders.cart(args.code);
    return result(cart ? { found: true, ...cart } : { found: false });
  }
}
