import { NestFactory } from '@nestjs/core';
import type { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { RunRetentionUseCase } from '../../src/privacy/application/use-cases/run-retention.use-case.js';
import { runCommand } from '../../src/privacy/infrastructure/cli/retention-command.js';
import { newDataSource } from '../inventory/legacy-migrations.js';

let db: DataSource;
let previous: string | undefined;

beforeAll(async () => {
  db = await newDataSource();
});

afterAll(async () => {
  await db.destroy();
});

beforeEach(async () => {
  previous = process.env.RETENTION_PURGE;
  process.env.RETENTION_PURGE = 'on';
  await db.query('TRUNCATE retention_runs');
});

afterEach(() => {
  if (previous === undefined) delete process.env.RETENTION_PURGE;
  else process.env.RETENTION_PURGE = previous;
});

const runCount = async (): Promise<number> =>
  (await db.query('SELECT count(*)::int AS n FROM retention_runs'))[0].n;

describe('un comando de la API con RETENTION_PURGE=on', () => {
  // DR «A command does not start the pass»
  it('crear el contexto y cerrarlo no agrega ninguna fila a retention_runs', async () => {
    const context = await NestFactory.createApplicationContext(AppModule, { logger: false });
    await new Promise((resolve) => setTimeout(resolve, 500));
    await context.close();

    expect(await runCount()).toBe(0);
  });

  it('el comando de borrado agrega solo su propia fila', async () => {
    const context = await NestFactory.createApplicationContext(AppModule, { logger: false });
    try {
      await runCommand([], context.get(RunRetentionUseCase), () => undefined);
      await new Promise((resolve) => setTimeout(resolve, 500));
    } finally {
      await context.close();
    }

    expect(await runCount()).toBe(1);
  });
});
