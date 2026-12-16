import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { accountErasureLogContract } from '../../testing/account-erasure-log.contract.js';
import { FileAccountErasureLog } from './file-account-erasure-log.js';

const folders: string[] = [];

// Cada caso usa un archivo nuevo, dentro de una carpeta que todavía no existe (el registro la crea).
const newPath = (): string => {
  const folder = mkdtempSync(join(tmpdir(), 'erasure-log-'));
  folders.push(folder);
  return join(folder, 'registro', 'cuentas-borradas.log');
};

afterAll(() => {
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

accountErasureLogContract('archivo', () => new FileAccountErasureLog(newPath()));

describe('FileAccountErasureLog: formato del archivo', () => {
  // DR «What the log keeps»
  it('cada línea tiene solo una fecha y un id', async () => {
    const path = newPath();
    const log = new FileAccountErasureLog(path);
    await log.record(randomUUID(), new Date('2026-12-01T10:00:00.000Z'));
    await log.record(randomUUID(), new Date('2026-12-02T10:00:00.000Z'));

    const lines = readFileSync(path, 'utf8').trimEnd().split('\n');

    expect(lines).toHaveLength(2);
    for (const line of lines) expect(line).toMatch(/^\S+\t[0-9a-f-]{36}$/);
  });

  it('ignora una línea dañada sin fallar', async () => {
    const path = newPath();
    const log = new FileAccountErasureLog(path);
    const id = randomUUID();
    await log.record(id, new Date('2026-12-01T10:00:00.000Z'));
    appendFileSync(path, 'una línea sin el formato\n');

    expect(await log.since(new Date(0))).toEqual([id]);
  });
});
