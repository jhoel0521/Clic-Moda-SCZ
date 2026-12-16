import type { CatalogLookup } from '../ports/catalog-lookup.port.js';
import { result, type AgentTool } from './agent-tool.js';

export class CheckAvailabilityTool implements AgentTool<'check_availability'> {
  readonly name = 'check_availability';
  readonly spec = {
    name: 'check_availability',
    description:
      'Da el precio y el estado de disponibilidad (hay, quedan pocas o agotada) de cada talla y color de un modelo. No da cantidades.',
    parameters: {
      type: 'object',
      properties: { slug: { type: 'string', description: 'El slug del modelo, de search_models' } },
      required: ['slug'],
    },
  } as const;

  constructor(private readonly catalog: CatalogLookup) {}

  async execute(args: { slug: string }) {
    const model = await this.catalog.availability(args.slug);
    return result(model ?? { found: false });
  }
}
