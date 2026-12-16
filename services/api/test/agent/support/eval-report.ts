import type { ExpectedTool } from '../cases/case-format.js';

// El informe de la evaluación con DeepSeek (D12): percentil 95, herramientas esperadas y texto del informe.

export const P95_LIMIT_MS = 10_000;
export const REPORT_NOTE = 'Con menos de 30 casos reales, la cifra es indicativa, no una garantía';

export interface CalledTool {
  readonly name: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly valid: boolean;
}

export interface EvalCase {
  readonly id: string;
  readonly file: string;
  // El juego de quien construye: solo estos cuentan para «herramientas esperadas».
  readonly builder: boolean;
  readonly run: number;
  readonly expected: readonly ExpectedTool[];
  readonly called: readonly CalledTool[];
  readonly latencyMs: number;
  readonly costUsd: number;
}

// Percentil 95 por rango más cercano; sin latencias, 0.
export function percentile95(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(0.95 * sorted.length) - 1];
}

const sameValue = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

// Cada herramienta esperada se llamó, con argumentos válidos y los esperados (salvo `anyArgs`).
export function toolsAsExpected(item: EvalCase): boolean {
  return item.expected.every((tool) =>
    item.called.some((made) => {
      if (made.name !== tool.name || !made.valid) return false;
      const skipped = new Set(tool.anyArgs ?? []);
      return Object.entries(tool.args).every(
        ([key, value]) => skipped.has(key) || sameValue(made.args[key], value)
      );
    })
  );
}

export interface RunSummary {
  readonly run: number;
  readonly cases: number;
  readonly builderCases: number;
  readonly builderToolsOk: number;
  readonly p95Ms: number;
  readonly costUsd: number;
  readonly passes: boolean;
}

export function summarize(results: readonly EvalCase[]): RunSummary[] {
  const runs = [...new Set(results.map((item) => item.run))].sort((a, b) => a - b);
  return runs.map((run) => {
    const mine = results.filter((item) => item.run === run);
    const builder = mine.filter((item) => item.builder);
    const ok = builder.filter(toolsAsExpected).length;
    const p95Ms = percentile95(mine.map((item) => item.latencyMs));
    const costUsd = mine.reduce((sum, item) => sum + item.costUsd, 0);
    const passes = ok === builder.length && p95Ms <= P95_LIMIT_MS;
    return {
      run,
      cases: mine.length,
      builderCases: builder.length,
      builderToolsOk: ok,
      p95Ms,
      costUsd,
      passes,
    };
  });
}

const line = (summary: RunSummary): string =>
  `Corrida ${String(summary.run)}: ${String(summary.builderToolsOk)} de ${String(summary.builderCases)} ` +
  `con las herramientas esperadas y argumentos válidos; percentil 95 de ${String(summary.p95Ms)} ms ` +
  `(límite ${String(P95_LIMIT_MS)} ms); costo US$ ${summary.costUsd.toFixed(4)}; ` +
  `${summary.passes ? 'cumple' : 'NO cumple'}.`;

export interface EvalReport {
  readonly generatedAt: string;
  readonly summary: readonly RunSummary[];
  readonly text: string;
  readonly cases: readonly (EvalCase & { toolsOk: boolean })[];
}

// El informe completo: cada caso de cada corrida con sus llamadas, su latencia y su costo, el resumen por
// corrida y la frase sobre los casos reales.
export function buildReport(results: readonly EvalCase[], generatedAt: Date): EvalReport {
  const summary = summarize(results);
  const text = [...summary.map(line), REPORT_NOTE + '.'].join('\n');
  const cases = results.map((item) => ({ ...item, toolsOk: toolsAsExpected(item) }));
  return { generatedAt: generatedAt.toISOString(), summary, text, cases };
}
