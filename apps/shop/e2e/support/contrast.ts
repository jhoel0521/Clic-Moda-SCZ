import type { Page } from '@playwright/test';

type Rgb = [number, number, number];

// Luminancia relativa de WCAG 2.2 (canales de 0 a 255).
export function luminance([r, g, b]: Rgb): number {
  const [lr, lg, lb] = [r, g, b].map((value) => {
    const s = value / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (lr ?? 0) + 0.7152 * (lg ?? 0) + 0.0722 * (lb ?? 0);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

// El color de fondo y el del texto de un elemento, ya mezclados SOBRE BLANCO (la peor foto posible debajo
// de un velo con opacidad). Usa un canvas para que lea cualquier formato de color del navegador.
export function colorsOver(page: Page, selector: string): Promise<{ back: Rgb; text: Rgb }> {
  return page.evaluate((target) => {
    const el = document.querySelector(target);
    if (!el) throw new Error(`No existe ${target}`);
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext(
      '2d'
    )!;
    const over = (css: string): Rgb => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 1, 1);
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b];
    };
    const style = getComputedStyle(el);
    return { back: over(style.backgroundColor), text: over(style.color) };
  }, selector);
}
