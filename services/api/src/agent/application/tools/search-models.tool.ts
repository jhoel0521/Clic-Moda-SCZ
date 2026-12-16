import type { CatalogLookup } from '../ports/catalog-lookup.port.js';
import { result, type AgentTool } from './agent-tool.js';

export class SearchModelsTool implements AgentTool<'search_models'> {
  readonly name = 'search_models';
  readonly spec = {
    name: 'search_models',
    description:
      'Busca modelos de la tienda por texto del nombre. Con talla, solo los que la tienen y están disponibles. Devuelve hasta 5.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Texto del nombre, de 2 a 60 caracteres' },
        size: { type: 'string', description: 'Talla, por ejemplo 38 (opcional)' },
      },
      required: ['query'],
    },
  } as const;

  constructor(private readonly catalog: CatalogLookup) {}

  async execute(args: { query: string; size: string | null }) {
    return result({ items: await this.catalog.search(args.query, args.size) });
  }
}
