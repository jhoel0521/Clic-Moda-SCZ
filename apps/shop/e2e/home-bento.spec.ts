import { expect, test, type Page } from '@playwright/test';
import { seedCatalog, type SeededCatalog } from './support/catalog';
import { colorsOver, contrastRatio } from './support/contrast';
import { horizontalOverflow, inReadingOrder, type Box } from './support/layout';

let seeded: SeededCatalog;

test.beforeAll(async () => {
  seeded = await seedCatalog({ count: 9, categories: 5 });
});

test.afterAll(async () => {
  await seeded.cleanup();
});

const TILES = '.bento > a, .bento li';

// La tienda guarda el catálogo 15 s: se recarga hasta ver el modelo más nuevo y las 4 categorías de la semilla.
async function openHome(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 740 });
  await expect(async () => {
    await page.goto('/');
    await expect(page.locator('main').getByText(seeded.names[0] ?? '')).toBeVisible({
      timeout: 1000,
    });
    await expect(page.locator('.bento a[href*="categoria="]')).toHaveCount(4, { timeout: 1000 });
  }).toPass({ timeout: 60_000, intervals: [2000] });
}

const boxOf = (page: Page, selector: string): Promise<Box> =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return {
        x: r.left,
        y: r.top,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      };
    });

test('SF Home on a phone: la marca ocupa la primera fila, sin desplazamiento y con enlaces de 48 px o más', async ({
  page,
}) => {
  await openHome(page, 360);

  const brand = await boxOf(page, '.bento > a:first-child');
  expect(brand.width).toBeGreaterThanOrEqual(327);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  const heights = await page
    .locator(TILES)
    .evaluateAll((tiles) => tiles.map((tile) => tile.getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThanOrEqual(9);
  for (const height of heights) expect(height).toBeGreaterThanOrEqual(48);
});

test('SF One primary action: «Ver el catálogo» se ve sin desplazar, mide 48 px o más y es el único con el color de acción', async ({
  page,
}) => {
  await openHome(page, 360);

  const action = await boxOf(page, 'main span:text("Ver el catálogo")');
  expect(action.height).toBeGreaterThanOrEqual(48);
  expect(action.bottom).toBeLessThanOrEqual(740);
  const painted = await page.evaluate(() => {
    const brand = getComputedStyle(document.documentElement).getPropertyValue('--brand').trim();
    const probe = Object.assign(document.createElement('i'), { style: `color:${brand}` });
    document.body.append(probe);
    const rgb = getComputedStyle(probe).color;
    probe.remove();
    return [...document.querySelectorAll('main *')].filter(
      (el) => getComputedStyle(el).backgroundColor === rgb
    ).length;
  });
  expect(painted).toBe(1);
});

test('entre recuadros hay 12 px, a 360 px y a 1280 px', async ({ page }) => {
  await openHome(page, 360);
  const [brand, how] = await Promise.all([
    boxOf(page, '.bento > :nth-child(1)'),
    boxOf(page, '.bento > :nth-child(2)'),
  ]);
  expect(how.y - brand.bottom).toBeCloseTo(12, 0);

  await openHome(page, 1280);
  const [wideBrand, wideHow] = await Promise.all([
    boxOf(page, '.bento > :nth-child(1)'),
    boxOf(page, '.bento > :nth-child(2)'),
  ]);
  expect(wideHow.x - wideBrand.right).toBeCloseTo(12, 0);
  expect(Math.abs(wideHow.y - wideBrand.y)).toBeLessThanOrEqual(1);
});

// Los recuadros en el orden en que el tabulador les da el foco, con su posición y su texto.
async function tabbedTiles(page: Page): Promise<{ index: number; text: string; box: Box }[]> {
  const seen: { index: number; text: string; box: Box }[] = [];
  for (let press = 0; press < 120; press++) {
    await page.keyboard.press('Tab');
    const tile = await page.evaluate((selector) => {
      const current = document.activeElement?.closest(selector);
      if (!current) return null;
      const r = current.getBoundingClientRect();
      const index = [...document.querySelectorAll(selector)].indexOf(current);
      const box = {
        x: r.left,
        y: r.top + scrollY,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      };
      return { index, text: current.textContent ?? '', box };
    }, TILES);
    if (tile && tile.index !== seen.at(-1)?.index) seen.push(tile);
    if (!tile && seen.length > 0) break;
  }
  return seen;
}

for (const width of [360, 1280]) {
  test(`SF Reading order a ${width} px: marca, novedades, categorías y recojo (sin «Cómo comprar»), en el orden en que se ven`, async ({
    page,
  }) => {
    await openHome(page, width);

    const tiles = await tabbedTiles(page);

    expect(tiles.length).toBeGreaterThanOrEqual(10);
    expect(tiles[0]?.text).toContain('Ver el catálogo');
    // «Cómo comprar» es informativo: el foco no se detiene en él.
    for (const tile of tiles) expect(tile.text).not.toContain('Cómo comprar');
    expect(tiles.at(-1)?.text).toMatch(/Recojo|WhatsApp/);
    expect(tiles.map((tile) => tile.index)).toEqual(
      [...tiles.map((tile) => tile.index)].sort((a, b) => a - b)
    );
    expect(inReadingOrder(tiles.map((tile) => tile.box))).toBe(true);
  });
}

test('el texto del recuadro de marca contrasta 4,5:1 o más con el velo, aun sobre una foto blanca', async ({
  page,
}) => {
  await openHome(page, 360);

  const { back, text } = await colorsOver(page, '[data-brand-band]');

  expect(contrastRatio(back, text)).toBeGreaterThanOrEqual(4.5);
});
