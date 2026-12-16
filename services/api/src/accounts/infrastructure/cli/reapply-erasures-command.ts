import { parseArgs } from 'node:util';
import type { AccountErasureLog } from '../../application/ports/account-erasure-log.port.js';
import type { DeleteAccountUseCase } from '../../application/use-cases/delete-account.use-case.js';

export const REAPPLY_USAGE = 'Uso: reapply-erasures --desde AAAA-MM-DD';
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// El inicio (UTC) del día pedido: desde ahí, inclusive, se vuelven a aplicar los borrados.
function sinceOf(argv: string[]): Date {
  let desde: string | undefined;
  try {
    desde = parseArgs({ args: argv, options: { desde: { type: 'string' } } }).values.desde;
  } catch {
    throw new Error(REAPPLY_USAGE);
  }
  const date = desde && DAY.test(desde) ? new Date(`${desde}T00:00:00Z`) : null;
  if (!date || Number.isNaN(date.getTime())) throw new Error(REAPPLY_USAGE);
  return date;
}

// Vuelve a borrar las cuentas anotadas desde la fecha (después de restaurar una copia). Con `reapply` el
// caso de uso no anota otra vez y salta la cuenta que no existe. Si un borrado falla, el error sube.
export async function runReapply(
  argv: string[],
  erasureLog: Pick<AccountErasureLog, 'since'>,
  deleteAccount: Pick<DeleteAccountUseCase, 'execute'>,
  print: (line: string) => void
): Promise<void> {
  const ids = await erasureLog.since(sinceOf(argv));
  let applied = 0;
  for (const accountId of ids) {
    if (await deleteAccount.execute({ accountId, reapply: true })) applied++;
  }
  print(`Borrados vueltos a aplicar: ${applied} de ${ids.length}`);
}
