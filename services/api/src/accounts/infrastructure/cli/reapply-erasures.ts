import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../../app.module.js';
import { ACCOUNT_ERASURE_LOG } from '../../application/ports/account-erasure-log.port.js';
import { DeleteAccountUseCase } from '../../application/use-cases/delete-account.use-case.js';
import { runReapply } from './reapply-erasures-command.js';

// Adaptador de entrada (CLI): vuelve a aplicar los borrados de cuentas anotados desde una fecha. Se ejecuta
// compilado, y `deploy/restore.sh` lo corre después de restaurar una copia:
//   node dist/accounts/infrastructure/cli/reapply-erasures.js --desde 2026-12-14
// Si algo falla sale con código 1. No arranca la pasada diaria de borrado por plazo.
async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const log = app.get(ACCOUNT_ERASURE_LOG);
    await runReapply(process.argv.slice(2), log, app.get(DeleteAccountUseCase), console.log);
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
