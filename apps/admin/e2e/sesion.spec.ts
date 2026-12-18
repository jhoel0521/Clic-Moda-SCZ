import { expect, test, type Browser, type BrowserContext, type Page, type TestInfo } from '@playwright/test';
import { loginAs, type StorageState } from './support/session';

// Sesión larga del panel. Tres entradas por persona y ninguna se repite (el límite es 5 por correo cada 15 minutos),
// una persona por proyecto. Las pruebas van en serie: la primera deja abierta la pantalla que usa la segunda.
test.describe.configure({ mode: 'serial', retries: 0 });

const DAY_SECONDS = 24 * 60 * 60;
const emailFor = (info: TestInfo): string => `sesion-${info.project.name}@flows.local`;

const opened: BrowserContext[] = [];
let firstScreen: Page;

async function openScreen(browser: Browser, state: StorageState, path: string): Promise<Page> {
  const context = await browser.newContext({ storageState: state });
  opened.push(context);
  const page = await context.newPage();
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  return page;
}

const overflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

async function pressLogoutChoice(page: Page, choice: string): Promise<void> {
  await page.getByRole('button', { name: 'Salir', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Volver' })).toBeFocused();
  await page.getByRole('button', { name: choice }).click();
}

// La pantalla abierta pide datos sola (el aviso de casos consulta la API cada pocos segundos) y puede haber ido ya a
// la entrada; si sigue en «Pedidos», la búsqueda los pide. En los dos casos termina en la entrada.
async function expectOpenScreenSignsIn(page: Page): Promise<void> {
  const search = page.getByLabel('Buscar por código, teléfono, nombre o producto');
  await expect(search.or(page.getByRole('button', { name: 'Entrar' }))).toBeVisible();
  if (await search.isVisible()) {
    await search.fill('A-0001');
    await page.getByRole('button', { name: 'Buscar' }).click();
  }
  await expect(page).toHaveURL(/\/login/);
}

test.afterAll(async () => {
  for (const context of opened) await context.close();
});

test('AS «Browser closed and opened again»: la cookie dura unos 400 días y otro contexto entra sin contraseña', async ({
  browser,
}, info) => {
  const state = await loginAs(emailFor(info));
  const cookie = state.cookies.find((item) => item.name === 'clic_admin_session');
  const days = ((cookie?.expires ?? 0) - Date.now() / 1000) / DAY_SECONDS;
  expect(days).toBeGreaterThan(399);
  expect(days).toBeLessThanOrEqual(400);

  firstScreen = await openScreen(browser, state, '/pedidos');
  const another = await openScreen(browser, state, '/pedidos');
  await expect(another).toHaveURL(/\/pedidos$/);

  await another.setViewportSize({ width: 360, height: 740 });
  await another.getByRole('button', { name: 'Salir', exact: true }).click();
  await expect(another.getByRole('dialog')).toBeVisible();
  expect(await overflow(another)).toBeLessThanOrEqual(0);
});

test('AS «Everywhere succeeds» y «Tab open when the session ends»: salir de todos avisa y la pantalla abierta va a la entrada', async ({
  browser,
}, info) => {
  const second = await openScreen(browser, await loginAs(emailFor(info)), '/pedidos');

  await pressLogoutChoice(second, 'Salir de todos mis dispositivos');

  await expect(second).toHaveURL(/\/login\?aviso=salio-de-todos/);
  await expect(second.getByRole('status')).toHaveText('Cerraste la sesión en todos tus dispositivos.');
  await expectOpenScreenSignsIn(firstScreen);
});

test('AS «Leaving this device» y «Back after signing out»: sale, y «Atrás» no muestra pedidos', async ({
  browser,
}, info) => {
  const page = await openScreen(browser, await loginAs(emailFor(info)), '/pedidos');

  await pressLogoutChoice(page, 'Salir de este dispositivo');
  await expect(page).toHaveURL(/\/login$/);
  await page.goBack();

  await expect(page).toHaveURL(/\/login\?next=%2Fpedidos/);
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pedidos' })).toHaveCount(0);
});
