import { randomUUID } from 'node:crypto';
import { InMemoryAccountErasureLog } from '../../testing/in-memory-account-erasure-log.js';
import { runReapply } from './reapply-erasures-command.js';

async function build() {
  const log = new InMemoryAccountErasureLog();
  const [before, first, second] = [randomUUID(), randomUUID(), randomUUID()];
  await log.record(before, new Date('2026-12-13T23:59:59Z'));
  await log.record(first, new Date('2026-12-14T00:00:00Z'));
  await log.record(second, new Date('2026-12-14T09:00:00Z'));
  const execute = vi.fn(async ({ accountId }: { accountId: string }) => accountId === first);
  const lines: string[] = [];
  return {
    log,
    ids: { before, first, second },
    execute,
    lines,
    print: (l: string) => lines.push(l),
  };
}

function reapplyCasesPart1(): void {
  it('con dos ids, uno inexistente, imprime «1 de 2» y borra con reapply', async () => {
    const { log, ids, execute, lines, print } = await build();

    await runReapply(['--desde', '2026-12-14'], log, { execute }, print);

    expect(lines).toEqual(['Borrados vueltos a aplicar: 1 de 2']);
    expect(execute).toHaveBeenCalledWith({ accountId: ids.first, reapply: true });
    expect(execute).toHaveBeenCalledWith({ accountId: ids.second, reapply: true });
    expect(execute).not.toHaveBeenCalledWith({ accountId: ids.before, reapply: true });
  });
}

function reapplyCasesPart2(): void {
  it.each([
    [[]],
    [['--desde']],
    [['--desde', '14/12/2026']],
    [['--desde', '2026-13-45']],
    [['--otro', 'x']],
  ])('los argumentos %j lanzan el texto de uso', async (argv) => {
    const { log, execute, print } = await build();

    await expect(runReapply(argv, log, { execute }, print)).rejects.toThrow(
      'Uso: reapply-erasures --desde AAAA-MM-DD'
    );
    expect(execute).not.toHaveBeenCalled();
  });
}

function reapplyCasesPart3(): void {
  it('si un borrado falla, el error sube y no imprime nada', async () => {
    const { log, lines, print } = await build();
    const execute = vi.fn(async () => {
      throw new Error('base caída');
    });

    await expect(runReapply(['--desde', '2026-12-14'], log, { execute }, print)).rejects.toThrow(
      'base caída'
    );
    expect(lines).toEqual([]);
  });
}

function reapplyCases(): void {
  reapplyCasesPart1();
  reapplyCasesPart2();
  reapplyCasesPart3();
}

describe('runReapply', reapplyCases);
