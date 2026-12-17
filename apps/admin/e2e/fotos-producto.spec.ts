import { expect, test, type Page } from '@playwright/test';
import { solidPng } from './support/png';
import { asRole, AUTH, createProduct, unique } from './support/session';

async function productId(name: string): Promise<string> {
  const api = await asRole('gerente');
  const res = await api.get(`/api/catalog/products?text=${encodeURIComponent(name)}`);
  return (await res.json()).items[0].id;
}

async function addPhoto(page: Page, alt: string, color: [number, number, number]) {
  // El <details> se abre una sola vez: un segundo clic lo cerraría.
  await page.locator('details').evaluate((el) => ((el as HTMLDetailsElement).open = true));
  await page.getByLabel('Foto', { exact: true }).setInputFiles({
    name: 'f.png',
    mimeType: 'image/png',
    buffer: solidPng(1400, 1000, color),
  });
  await page.getByLabel('Texto alternativo', { exact: true }).fill(alt);
  await page.getByRole('button', { name: 'Subir imagen' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: alt })).toBeVisible();
}

function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  page.on('pageerror', (error) => problems.push(error.message));
  return problems;
}

// El SKU se genera con las primeras letras del nombre: un
// prefijo aleatorio evita chocar con los SKU de otros nombres de la misma corrida.
const randomLetters = (): string =>
  Array.from({ length: 3 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');

// Un modelo con «Negro» (lo crea `createProduct`) y «Beige»: así el editor ofrece los dos colores.
async function openEdit(page: Page, suffix: string, withBeige = false) {
  const name = unique(`${randomLetters()} ${suffix}`);
  await createProduct(await asRole('gerente'), name);
  const id = await productId(name);
  if (withBeige) {
    const body = { size: '38', color: 'Beige', price: '250.00' };
    const res = await (await asRole('gerente')).post(`/api/catalog/products/${id}/variants`, { data: body });
    expect(res.ok()).toBe(true);
  }
  await page.goto(`/productos/${id}`);
  await page.waitForLoadState('networkidle');
}

test.describe('el Gerente: fotos del producto', () => {
  test.use({ storageState: AUTH.gerente });

  test('sube dos fotos, las reordena, guarda y el orden se conserva al recargar, con la consola limpia', async ({
    page,
  }) => {
    const problems = watchConsole(page);
    await openEdit(page, 'fotos');
    const [first, second] = [unique('Frente'), unique('Lado')];

    await addPhoto(page, first, [199, 48, 90]);
    await addPhoto(page, second, [48, 90, 199]);
    await page.getByRole('button', { name: `Subir la foto ${second}` }).click();
    await page.getByRole('button', { name: 'Guardar fotos' }).click();
    await expect(page.getByRole('main').getByRole('status')).toContainText('Fotos guardadas');

    await page.reload();
    await page.waitForLoadState('networkidle');
    const rows = page.getByRole('list', { name: 'Fotos del producto' }).getByRole('listitem');
    await expect(rows.first()).toContainText(second);
    await expect(rows.first()).toContainText('Principal');
    expect(problems).toEqual([]);
  });
});

test.describe('el Gerente: color de cada foto', () => {
  test.use({ storageState: AUTH.gerente });

  test('PP Set the color from the panel: elige Beige en la segunda foto, guarda y se conserva al recargar', async ({
    page,
  }) => {
    await openEdit(page, 'color', true);
    await addPhoto(page, unique('Frente'), [199, 48, 90]);
    await addPhoto(page, unique('Lado'), [48, 90, 199]);

    await page.getByRole('combobox', { name: 'Color de la foto' }).nth(1).click();
    await page.getByRole('option', { name: 'Beige' }).click();
    await page.getByRole('button', { name: 'Guardar fotos' }).click();
    await expect(page.getByRole('main').getByRole('status')).toContainText('Fotos guardadas');

    await page.reload();
    await page.waitForLoadState('networkidle');
    const lists = page.getByRole('combobox', { name: 'Color de la foto' });
    await expect(lists.nth(0)).toContainText('Todos los colores');
    await expect(lists.nth(1)).toContainText('Beige');
  });
});

test.describe('el Gerente: fotos a 360 px', () => {
  test.use({ storageState: AUTH.gerente });

  test('la sección de fotos no se desborda', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openEdit(page, 'movil');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe('el Gerente: editor de fotos en el teléfono', () => {
  test.use({ storageState: AUTH.gerente });

  test('PP Photo editor on a phone: la lista de color y los botones miden 44 px, no se enciman y no hay desborde', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openEdit(page, 'movil color', true);
    await addPhoto(page, unique('Frente'), [199, 48, 90]);
    await addPhoto(page, unique('Lado'), [48, 90, 199]);

    const row = page.getByRole('list', { name: 'Fotos del producto' }).getByRole('listitem').first();
    const list = await row.getByRole('combobox', { name: 'Color de la foto' }).boundingBox();
    const buttons = await row.getByRole('button').all();
    const boxes = await Promise.all(buttons.map((button) => button.boundingBox()));
    const name = await row.locator('p').boundingBox();

    expect(list?.height).toBeGreaterThanOrEqual(44);
    expect(list?.y).toBeGreaterThan((name?.y ?? 0) + (name?.height ?? 0));
    for (const box of boxes) expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
    for (let i = 1; i < boxes.length; i++) {
      const gap = (boxes[i]?.x ?? 0) - ((boxes[i - 1]?.x ?? 0) + (boxes[i - 1]?.width ?? 0));
      expect(gap).toBeGreaterThanOrEqual(8);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
