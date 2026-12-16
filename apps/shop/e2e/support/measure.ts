/* eslint-disable max-lines-per-function -- la función que corre en la página no puede usar nada de fuera */
import type { Page } from '@playwright/test';

export interface ControlReport {
  /** Cuánto se sale el contenido por la derecha de la ventana (0 o menos = nada). */
  overflow: number;
  /** Controles visibles de menos de 44 × 44 px. */
  small: string[];
  /** Pares de controles a menos de 8 px uno del otro (sin contar los que se contienen). */
  tight: string[];
}

// Mide una página ya cargada: desborde horizontal, controles chicos y controles pegados. Los enlaces superpuestos de
// las tarjetas (aria-hidden) y el salto al contenido no cuentan; los radios y casillas cuentan por su rótulo.
export function measureControls(page: Page): Promise<ControlReport> {
  return page.evaluate((width) => {
    const SELECTOR = 'a[href], button, select, textarea, input:not([type="hidden"]), summary';
    const name = (el: Element): string =>
      `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 28)}"`;
    const boxOf = (el: Element): DOMRect => {
      const own = el as HTMLInputElement;
      const label = own.type === 'radio' || own.type === 'checkbox' ? own.labels?.[0] : null;
      return (label ?? el).getBoundingClientRect();
    };
    const controls = [...document.querySelectorAll<HTMLElement>(SELECTOR)].filter(
      (el) =>
        el.checkVisibility() &&
        !el.closest('[aria-hidden="true"]') &&
        !el.matches('[href="#contenido"]') &&
        boxOf(el).width > 1
    );
    const small = controls
      .filter((el) => boxOf(el).width < 43.5 || boxOf(el).height < 43.5)
      .map((el) => `${name(el)} ${Math.round(boxOf(el).width)}×${Math.round(boxOf(el).height)}`);
    const gap = (a: DOMRect, b: DOMRect): number =>
      Math.hypot(
        Math.max(0, a.left - b.right, b.left - a.right),
        Math.max(0, a.top - b.bottom, b.top - a.bottom)
      );
    const region = (el: Element): Element | null =>
      el.closest('header, nav[aria-label="Navegación inferior"], [class*="fixed"]');
    const tight: string[] = [];
    controls.forEach((a, i) => {
      for (const b of controls.slice(i + 1)) {
        const [ra, rb] = [boxOf(a), boxOf(b)];
        const nested = a.contains(b) || b.contains(a);
        const sameLabel =
          (a as HTMLInputElement).labels?.[0] === (b as HTMLInputElement).labels?.[0] &&
          !!(a as HTMLInputElement).labels?.[0];
        const overlap =
          gap(ra, rb) === 0 &&
          Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left) > 1 &&
          Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top) > 1;
        if (region(a) === region(b) && !nested && !sameLabel && !overlap && gap(ra, rb) < 7.5)
          tight.push(`${name(a)} ↔ ${name(b)} ${Math.round(gap(ra, rb))}px`);
      }
    });
    return { overflow: document.documentElement.scrollWidth - width, small, tight };
  }, page.viewportSize()?.width ?? 0);
}
