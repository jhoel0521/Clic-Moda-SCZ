import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { AccountErasureLog } from '../../application/ports/account-erasure-log.port.js';

const LINE = /^(\S+)\t([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

interface Entry {
  at: Date;
  id: string;
  line: string;
}

const parse = (text: string): Entry[] =>
  text.split('\n').flatMap((line) => {
    const match = LINE.exec(line);
    const at = match ? new Date(match[1] as string) : null;
    return match && at && !Number.isNaN(at.getTime()) ? [{ at, id: match[2] as string, line }] : [];
  });

const isMissing = (error: unknown): boolean => (error as { code?: string }).code === 'ENOENT';

// Archivo de texto, una línea `<fecha ISO>\t<uuid>` por cuenta borrada. Las operaciones de una misma
// instancia van en fila, para que podar no pise una línea que se está agregando.
export class FileAccountErasureLog implements AccountErasureLog {
  private tail: Promise<unknown> = Promise.resolve();

  constructor(private readonly path: string) {}

  record(accountId: string, at: Date): Promise<void> {
    return this.inLine(async () => {
      await mkdir(dirname(this.path), { recursive: true });
      await appendFile(this.path, `${at.toISOString()}\t${accountId}\n`);
    });
  }

  since(date: Date): Promise<string[]> {
    return this.inLine(async () => {
      const ids = (await this.read()).filter((entry) => entry.at >= date).map((entry) => entry.id);
      return [...new Set(ids)];
    });
  }

  prune(before: Date): Promise<void> {
    return this.inLine(async () => {
      const kept = (await this.read()).filter((entry) => entry.at >= before);
      const text = kept.map((entry) => `${entry.line}\n`).join('');
      await mkdir(dirname(this.path), { recursive: true });
      await writeFile(`${this.path}.tmp`, text);
      await rename(`${this.path}.tmp`, this.path);
    });
  }

  // Un archivo que todavía no existe es un registro vacío.
  private async read(): Promise<Entry[]> {
    try {
      return parse(await readFile(this.path, 'utf8'));
    } catch (error) {
      if (isMissing(error)) return [];
      throw error;
    }
  }

  private inLine<T>(work: () => Promise<T>): Promise<T> {
    const run = this.tail.then(work, work);
    this.tail = run.catch(() => undefined);
    return run;
  }
}
