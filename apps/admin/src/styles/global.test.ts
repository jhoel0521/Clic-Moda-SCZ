import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// `pnpm --dir apps/admin test` corre desde `apps/admin`. Las reglas de la barra y del mensaje solo se ven en un
// teléfono; aquí se comprueba que siguen escritas como las pide D11.
const css = readFileSync('src/styles/global.css', 'utf8').replace(/\r\n/g, '\n');

describe('barra de la acción y mensaje breve', () => {
  it('AO The page keeps one main action within reach — la barra oculta el menú y da su sitio a `main`', () => {
    expect(css).toContain('body:has([data-action-bar]) [data-bottom-nav]');
    expect(css).toMatch(/body:has\(\[data-action-bar\]\) main \{\s+padding-bottom:/);
  });

  it('AO Keyboard open — con el foco en un campo de texto no se pinta la barra ni el menú', () => {
    const rule =
      /body:has\(main :is\(textarea, input:not\(([^)]*)\)\):focus\)\s+:is\(\[data-action-bar\], \[data-bottom-nav\]\)/;
    const kinds = rule.exec(css)?.[1] ?? '';

    expect(kinds).toContain("[type='checkbox']");
    expect(kinds).toContain("[type='radio']");
    expect(kinds).toContain("[type='button']");
    expect(kinds).toContain("[type='submit']");
  });

  it('AO Message over the bar — el mensaje sube encima de la barra con `--toast-bottom`', () => {
    expect(css).toMatch(/:root \{[^}]*--toast-bottom: 5rem;/);
    expect(css).toMatch(/body:has\(\[data-action-bar\]\) \{\s+--toast-bottom: calc\(var\(--action-bar-h\)/);
  });

  it('todo lo del teléfono queda por debajo de 768 px', () => {
    const phone = css.slice(css.indexOf('@media (max-width: 767.98px)'));

    expect(phone.indexOf('[data-action-bar]')).toBeGreaterThan(-1);
    expect(css.slice(0, css.indexOf('@media (max-width: 767.98px)'))).not.toContain('data-action-bar');
  });
});

describe('barra y menú con el teclado abierto', () => {
  it('AO Keyboard open — se esconden al instante y vuelven 0,3 s después, sin quedarse con el toque que saca el foco', () => {
    expect(css).toMatch(/:is\(\[data-action-bar\], \[data-bottom-nav\]\) \{\s+transition: visibility 0s linear 0\.3s;/);
    expect(css).toMatch(/\[data-bottom-nav\]\) \{\s+visibility: hidden;\s+transition-delay: 0s;/);
  });
});

describe('tablero en el teléfono', () => {
  it('DB iPhone edges — tirar hacia abajo no recarga la página, solo por debajo de 1024 px', () => {
    expect(css).toMatch(
      /@media \(max-width: 1023\.98px\) \{\s+html:has\(body\[data-layout='board'\]\),\s+body\[data-layout='board'\] \{\s+overscroll-behavior-y: none;/
    );
  });

  it('el final de cada columna deja sitio al mensaje y, en el teléfono, al menú', () => {
    expect(css).toContain('padding-bottom: calc(4.5rem + env(safe-area-inset-bottom))');
    expect(css).toContain('padding-bottom: calc(8.5rem + env(safe-area-inset-bottom))');
  });
});
