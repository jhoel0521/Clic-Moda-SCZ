import type { Page } from '@playwright/test';

export interface Box {
  x: number;
  y: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

// Cada bloque del masonry con las cajas de sus tarjetas (en coordenadas del documento).
export async function blockBoxes(page: Page): Promise<Box[][]> {
  return page.evaluate(() => {
    const box = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      const [x, y] = [r.left + scrollX, r.top + scrollY];
      return { x, y, right: x + r.width, bottom: y + r.height, width: r.width, height: r.height };
    };
    return [...document.querySelectorAll('.masonry-grid')].map((grid) =>
      [...grid.children].map(box)
    );
  });
}

// Las cajas de todas las tarjetas, en el orden del documento.
export async function cardBoxes(page: Page): Promise<Box[]> {
  return (await blockBoxes(page)).flat();
}

// Cuánto se sale el contenido por la derecha del ancho de la ventana (0 o menos = nada). Se mide contra el ancho
// que se pidió a la ventana y no contra `innerWidth`: en el teléfono emulado el navegador lo ensancha si algo sobra.
export const horizontalOverflow = (page: Page): Promise<number> =>
  page.evaluate(
    (width) => document.documentElement.scrollWidth - width,
    page.viewportSize()?.width ?? 0
  );

// Los elementos (fuera de las barras fijas) cuyo borde derecho pasa del ancho de la ventana.
export const overflowingElements = (page: Page): Promise<string[]> =>
  page.evaluate((width) => {
    const out: string[] = [];
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('[class*="fixed"]') || el.closest('svg')) continue;
      const box = el.getBoundingClientRect();
      if (box.width > 0 && box.right > width + 1)
        out.push(
          `${el.tagName.toLowerCase()} ${String(el.className).slice(0, 50)} (${Math.round(box.right)})`
        );
    }
    return out.slice(0, 8);
  }, page.viewportSize()?.width ?? 0);

// Las pestañas de la barra inferior del teléfono que se salen de la ventana (la barra es fija y no cuenta en el
// desplazamiento, así que aquí se miden una a una).
export const clippedTabs = (page: Page): Promise<string[]> =>
  page.evaluate((width) => {
    const tabs = document.querySelectorAll<HTMLElement>('nav[aria-label="Navegación inferior"] a');
    return [...tabs]
      .filter((tab) => tab.checkVisibility())
      .filter((tab) => tab.getBoundingClientRect().right > width + 1)
      .map((tab) => (tab.textContent ?? '').trim());
  }, page.viewportSize()?.width ?? 0);

// Enlaces, botones y campos que, ya a la vista, quedan tapados por otra cosa en su punto central.
export const coveredControls = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    // Un campo oculto cuyo rótulo hace de control (opciones de talla y color) no cuenta como tapado.
    const labelsOf = (el: HTMLElement): HTMLLabelElement[] => [
      ...((el as HTMLInputElement).labels ?? []),
    ];
    const out: string[] = [];
    const selector = 'main a, main button, main input, main select, footer a';
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      if (!el.checkVisibility() || el.closest('[aria-hidden="true"]')) continue;
      el.scrollIntoView({ block: 'center', behavior: 'instant' }); // la página tiene scroll suave
      const box = el.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      if (
        hit &&
        hit !== el &&
        !el.contains(hit) &&
        !hit.contains(el) &&
        !labelsOf(el).some((label) => label.contains(hit))
      )
        out.push(
          `${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 30)}" tapado por ${hit.tagName.toLowerCase()} ${String(hit.className).slice(0, 40)}`
        );
    }
    return out.slice(0, 8);
  });

// Dos cajas se superponen si comparten más de 1 px de ancho y de alto.
export const overlaps = (a: Box, b: Box): boolean =>
  Math.min(a.right, b.right) - Math.max(a.x, b.x) > 1 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 1;

// Esquina superior izquierda: el orden de lectura es de arriba abajo y, en la misma fila (±2 px), de izquierda a derecha.
export function inReadingOrder(boxes: Pick<Box, 'x' | 'y'>[]): boolean {
  return boxes.every((box, i) => {
    const prev = boxes[i - 1];
    if (!prev) return true;
    return Math.abs(box.y - prev.y) <= 2 ? box.x > prev.x : box.y > prev.y;
  });
}

// Lleva la ventana al final de la página.
export const scrollToEnd = (page: Page): Promise<void> =>
  page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
