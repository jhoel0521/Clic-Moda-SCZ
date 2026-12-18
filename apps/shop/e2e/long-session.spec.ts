import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { measureControls } from './support/measure';
import { completeProfile, createAccount, signIn, type Credentials } from './support/orders';

// La sesión larga de la clienta en el teléfono (360 px): la cookie `cuenta` dura unos 400 días, una segunda
// entrada con la misma cuenta y «Cerrar sesión en todos mis dispositivos». Corre solo en el proyecto móvil y
// crea una cuenta y entra una vez más (los límites por IP de la API son 30 cuentas y 5 entradas por correo).
const DAY_SECONDS = 86_400;

const phone = (browser: Browser, baseURL: string | undefined): Promise<BrowserContext> =>
  browser.newContext({ baseURL: baseURL ?? '', viewport: { width: 360, height: 740 } });

async function accountCookieDays(context: BrowserContext): Promise<number> {
  const cookie = (await context.cookies()).find((item) => item.name === 'cuenta');
  return ((cookie?.expires ?? 0) - Date.now() / 1000) / DAY_SECONDS;
}

async function assertDataPageFits(page: Page): Promise<void> {
  await page.goto('/cuenta/datos');
  await expect(page.getByRole('heading', { name: '¿Perdiste un teléfono?' })).toBeVisible();
  const report = await measureControls(page);
  expect(report.overflow, 'Mis datos: desplazamiento horizontal').toBeLessThanOrEqual(0);
  expect(report.small, 'Mis datos: controles menores de 44 px').toEqual([]);
}

async function signOutEverywhere(page: Page): Promise<void> {
  await page.goto('/cuenta/datos');
  await page.getByRole('button', { name: 'Cerrar sesión en todos mis dispositivos' }).click();
  await expect(page).toHaveURL(/\/cuenta\/entrar\?aviso=salir-todos-ok/);
  await expect(page.getByText('Cerraste la sesión en todos tus dispositivos.')).toBeVisible();
}

async function startFirstPhone(browser: Browser, baseURL: string | undefined) {
  const context = await phone(browser, baseURL);
  const page = await context.newPage();
  const credentials: Credentials = await createAccount(page);
  await completeProfile(page);
  return { context, page, credentials };
}

test('SAP Signed out of two phones: la cookie dura unos 400 días y salir en uno cierra el otro', async ({
  browser,
  baseURL,
}) => {
  const first = await startFirstPhone(browser, baseURL);
  const second = await phone(browser, baseURL);
  try {
    expect(await accountCookieDays(first.context)).toBeGreaterThan(399);
    expect(await accountCookieDays(first.context)).toBeLessThanOrEqual(400);
    await assertDataPageFits(first.page);

    const other = await second.newPage();
    await signIn(other, first.credentials);
    await signOutEverywhere(other);

    await first.page.goto('/cuenta/datos');
    await expect(first.page).toHaveURL(/\/cuenta\/entrar/);
    await expect(first.page.getByText('Tu sesión venció')).toBeVisible();
  } finally {
    await first.context.close();
    await second.close();
  }
});
