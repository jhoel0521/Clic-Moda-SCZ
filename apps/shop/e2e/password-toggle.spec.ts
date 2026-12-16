import { expect, test } from '@playwright/test';

// El ojo de los campos de contraseña: se ve solo con JavaScript, no envía el formulario, no pierde lo escrito, el
// cursor ni el foco, y deja el campo como estaba (mismo autocomplete) para el gestor de contraseñas.
const FIELD = '#clave';

test('muestra y oculta con el nombre y el aria-controls correctos, sin enviar el formulario', async ({
  page,
}) => {
  await page.goto('/cuenta/entrar');
  const input = page.locator(FIELD);
  const toggle = page.getByRole('button', { name: 'Mostrar contraseña' });

  await expect(input).toHaveAttribute('type', 'password');
  await expect(toggle).toHaveAttribute('aria-controls', 'clave');
  await expect(toggle).not.toHaveAttribute('aria-pressed', /.*/);
  const box = await toggle.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);

  await input.fill('secreto-123');
  await toggle.click();
  await expect(input).toHaveAttribute('type', 'text');
  await expect(input).toHaveValue('secreto-123');
  await expect(page.getByRole('button', { name: 'Ocultar contraseña' })).toBeVisible();
  await expect(input).toHaveAttribute('autocomplete', 'current-password');
  await expect(page).toHaveURL(/\/cuenta\/entrar$/);

  await page.getByRole('button', { name: 'Ocultar contraseña' }).click();
  await expect(input).toHaveAttribute('type', 'password');
});

test('con el puntero el campo conserva el foco y el cursor', async ({ page }) => {
  await page.goto('/cuenta/entrar');
  const input = page.locator(FIELD);
  await input.fill('abcdef');
  await input.evaluate((el: HTMLInputElement) => el.setSelectionRange(2, 4));

  await page.getByRole('button', { name: 'Mostrar contraseña' }).click();

  await expect(input).toBeFocused();
  const range = await input.evaluate((el: HTMLInputElement) => [
    el.selectionStart,
    el.selectionEnd,
  ]);
  expect(range).toEqual([2, 4]);
});

test('con el teclado: Tab llega al botón y Enter o Espacio lo accionan', async ({ page }) => {
  await page.goto('/cuenta/entrar');
  const input = page.locator(FIELD);
  await input.fill('abc');
  await page.keyboard.press('Tab');
  // El nombre del botón cambia al accionarlo: se localiza por su marca y no por el nombre.
  const toggle = page.locator('[data-toggle]');
  await expect(toggle).toHaveAccessibleName('Mostrar contraseña');
  await expect(toggle).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(input).toHaveAttribute('type', 'text');
  await expect(toggle).toHaveAccessibleName('Ocultar contraseña');
  await expect(toggle).toBeFocused();
  await page.keyboard.press('Space');
  await expect(input).toHaveAttribute('type', 'password');
});

test('al enviar vuelve a ocultarse y cada campo tiene su propio botón', async ({ page }) => {
  await page.goto('/cuenta/entrar');
  const input = page.locator(FIELD);
  // Con el correo vacío el navegador no dispara «submit»: se llena para que el envío sea válido.
  await page.locator('#correo').fill('clienta@ejemplo.test');
  await input.fill('abc');
  await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
  await expect(input).toHaveAttribute('type', 'text');
  const sent = await input.evaluate((el: HTMLInputElement) => {
    el.form?.addEventListener('submit', (event) => event.preventDefault());
    el.form?.requestSubmit();
    return el.type;
  });
  expect(sent).toBe('password');

  await page.goto('/cuenta/crear');
  await expect(page.getByRole('button', { name: 'Mostrar contraseña' })).toHaveCount(1);
});

test.describe('sin JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('no hay botón y el campo sigue siendo de contraseña', async ({ page }) => {
    await page.goto('/cuenta/entrar');
    await expect(page.getByRole('button', { name: /contraseña/i })).toHaveCount(0);
    await expect(page.locator(FIELD)).toHaveAttribute('type', 'password');
  });
});
