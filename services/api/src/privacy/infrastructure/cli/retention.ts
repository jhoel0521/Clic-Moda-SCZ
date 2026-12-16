import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../../app.module.js';
import { RunRetentionUseCase } from '../../application/use-cases/run-retention.use-case.js';
import { runCommand } from './retention-command.js';

// Adaptador de entrada (CLI) de RunRetentionUseCase. Se ejecuta compilado, sin gestor de paquetes:
//   node dist/privacy/infrastructure/cli/retention.js              simula y cuenta
//   node dist/privacy/infrastructure/cli/retention.js --aplicar    borra de forma definitiva
// No arranca la pasada diaria: esa solo la arranca `main.ts`.
async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    await runCommand(process.argv.slice(2), app.get(RunRetentionUseCase), console.log);
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
