import { parseArgs } from 'node:util';
import { retentionLine } from '../../application/retention-line.js';
import type { RunRetentionUseCase } from '../../application/use-cases/run-retention.use-case.js';

export const RETENTION_USAGE = 'Uso: retention [--aplicar]';

function wantsToApply(argv: string[]): boolean {
  try {
    const { values } = parseArgs({
      args: argv,
      options: { aplicar: { type: 'boolean' } },
      allowPositionals: false,
    });
    return values.aplicar === true;
  } catch {
    throw new Error(RETENTION_USAGE);
  }
}

// Sin opciones simula; con `--aplicar` borra, aunque `RETENTION_PURGE` sea `off` o `simulate`: es un acto
// explícito del operador (D5). Imprime una sola línea con los conteos.
export async function runCommand(
  argv: string[],
  useCase: Pick<RunRetentionUseCase, 'execute'>,
  print: (line: string) => void
): Promise<void> {
  const mode = wantsToApply(argv) ? 'APPLY' : 'SIMULATE';
  const run = await useCase.execute({ mode, trigger: 'CLI' });
  print(retentionLine(run.mode, run));
}
