import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { envSchema } from '../../src/shared/infrastructure/config/env.schema.js';
import { buildDataSourceOptions } from '../../src/shared/infrastructure/database/database.config.js';
import { retryOnDeadlock, truncateAll } from './db.js';

const PROBE = 'create table if not exists harness_probe (id serial primary key, v text)';

async function bootDataSource(): Promise<DataSource> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const dataSource = moduleRef.get(DataSource);
  await dataSource.query(PROBE);
  return dataSource;
}

const count = async (dataSource: DataSource, table: string): Promise<number> => {
  const [{ n }] = await dataSource.query(`select count(*)::int as n from ${table}`);
  return n;
};

describe('truncateAll', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await bootDataSource();
  });

  afterAll(async () => {
    await dataSource.query('drop table if exists harness_probe');
    await dataSource.destroy();
  });

  it('vacía las tablas y reinicia los identificadores', async () => {
    await dataSource.query("insert into harness_probe (v) values ('a'), ('b')");
    await truncateAll(dataSource);

    const [{ id }] = await dataSource.query(
      "insert into harness_probe (v) values ('c') returning id"
    );
    expect(id).toBe(1);
  });

  it('conserva el historial de migraciones', async () => {
    await truncateAll(dataSource);

    expect(await count(dataSource, 'migrations')).toBeGreaterThan(0);
  });
});

describe('truncateAll: interruptor del agente', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await bootDataSource();
  });

  afterAll(async () => {
    await dataSource.query('drop table if exists harness_probe');
    await dataSource.destroy();
  });

  it('deja la fila de channel_settings con el agente encendido', async () => {
    await dataSource.query('UPDATE channel_settings SET agent_enabled = false WHERE id = 1');

    await truncateAll(dataSource);

    const rows = await dataSource.query('SELECT id, agent_enabled FROM channel_settings');
    expect(rows).toEqual([{ id: 1, agent_enabled: true }]);
  });
});

describe('Salvaguarda de la base de desarrollo', () => {
  it('truncateAll se niega a operar sobre una base que no termina en _test', async () => {
    const env = envSchema.parse({ ...process.env, DB_NAME: 'clic_moda' });
    const devSource = new DataSource({ ...buildDataSourceOptions(env), migrations: [] });
    await devSource.initialize();

    await expect(truncateAll(devSource)).rejects.toThrow(/no es una base de pruebas/);
    await devSource.destroy();
  });
});

const deadlock = (): Error => Object.assign(new Error('x'), { code: '40P01' });

describe('retryOnDeadlock', () => {
  it('repite tras dos interbloqueos y devuelve el resultado', async () => {
    const run = vi.fn().mockRejectedValueOnce(deadlock()).mockRejectedValueOnce(deadlock());
    run.mockResolvedValue(7);

    expect(await retryOnDeadlock(run)).toBe(7);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it('reconoce el interbloqueo por su mensaje', async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error('deadlock detected'));
    run.mockResolvedValue('ok');

    expect(await retryOnDeadlock(run)).toBe('ok');
  });

  it('otro error no se repite', async () => {
    const error = Object.assign(new Error('dup'), { code: '23505' });
    const run = vi.fn().mockRejectedValue(error);

    await expect(retryOnDeadlock(run)).rejects.toBe(error);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('el quinto interbloqueo se relanza', async () => {
    const error = deadlock();
    const run = vi.fn().mockRejectedValue(error);

    await expect(retryOnDeadlock(run)).rejects.toBe(error);
    expect(run).toHaveBeenCalledTimes(5);
  });
});
