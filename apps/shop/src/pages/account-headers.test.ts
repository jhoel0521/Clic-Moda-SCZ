import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Las cabeceras puestas desde un layout pueden llegar tarde; cada página de cuenta las pone ella misma.
const ROOT = fileURLToPath(new URL('./cuenta', import.meta.url));

const pagesOf = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pagesOf(path);
    return entry.name.endsWith('.astro') ? [path] : [];
  });

const frontmatterOf = (path: string): string => {
  const source = readFileSync(path, 'utf8');
  return source.split('---')[1] ?? '';
};

describe('SAP Headers of an account page: cada página de cuenta se marca privada', () => {
  const pages = pagesOf(ROOT);

  it('hay páginas de cuenta que recorrer', () => {
    expect(pages.length).toBeGreaterThanOrEqual(8);
  });

  it.each(pages.map((path) => [path.slice(ROOT.length + 1), path]))(
    '%s llama a markPrivate(Astro.response) en su frontmatter',
    (_name, path) => {
      expect(frontmatterOf(path as string)).toContain('markPrivate(Astro.response)');
    }
  );

  it('el layout de cuenta no las pone', () => {
    const layout = readFileSync(join(ROOT, '..', '..', 'layouts', 'AccountLayout.astro'), 'utf8');
    expect(layout).not.toMatch(/markPrivate\(/);
  });
});
