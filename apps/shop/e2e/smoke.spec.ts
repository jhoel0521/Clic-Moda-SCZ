import { expect, test } from '@playwright/test';
import { seedCatalog, type SeededCatalog } from './support/catalog';

let seeded: SeededCatalog;

test.beforeAll(async () => {
  seeded = await seedCatalog({ count: 3 });
});

test.afterAll(async () => {
  await seeded.cleanup();
});

test('/catalogo responde y muestra los modelos creados', async ({ page }) => {
  const [category] = seeded.categories;
  const response = await page.goto(`/catalogo?categoria=${category?.slug ?? ''}`);

  expect(response?.status()).toBe(200);
  for (const name of category?.products ?? []) {
    await expect(page.getByRole('heading', { name, level: 3 })).toBeVisible();
  }
});
