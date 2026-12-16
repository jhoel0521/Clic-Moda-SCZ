import {
  buildReport,
  P95_LIMIT_MS,
  percentile95,
  REPORT_NOTE,
  toolsAsExpected,
  type EvalCase,
} from '../../../test/agent/support/eval-report.js';

const SEARCH = {
  name: 'search_models' as const,
  turn: 0,
  args: { query: 'bota' },
  anyArgs: ['query'],
};
const CHECK = { name: 'check_availability' as const, turn: 0, args: { slug: 'bota-andes' } };

const made = (name: string, args: Record<string, unknown>, valid = true) => ({ name, args, valid });

function evalCase(extra: Partial<EvalCase> = {}): EvalCase {
  return {
    ...{ id: 'b01', file: 'builder.json', builder: true, run: 1, expected: [SEARCH, CHECK] },
    ...{
      called: [
        made('search_models', { query: 'botas' }),
        made('check_availability', { slug: 'bota-andes' }),
      ],
    },
    ...{ latencyMs: 1000, costUsd: 0.001 },
    ...extra,
  };
}

function percentileCases(): void {
  // SE «Report text»
  it('el percentil 95 de 40 latencias fijas es el de rango más cercano', () => {
    const latencies = Array.from({ length: 40 }, (_, index) => (index + 1) * 100);

    expect(percentile95(latencies)).toBe(3800);
    expect(percentile95([])).toBe(0);
    expect(percentile95([5000])).toBe(5000);
  });

  it('no depende del orden de las latencias', () => {
    expect(percentile95([900, 100, 500, 300])).toBe(900);
  });
}

function toolsCases(): void {
  it('acepta los argumentos esperados y deja pasar los de `anyArgs`', () => {
    expect(toolsAsExpected(evalCase())).toBe(true);
  });

  it.each([
    ['falta una herramienta', [made('search_models', { query: 'botas' })]],
    [
      'un argumento distinto',
      [made('search_models', {}), made('check_availability', { slug: 'otra' })],
    ],
    [
      'una llamada inválida',
      [made('search_models', {}), made('check_availability', { slug: 'bota-andes' }, false)],
    ],
  ])('no cumple si %s', (_label, called) => {
    expect(toolsAsExpected(evalCase({ called }))).toBe(false);
  });
}

function reportCases(): void {
  it('el informe trae cada caso, el resumen por corrida y la frase sobre los casos reales', () => {
    const results = [evalCase(), evalCase({ id: 'i01', file: 'independent.json', builder: false })];

    const report = buildReport(results, new Date('2026-12-15T12:00:00Z'));

    expect(report.cases).toHaveLength(2);
    expect(report.summary).toEqual([
      expect.objectContaining({ run: 1, builderToolsOk: 1, builderCases: 1, passes: true }),
    ]);
    expect(report.text).toContain(REPORT_NOTE);
    expect(report.text).toContain('1 de 1');
  });

  it('una corrida con un percentil 95 sobre el límite o una herramienta de menos no cumple', () => {
    const slow = evalCase({ latencyMs: P95_LIMIT_MS + 1 });
    const missing = evalCase({ run: 2, called: [] });

    const { summary } = buildReport([slow, missing], new Date());

    expect(summary.map((run) => run.passes)).toEqual([false, false]);
  });
}

describe('informe de la evaluación: percentil 95', percentileCases);
describe('informe de la evaluación: herramientas esperadas', toolsCases);
describe('informe de la evaluación: texto', reportCases);
