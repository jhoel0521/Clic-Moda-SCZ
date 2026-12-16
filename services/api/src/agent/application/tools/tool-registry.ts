import type { ToolName } from '../../domain/agent-values.js';
import { parseToolCall, type ToolArguments } from '../../domain/tool-arguments.js';
import type { CatalogLookup } from '../ports/catalog-lookup.port.js';
import type { ToolSpec } from '../ports/language-model.port.js';
import type { OrderLookup } from '../ports/order-lookup.port.js';
import type { AgentTool, ToolContext, ToolOutcome } from './agent-tool.js';
import { CheckAvailabilityTool } from './check-availability.tool.js';
import { FindOrderTool } from './find-order.tool.js';
import { HandoffTool } from './handoff.tool.js';
import { HoldPairTool } from './hold-pair.tool.js';
import { OrderSummaryTool } from './order-summary.tool.js';
import { ReadCartTool } from './read-cart.tool.js';
import { SearchModelsTool } from './search-models.tool.js';

// El resultado de pedirle al registro una llamada del modelo: argumentos inválidos (no se ejecuta), o lo que
// devolvió la herramienta. `args` es lo ya validado, para guardarlo en el libro.
export type RegistryOutcome =
  | { readonly kind: 'invalid'; readonly reason: 'UNKNOWN_TOOL' | 'NOT_JSON' | 'INVALID' }
  | ({ readonly valid: true; readonly args: ToolArguments } & ToolOutcome);

type Anyone = AgentTool<ToolName>;

// Las siete herramientas del agente (D5). El registro lee el texto de argumentos que manda el modelo, lo
// valida con las funciones puras del dominio y ejecuta con el contexto que pone el servidor.
export class ToolRegistry {
  private readonly tools: ReadonlyMap<string, Anyone>;

  constructor(catalog: CatalogLookup, orders: OrderLookup) {
    const all = [
      ...[new SearchModelsTool(catalog), new CheckAvailabilityTool(catalog)],
      ...[new FindOrderTool(orders), new ReadCartTool(orders), new HoldPairTool(orders)],
      ...[new OrderSummaryTool(orders), new HandoffTool()],
    ] as unknown as Anyone[];
    this.tools = new Map(all.map((tool) => [tool.name, tool]));
  }

  specs(): ToolSpec[] {
    return [...this.tools.values()].map((tool) => tool.spec);
  }

  async run(name: string, rawArguments: string, context: ToolContext): Promise<RegistryOutcome> {
    const parsed = parseToolCall(name, rawArguments);
    if (!parsed.ok) return { kind: 'invalid', reason: parsed.reason };
    const tool = this.tools.get(parsed.args.name) as unknown as AgentTool<never>;
    const outcome = await tool.execute(parsed.args as never, context);
    return { valid: true, args: parsed.args, ...outcome };
  }
}
