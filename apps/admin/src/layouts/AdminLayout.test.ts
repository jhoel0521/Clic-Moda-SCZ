import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Astro no se renderiza en estas pruebas: se lee el archivo para comprobar lo que no debe cambiar.
const layout = readFileSync('src/layouts/AdminLayout.astro', 'utf8').replace(/\r\n/g, '\n');

describe('AdminLayout', () => {
  it('`mode` es `page` por defecto y `board` solo cambia el contenido', () => {
    expect(layout).toContain("mode = 'page'");
    expect(layout).toContain("mode?: 'page' | 'board';");
    expect(layout).toContain('data-layout={mode}');
  });

  it('DB iPhone edges — `board` mide el alto de la pantalla en dvh, solo por debajo de 1024 px', () => {
    expect(layout).toContain("'flex h-dvh flex-col overflow-hidden lg:block lg:h-auto lg:overflow-visible'");
    expect(layout).toContain('min-h-0 flex-1 flex-col px-0 pt-0 pb-0 lg:px-8 lg:pt-8 lg:pb-10');
  });

  it('DB Two whole cards — en el tablero del teléfono el título solo lo leen los lectores de pantalla', () => {
    expect(layout).toContain("board && 'sr-only lg:not-sr-only lg:mb-5'");
  });

  it('`page` conserva los rellenos de siempre', () => {
    expect(layout).toContain('px-4 pt-5 pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:px-8 md:pt-8 md:pb-10');
    expect(layout).toContain("wide ? 'max-w-7xl' : 'max-w-3xl'");
  });

  it('el menú inferior se puede nombrar desde la hoja de estilos y el teclado cerrado con «atrás» se vigila', () => {
    expect(layout).toContain('data-bottom-nav');
    expect(layout).toContain("import { startKeyboardBack } from '../lib/keyboard-back';");
  });
});
