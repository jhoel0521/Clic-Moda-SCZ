import { expect, type Browser, type Locator, type Page } from '@playwright/test';
import type { DispatchBoard, DispatchItem } from '../../src/lib/dispatch';
import type { Placed } from './dispatch';
import { AUTH, type Role } from './session';

// Ayudas para mirar el tablero «Despacho». Nombres accesibles y textos tal como los pinta el código.

export type Column = 'preparar' | 'listos' | 'camino';

const TITLE: Record<Column, string> = { preparar: 'Por preparar', listos: 'Listos', camino: 'En camino' };
const TAB: Record<Column, string> = { preparar: 'Preparar', listos: 'Listos', camino: 'En camino' };

// Por debajo de 1024 px el tablero muestra una columna a la vez.
export const isPhone = (page: Page): boolean => (page.viewportSize()?.width ?? 1280) < 1024;

export async function boxOf(locator: Locator) {
  const found = await locator.boundingBox();
  expect(found).not.toBeNull();
  return found!;
}

export const overflowOf = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

// ---------------------------------------------------------------------------------------------------------
// Abrir

// Sin `viewport` explícito se conserva el del proyecto (un `viewport: undefined` lo borraría).
export async function newPage(browser: Browser, role: Role, viewport?: { width: number; height: number }) {
  const context = await browser.newContext({ storageState: AUTH[role], ...(viewport ? { viewport } : {}) });
  return context.newPage();
}

interface OpenOptions {
  role?: Role;
  search?: string;
  // Se corre antes de ir a la pantalla: para interceptar la lectura del tablero.
  prepare?: (page: Page) => Promise<void>;
}

// Abre `/despacho` y espera a que las tres columnas estén listas. En el teléfono, las que no se ven llevan `inert`:
// que haya una sola sin él confirma que ya pasó a una columna a la vez.
export async function openBoard(browser: Browser, options: OpenOptions = {}): Promise<Page> {
  const page = await newPage(browser, options.role ?? 'despacho');
  await options.prepare?.(page);
  await page.goto(`/despacho${options.search ?? ''}`);
  await page.waitForLoadState('networkidle'); // la isla de React ya está activa
  await expect(page.locator('[data-column]')).toHaveCount(3);
  await expect(page.locator('[data-column]:not([inert])')).toHaveCount(isPhone(page) ? 1 : 3);
  return page;
}

// Un tablero sin pedidos abiertos: no hay columnas, solo el texto.
export async function openEmptyBoard(browser: Browser): Promise<Page> {
  const page = await newPage(browser, 'despacho');
  await page.goto('/despacho');
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('No hay pedidos por entregar')).toBeVisible();
  return page;
}

// ---------------------------------------------------------------------------------------------------------
// Columnas, pestañas y tarjetas

export const column = (page: Page, key: Column): Locator => page.locator(`[data-column="${key}"]`);
export const columnTitle = (page: Page, key: Column): Locator => page.locator(`#column-title-${key}`);
export const card = (page: Page, order: Placed): Locator => page.locator(`[id="card-${order.id}"]`);
export const cardLink = (page: Page, order: Placed): Locator => page.locator(`[id="card-link-${order.id}"]`);

export const tab = (page: Page, key: Column): Locator =>
  page
    .getByRole('navigation', { name: 'Columnas del tablero' })
    .getByRole('button', { name: new RegExp(`^${TAB[key]} \\d+$`) });

// Lo que dice cada columna: «Por preparar 5». Cuenta lo que se ve, con o sin filtro.
export async function expectCounts(page: Page, counts: Partial<Record<Column, number>>): Promise<void> {
  for (const [key, count] of Object.entries(counts) as [Column, number][]) {
    await expect(columnTitle(page, key)).toHaveText(`${TITLE[key]} ${count}`);
  }
}

// En el teléfono, la pestaña marcada es la columna que se ve; en la computadora no hay pestañas.
export async function expectActive(page: Page, key: Column): Promise<void> {
  if (isPhone(page)) await expect(tab(page, key)).toHaveAttribute('aria-current', 'true');
}

export async function showColumn(page: Page, key: Column): Promise<void> {
  if (!isPhone(page)) return;
  await tab(page, key).click();
  await expectActive(page, key);
  await expect(column(page, key)).not.toHaveAttribute('inert');
}

// El botón de la tarjeta («Listo», «Salió», «Entregado», «Ver»): `aria-disabled` hace que Playwright espere a que
// la columna acepte toques de nuevo.
export const stepButton = (page: Page, order: Placed, label: string): Locator =>
  card(page, order).getByRole('button', { name: label, exact: true });

export async function step(page: Page, order: Placed, label: string): Promise<void> {
  await stepButton(page, order, label).click();
}

// ---------------------------------------------------------------------------------------------------------
// Mensaje breve y peticiones

export const toast = (page: Page, text: string): Locator => page.getByText(text, { exact: true });
export const undoButton = (page: Page): Locator => page.getByRole('button', { name: 'Deshacer' });

// Las peticiones `POST …/<ruta>` que salen de la pantalla (una por toque).
export function trackPosts(page: Page, route: string): string[] {
  const seen: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith(`/${route}`)) seen.push(request.url());
  });
  return seen;
}

// ---------------------------------------------------------------------------------------------------------
// Filtros y «Entregados hoy»: en el teléfono viven en una hoja que abre «Filtro»

const closeFilterSheet = (page: Page): Promise<void> =>
  page.getByRole('dialog', { name: 'Filtrar pedidos' }).getByRole('button', { name: 'Listo' }).click();

export async function deliveredToday(page: Page): Promise<number> {
  const phone = isPhone(page);
  if (phone) await page.getByRole('button', { name: /^Filtro/ }).click();
  const text = await page.getByRole('link', { name: /^Entregados hoy \d+$/ }).textContent();
  if (phone) await closeFilterSheet(page);
  return Number(/\d+$/.exec(text ?? '')?.[0]);
}

export async function checkFilter(page: Page, name: 'Recojo' | 'Yango' | 'Terminal'): Promise<void> {
  const phone = isPhone(page);
  if (phone) await page.getByRole('button', { name: /^Filtro/ }).click();
  const group = page.getByRole('group', { name: 'Filtrar por entrega' });
  await group.getByRole('checkbox', { name: new RegExp(`^${name} \\d+$`) }).check();
  if (phone) await closeFilterSheet(page);
}

// ---------------------------------------------------------------------------------------------------------
// Deslizar

// Un desplazamiento real del contenedor con ajuste (`scroll-snap`): se lleva `scrollLeft` a poco antes de la columna
// y el navegador la ajusta. No es un gesto táctil: en WebKit y en Chromium emulados un gesto no siempre desplaza.
function scrollNear(pager: HTMLElement, key: string): void {
  const target = pager.querySelector<HTMLElement>(`[data-column="${key}"]`);
  pager.scrollTo({ left: (target?.offsetLeft ?? 0) - 60, behavior: 'smooth' });
}

const gapToColumn = (page: Page, key: Column): Promise<number> =>
  column(page, key).evaluate((el: HTMLElement) => Math.abs((el.parentElement?.scrollLeft ?? 0) - el.offsetLeft));

// Desliza hasta la columna y espera al estado (sin depender de `scrollend`): la pestaña marcada y el ajuste exacto.
export async function swipeTo(page: Page, key: Column): Promise<void> {
  await column(page, 'preparar').locator('xpath=..').evaluate(scrollNear, key);
  await expect(tab(page, key)).toHaveAttribute('aria-current', 'true');
  await expect.poll(() => gapToColumn(page, key)).toBeLessThanOrEqual(1);
}

// Cuánto se bajó: la columna en el teléfono y la página en la computadora.
export function scrollOf(page: Page, key: Column): Promise<number> {
  if (!isPhone(page)) return page.evaluate(() => window.scrollY);
  return column(page, key).evaluate((el) => el.scrollTop);
}

// ---------------------------------------------------------------------------------------------------------
// Medidas

// ¿El punto a 3 px por encima o por debajo del borde del botón cae en el botón? (la zona de toque llega a 44 px)
export async function hitsButton(button: Locator, side: 'above' | 'below'): Promise<boolean> {
  await button.scrollIntoViewIfNeeded();
  const box = await boxOf(button);
  const point = { x: box.x + box.width / 2, y: side === 'above' ? box.y - 3 : box.y + box.height + 3 };
  return button.evaluate((el, at) => el.contains(document.elementFromPoint(at.x, at.y)), point);
}

// Cuántas líneas ocupa el texto de un elemento (sin contar el de su caja): sus nodos de texto agrupados por altura.
export function linesOf(locator: Locator): Promise<number> {
  return locator.evaluate((root) => {
    const tops: number[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of Array.from(range.getClientRects())) tops.push(rect.top);
    }
    const sorted = tops.sort((a, b) => a - b);
    return sorted.filter((top, index) => index === 0 || top - (sorted[index - 1] ?? 0) > 6).length;
  });
}

// El borde de enfoque de un elemento (o de su `::after`): «solid 3px».
export function ringOf(locator: Locator, pseudo: string | null = null): Promise<string> {
  return locator.evaluate((el, which) => {
    const style = getComputedStyle(el, which);
    return `${style.outlineStyle} ${style.outlineWidth}`;
  }, pseudo);
}

// El texto de cada regla de la hoja de estilos cuyo selector lleva `needle`. Sirve para lo que el emulador no mide:
// `env(safe-area-inset-bottom)` se calcula a 0 px sin la barra del iPhone, así que se lee la regla escrita.
function collectRules(needle: string): string[] {
  const found: string[] = [];
  const visit = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if ('selectorText' in rule && String(rule.selectorText).includes(needle)) found.push(rule.cssText);
      if ('cssRules' in rule) visit(rule.cssRules as CSSRuleList);
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      visit(sheet.cssRules);
    } catch {
      // una hoja de otro origen no se puede leer
    }
  }
  return found;
}

export const rulesWith = (page: Page, needle: string): Promise<string[]> => page.evaluate(collectRules, needle);

// ---------------------------------------------------------------------------------------------------------
// Datos de más: la lectura del tablero se agranda en el navegador (no toca la base)

const fakeId = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// Una copia de un pedido con otro id y otro código: las cantidades de 3 cifras y las listas largas se piden así.
export function cloneItem(template: DispatchItem, n: number, patch: Partial<DispatchItem> = {}): DispatchItem {
  return { ...template, id: fakeId(n), code: `A-${9000 + n}`, ...patch };
}

export async function reshapeBoard(page: Page, shape: (board: DispatchBoard) => DispatchBoard): Promise<void> {
  await page.route('**/api/orders/dispatch', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: shape((await response.json()) as DispatchBoard) });
  });
}

// Una zona de toque de 44 px: o el elemento mide 44 px, o mide menos y su `::after` la completa hasta 3 px más allá.
export async function hasTouchZone(target: Locator): Promise<boolean> {
  if ((await boxOf(target)).height >= 43.5) return true;
  return (await hitsButton(target, 'above')) && (await hitsButton(target, 'below'));
}
