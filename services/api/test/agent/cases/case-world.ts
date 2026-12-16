import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ToolRegistry } from '../../../src/agent/application/tools/tool-registry.js';
import { DEFAULT_BUSINESS_TEXTS } from '../../../src/agent/domain/default-business-texts.js';
import type { ToolResult } from '../../../src/agent/domain/tool-results.js';
import { ledgerFrom, type FactLedger } from '../../../src/agent/domain/validator/fact-ledger.js';
import {
  FixtureCatalogLookup,
  FixtureOrderLookup,
} from '../../../src/agent/testing/fixture-tools.js';
import { parseCaseFile, toolsOfTurn, type AgentCase } from './case-format.js';

const CASES_DIR = join(process.cwd(), 'test', 'agent', 'cases');

// Lee un archivo de casos de test/agent/cases. Si no existe, lanza: una prueba que lo necesita falla.
export function loadCases(file: string): AgentCase[] {
  return parseCaseFile(JSON.parse(readFileSync(join(CASES_DIR, file), 'utf8')));
}

export const CASE_FILES = ['builder.json', 'independent.json'] as const;

// Los resultados que dan las herramientas esperadas de un turno, ejecutadas contra los fixtures.
export async function toolResultsOf(
  registry: ToolRegistry,
  item: AgentCase,
  turn: number
): Promise<ToolResult[]> {
  const results: ToolResult[] = [];
  for (const [index, tool] of toolsOfTurn(item, turn).entries()) {
    const context = {
      ...{ conversationId: item.id, phone: item.contact.phone, name: item.contact.name },
      ...{ inboundMessageId: `${item.id}-${String(turn)}`, step: index + 1 },
    };
    const outcome = await registry.run(tool.name, JSON.stringify(tool.args), context);
    if ('valid' in outcome && outcome.result !== undefined) {
      results.push({ name: tool.name, result: outcome.result });
    }
  }
  return results;
}

// El libro de hechos del último turno: sus herramientas son «de esta corrida» y las de los turnos
// anteriores, solo «de la conversación».
export async function ledgerOfCase(item: AgentCase): Promise<FactLedger> {
  const registry = new ToolRegistry(new FixtureCatalogLookup(), new FixtureOrderLookup());
  const last = item.turns.length - 1;
  const earlier: ToolResult[] = [];
  for (let turn = 0; turn < last; turn += 1)
    earlier.push(...(await toolResultsOf(registry, item, turn)));
  const run = await toolResultsOf(registry, item, last);
  return ledgerFrom({
    runResults: run,
    conversationResults: [...earlier, ...run],
    businessTexts: Object.values(DEFAULT_BUSINESS_TEXTS),
  });
}
