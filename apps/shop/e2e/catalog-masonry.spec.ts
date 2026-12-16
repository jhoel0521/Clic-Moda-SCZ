import { expect, test, type Page } from '@playwright/test';
import { seedCatalog, type SeededCatalog } from './support/catalog';
import { blockBoxes, cardBoxes, horizontalOverflow, overlaps, type Box } from './support/layout';

let seeded: SeededCatalog;
let path = '';

test.beforeAll(async () => {
  seeded = await seedCatalog({ count: 8 });
  path = `/catalogo?categoria=${seeded.categories[0]?.slug ?? ''}`;
});

test.afterAll(async () => {
  await seeded.cleanup();
});

const open = async (page: Page, width: number, query = ''): Promise<void> => {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(`${path}${query}`);
  await expect(page.locator('.masonry-block')).toHaveCount(2);
};

// Las dos columnas de un bloque completo terminan a la misma altura: C (abajo a la izquierda) y D (abajo a la derecha).
const bottomsDiffer = ([, , c, d]: Box[]): number => Math.abs((c?.bottom ?? 0) - (d?.bottom ?? 0));

test('SF Block of four a 360 px: las dos columnas de cada bloque terminan a 2 px o menos', async ({
  page,
}) => {
  await open(page, 360);

  for (const block of await blockBoxes(page)) {
    expect(block).toHaveLength(4);
    expect(bottomsDiffer(block)).toBeLessThanOrEqual(2);
  }
});

test('SF Block of four: A y D son altas, B y C bajas, en sus posiciones', async ({ page }) => {
  await open(page, 360);

  const [a, b, c, d] = (await blockBoxes(page))[0] ?? [];
  expect(a && b && c && d).toBeTruthy();
  expect(a!.height).toBeGreaterThan(b!.height);
  expect(d!.height).toBeGreaterThan(c!.height);
  expect(a!.x).toBeLessThan(b!.x);
  expect(a!.x).toBeCloseTo(c!.x, 0);
  expect(b!.x).toBeCloseTo(d!.x, 0);
  expect(c!.y).toBeGreaterThan(a!.y);
  expect(d!.y).toBeGreaterThan(b!.y);
});

test('SF Wide screen a 768 px: un bloque por fila, con dos columnas de tarjetas', async ({
  page,
}) => {
  await open(page, 768);

  const [first, second] = await blockBoxes(page);
  expect(second![0]!.y).toBeGreaterThan(first![3]!.bottom - 1);
  expect(new Set(first!.map((box) => Math.round(box.x))).size).toBe(2);
});

test('SF Wide screen a 1280 px: dos bloques por fila, con cuatro columnas de tarjetas', async ({
  page,
}) => {
  await open(page, 1280);

  const [first, second] = await blockBoxes(page);
  expect(Math.abs(second![0]!.y - first![0]!.y)).toBeLessThanOrEqual(1);
  const lefts = [...first!, ...second!].map((box) => Math.round(box.x));
  expect(new Set(lefts).size).toBe(4);
  for (const block of [first!, second!]) expect(bottomsDiffer(block)).toBeLessThanOrEqual(2);
});

test('a 360 px no hay desplazamiento horizontal', async ({ page }) => {
  await open(page, 360);

  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

test('con el texto del navegador al 200 % ninguna tarjeta se superpone a otra', async ({
  page,
}) => {
  await open(page, 360);
  await page.addStyleTag({ content: 'html { font-size: 200% }' });

  const boxes = await cardBoxes(page);
  for (const [i, box] of boxes.entries()) {
    for (const other of boxes.slice(i + 1)) expect(overlaps(box, other)).toBe(false);
  }
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

// Los nombres de las tarjetas, en el orden en que el tabulador les da el foco.
async function tabOrder(page: Page, wanted: number): Promise<string[]> {
  const names: string[] = [];
  for (let press = 0; press < 300 && names.length < wanted; press++) {
    await page.keyboard.press('Tab');
    const name = await page.evaluate(
      () => document.activeElement?.closest('.masonry-grid h3')?.textContent?.trim() ?? null
    );
    if (name && names.at(-1) !== name) names.push(name);
  }
  return names;
}

test('SF Price order: con el tabulador las tarjetas reciben el foco de menor a mayor precio', async ({
  page,
}) => {
  await open(page, 360, '&orden=precio-asc');

  const names = await tabOrder(page, 8);

  expect(names).toEqual([...seeded.names].sort());
});

test('el CLS al cargar /catalogo es 0,1 o menos', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as {
        value: number;
        hadRecentInput: boolean;
      }[])
        if (!entry.hadRecentInput) w.__cls += entry.value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
  await open(page, 360);
  await page.waitForLoadState('networkidle');

  const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
  expect(cls).toBeLessThanOrEqual(0.1);
});
