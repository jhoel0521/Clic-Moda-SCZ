import { randomUUID } from 'node:crypto';
import type { AccountErasureLog } from '../application/ports/account-erasure-log.port.js';

type Factory = () => Promise<AccountErasureLog> | AccountErasureLog;

const DAY_1 = new Date('2026-12-01T10:00:00.000Z');
const DAY_2 = new Date('2026-12-02T10:00:00.000Z');
const DAY_3 = new Date('2026-12-03T10:00:00.000Z');
const EPOCH = new Date(0);

function recordCases(make: Factory): void {
  it('un registro vacío no devuelve ningún id', async () => {
    const log = await make();

    expect(await log.since(EPOCH)).toEqual([]);
  });

  it('record dos veces y since devuelve los dos ids en orden', async () => {
    const [log, first, second] = [await make(), randomUUID(), randomUUID()];
    await log.record(first, DAY_1);
    await log.record(second, DAY_2);

    expect(await log.since(EPOCH)).toEqual([first, second]);
  });

  it('since deja fuera lo anterior a la fecha, e incluye la fecha', async () => {
    const [log, first, second] = [await make(), randomUUID(), randomUUID()];
    await log.record(first, DAY_1);
    await log.record(second, DAY_2);

    expect(await log.since(DAY_2)).toEqual([second]);
  });

  it('un id anotado dos veces sale una sola vez', async () => {
    const [log, id] = [await make(), randomUUID()];
    await log.record(id, DAY_1);
    await log.record(id, DAY_2);

    expect(await log.since(EPOCH)).toEqual([id]);
  });
}

function pruneCases(make: Factory): void {
  it('prune quita lo anterior a la fecha y conserva el resto', async () => {
    const [log, old, kept, recent] = [await make(), randomUUID(), randomUUID(), randomUUID()];
    await log.record(old, DAY_1);
    await log.record(kept, DAY_2);
    await log.record(recent, DAY_3);

    await log.prune(DAY_2);

    expect(await log.since(EPOCH)).toEqual([kept, recent]);
  });

  it('prune sobre un registro vacío no falla', async () => {
    const log = await make();

    await expect(log.prune(DAY_3)).resolves.toBeUndefined();
  });

  it('los registros a la vez no pierden ninguna línea', async () => {
    const [log, ids] = [await make(), Array.from({ length: 20 }, () => randomUUID())];

    await Promise.all(ids.map((id) => log.record(id, DAY_2)));

    expect([...(await log.since(EPOCH))].sort()).toEqual([...ids].sort());
  });
}

// Contrato del puerto AccountErasureLog: lo cumplen el fake y el archivo. Cada `make` da un registro vacío.
export function accountErasureLogContract(label: string, make: Factory): void {
  describe(`AccountErasureLog (${label})`, () => {
    recordCases(make);
    pruneCases(make);
  });
}
