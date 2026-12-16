import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// El contenedor de pruebas no corre `security.checkOrigin` (la comprobación de Astro es interna), así que
// aquí se prueba lo que la hace valer en cada `POST` de cuenta; el 403 real lo comprueba `check:proxy`.
const SRC = fileURLToPath(new URL('..', import.meta.url));
const ROUTES = [
  'entrar',
  'crear',
  'perfil',
  'google',
  'datos',
  'deseos',
  'nueva-clave',
  'salir',
] as const;

const read = (path: string): string => readFileSync(join(SRC, path), 'utf8');
const sourcesIn = (dir: string): string[] =>
  readdirSync(join(SRC, dir)).map((name) => join(dir, name));

function postActions(source: string): string[] {
  const forms = source.match(/<form\b[^>]*>/g) ?? [];
  return forms
    .filter((form) => /method="post"/i.test(form))
    .map((form) => /action="([^"]+)"/.exec(form)?.[1] ?? '');
}

function protectionCases(): void {
  it('SAP Cross-site sign-out: checkOrigin está activo en la configuración de Astro', () => {
    const config = readFileSync(join(SRC, '..', 'astro.config.mjs'), 'utf8');
    expect(config).toMatch(/checkOrigin:\s*true/);
  });

  it.each(ROUTES)('/cuenta/%s es una página bajo demanda dentro del enrutador', (route) => {
    const file = `pages/cuenta/${route}.astro`;
    expect(existsSync(join(SRC, file))).toBe(true);
    expect(read(file)).not.toMatch(/prerender\s*=\s*true/);
  });
}

function formCases(): void {
  it('todo formulario POST de cuenta, de la lista y de cerrar sesión apunta a una de esas rutas', () => {
    const files = [...sourcesIn('pages/cuenta'), ...sourcesIn('components')].filter((file) =>
      file.endsWith('.astro')
    );
    const allowed = new Set([...ROUTES.map((route) => `/cuenta/${route}`), '/carrito']);
    const actions = files.flatMap((file) => postActions(read(file)));
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) expect(allowed.has(action)).toBe(true);
  });

  it('el detalle manda «Guardar en mi lista» a /cuenta/deseos', () => {
    expect(postActions(read('components/SaveToListForm.astro'))).toEqual(['/cuenta/deseos']);
  });
}

describe('protección de origen de los formularios de cuenta', protectionCases);
describe('formularios de cuenta', formCases);
