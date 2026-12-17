import { expect, test, type Page } from '@playwright/test';
import { seedTwoColorProduct, type SeededTwoColorProduct } from './support/catalog';

// La foto de cada color en el teléfono (360 px), con un modelo «Negro» y «Beige» y una foto de cada uno. Corre solo
// en el proyecto móvil y no hace pedidos: el carrito emite un código de carrito por navegador.
let seeded: SeededTwoColorProduct;
let slug = '';

test.beforeAll(async () => {
  seeded = await seedTwoColorProduct();
});

test.afterAll(async () => {
  await seeded.cleanup();
});

const photoSrc = (id: string) => new RegExp(`/m/${id}/`);
const status = (page: Page) => page.locator('[data-gallery] [data-status]');
const option = (page: Page, color: string) =>
  page.locator('label', { has: page.locator(`input[name="color"][value="${color}"]`) });

// El detalle del modelo sin color elegido: el enlace sale del catálogo, filtrado por su nombre.
async function productPath(page: Page): Promise<string> {
  if (!slug) {
    await page.goto(`/catalogo?q=${encodeURIComponent(seeded.name)}`);
    const href = (await page.locator('.masonry-grid h3 a').first().getAttribute('href')) ?? '';
    slug = href.split('?')[0] ?? '';
  }
  return slug;
}

test('SCP Photo of the filtered color: la tarjeta muestra la foto «Beige», no la principal', async ({
  page,
}) => {
  await page.goto(`/catalogo?q=${encodeURIComponent(seeded.name)}&color=beige`);
  const image = page.locator('.masonry-grid img').first();
  await expect(image).toHaveAttribute('src', photoSrc(seeded.photos.beige));

  await page.goto(`/catalogo?q=${encodeURIComponent(seeded.name)}`);
  await expect(page.locator('.masonry-grid img').first()).toHaveAttribute(
    'src',
    photoSrc(seeded.photos.black)
  );
});

test('SCP Choose another color: la galería va a la foto «Beige» sin mover la página', async ({
  page,
}) => {
  await page.goto(await productPath(page));
  await expect(status(page)).toHaveText('Foto 1 de 2, negro');
  // `click()` de Playwright desplaza la página hasta la opción antes de tocarla. Si se mide `scrollY` antes,
  // ese desplazamiento sale como si lo hubiera hecho la galería. Por eso la opción se lleva a la vista primero:
  // así la medida es la posición real antes del clic, y cualquier cambio después sería culpa de la galería.
  await option(page, 'Beige').scrollIntoViewIfNeeded();
  const scrollY = await page.evaluate(() => window.scrollY);
  await option(page, 'Beige').click();
  await expect(status(page)).toHaveText('Foto 2 de 2, beige');
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
});

test('SCP Browsing photos keeps the choice: pasar a la foto «Negro» no cambia el color', async ({
  page,
}) => {
  await page.goto(await productPath(page));
  await option(page, 'Beige').click();
  await expect(status(page)).toHaveText('Foto 2 de 2, beige');
  await page.getByRole('button', { name: 'Ver foto 1 de 2' }).click();
  await expect(status(page)).toHaveText('Foto 1 de 2, negro');
  await expect(page.locator('input[name="color"][value="Beige"]')).toBeChecked();
  expect(page.url()).toContain('color=Beige');
});

test('SC Two colors of the same model: cada línea del carrito muestra la foto de su color', async ({
  page,
}) => {
  for (const color of ['Negro', 'Beige']) {
    await page.goto(`${await productPath(page)}?talla=38&color=${color}`);
    await page.getByRole('button', { name: 'Agregar al carrito' }).first().click();
    await expect(page).toHaveURL(/\/carrito/);
  }
  const line = (color: string) => page.locator('li', { hasText: `, ${color}` }).first();
  await expect(line('Negro').locator('img')).toHaveAttribute('src', photoSrc(seeded.photos.black));
  await expect(line('Beige').locator('img')).toHaveAttribute('src', photoSrc(seeded.photos.beige));
});
