import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { hasTouchZone, boxOf, newPage, overflowOf, rulesWith } from './support/board';
import { closeOpenOrders, payOrder, placeHeld, seedBigOrder, seedBoard, type Placed } from './support/dispatch';
import {
  barButton,
  bar,
  bottomNav,
  closeByApi,
  deliveryBlock,
  openOrder,
  openPairsRefund,
  readOrder,
  refundBlock,
  refundSheet,
  registerRefund,
  stepsLine,
  topLink,
  voidLeftoverRefunds,
} from './support/order-page';
import { asRole } from './support/session';

// Lo que ya hay apartado desde la web: otros recorridos dejan pedidos, así que se compara antes y después.
interface Hold {
  orders: number;
  pairs: number;
  limit: number;
}

async function holdNow(): Promise<Hold> {
  const api = await asRole('atencion');
  const body = await (await api.get('/api/orders')).json();
  await api.dispose();
  return body.webHold ?? { orders: 0, pairs: 0, limit: 0 };
}

async function cancel(id: string): Promise<void> {
  const api = await asRole('atencion');
  expect((await api.post(`/api/orders/${id}/cancel`)).status()).toBeLessThan(300);
  await api.dispose();
}

async function openAs(browser: Browser, role: 'atencion' | 'despacho', path = '/pedidos'): Promise<Page> {
  const page = await newPage(browser, role);
  await page.goto(path);
  await page.waitForLoadState('networkidle'); // la isla de React ya está activa
  return page;
}

const phoneOnly = (info: TestInfo) =>
  test.skip(info.project.name === 'escritorio', 'Solo en el teléfono: en computadora la acción va dentro de la página');

const rowOf = (page: Page, order: Placed) => page.getByRole('link', { name: new RegExp(order.code) });
const notFound = (page: Page) => page.getByText('No encontramos este pedido');

// ---------------------------------------------------------------------------------------------------------
// La lista

test('un pedido web aparece en «Esperando pago» y el volumen cuenta su par', async ({ browser }) => {
  const before = await holdNow();
  const order = await placeHeld();
  const page = await openAs(browser, 'atencion');

  await expect(page.getByRole('tab', { name: 'Esperando pago', selected: true })).toBeVisible();
  await expect(rowOf(page, order)).toBeVisible();
  const orders = before.orders + 1;
  const hold = page.getByText(/^Apartados sin pago desde la web: /);
  await expect(hold).toContainText(`${before.pairs + 1} de `);
  await expect(hold).toContainText(`en ${orders} ${orders === 1 ? 'pedido' : 'pedidos'}`);
  await cancel(order.id);
  await page.context().close();
});

test('Atención busca «sandalia», abre el pedido, confirma el pago y ve «Pagado»', async ({ browser }) => {
  const order = await placeHeld();
  const page = await openAs(browser, 'atencion');

  await page.getByLabel('Buscar por código, teléfono, nombre o producto').fill(order.name);
  await page.getByRole('button', { name: 'Buscar' }).click();
  await expect(page.getByRole('tab', { name: 'Todos', selected: true })).toBeVisible();
  await rowOf(page, order).click();
  await page.getByRole('button', { name: 'Confirmar pago' }).click();
  await page.getByRole('dialog', { name: 'Confirmar pago' }).getByRole('button', { name: 'Confirmar pago' }).click();

  await expect(stepsLine(page)).toContainText('Pagado', { timeout: 20_000 });
  await page.context().close();
});

test('Atención ve «Confirmar pago» y «Cancelar pedido» en un pedido apartado', async ({ browser }) => {
  const order = await placeHeld();
  const page = await openAs(browser, 'atencion', `/pedidos/${order.id}`);

  await expect(page.getByRole('button', { name: 'Confirmar pago' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancelar pedido' })).toBeVisible();
  await cancel(order.id);
  await page.context().close();
});

test('AO What each role sees on the Orders screen — Despacho ve solo «Pagados» y su pedido sin acciones de Atención', async ({
  browser,
}) => {
  const order = await placeHeld();
  await payOrder(order.id);
  const page = await openAs(browser, 'despacho');

  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(page.getByRole('tab', { name: 'Pagados', selected: true })).toBeVisible();
  await expect(page.getByText(/Apartados sin pago/)).toHaveCount(0);
  await rowOf(page, order).click();
  await expect(page.getByRole('link', { name: 'Abrir chat' })).toBeVisible();
  await expect(deliveryBlock(page)).toBeVisible();
  const forbidden = /Confirmar pago|Cancelar pedido|Cerrar con devolución/;
  await expect(page.getByRole('button', { name: forbidden })).toHaveCount(0);
  await page.context().close();
});

test('AO What each role sees on the Orders screen — Atención ve cinco grupos, con «Por devolver»', async ({
  browser,
}) => {
  const page = await openAs(browser, 'atencion');

  const tabs = page.getByRole('tablist', { name: 'Grupos de pedidos' }).getByRole('tab');

  // «Por devolver» lleva el número de pedidos que deben dinero si otros recorridos dejaron alguno.
  await expect(tabs).toHaveText(['Esperando pago', 'Atención', /^Por devolver( \(\d+\))?$/, 'Pagados', 'Todos']);
  await page.context().close();
});

test('la ruta /api/orders sin sesión responde 401', async ({ playwright, baseURL }) => {
  const anonymous = await playwright.request.newContext({ baseURL });

  expect((await anonymous.get('/api/orders')).status()).toBe(401);
  await anonymous.dispose();
});

test('a 360 px la pantalla de pedidos no se desplaza en horizontal', async ({ browser }) => {
  const page = await openAs(browser, 'atencion');

  expect(await overflowOf(page)).toBeLessThanOrEqual(0);
  await page.context().close();
});

test('sin sesión, /pedidos lleva a iniciar sesión y después vuelve a /pedidos', async ({ browser }, info) => {
  test.skip(info.project.name !== 'escritorio', 'un solo inicio de sesión por corrida (límite de intentos)');
  const page = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();

  await page.goto('/pedidos');
  await expect(page).toHaveURL(/\/login\?next=%2Fpedidos/);
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Correo').fill('atencion@flows.local');
  await page.getByLabel('Contraseña', { exact: true }).fill('FlowsTestPassword1');
  await page.getByRole('button', { name: 'Entrar' }).click();

  await expect(page).toHaveURL(/\/pedidos$/);
  await page.context().close();
});

// ---------------------------------------------------------------------------------------------------------
// Cada pedido es una página

test('AO Open from the list — la fila abre /pedidos/<id>, «atrás» vuelve a la lista y recargar conserva el pedido', async ({
  browser,
}) => {
  const order = await placeHeld();
  const page = await openAs(browser, 'atencion');

  await rowOf(page, order).click();
  await expect(page).toHaveURL(`/pedidos/${order.id}`);
  await expect(page.locator('[data-order-title]')).toHaveText(order.code);
  await page.reload();
  await expect(page.locator('[data-order-title]')).toHaveText(order.code);
  await page.goBack();

  await expect(page).toHaveURL(/\/pedidos$/);
  await expect(rowOf(page, order)).toBeVisible();
  await cancel(order.id);
  await page.context().close();
});

test('AO Old link — «?pedido=<id>» lleva a la página y un valor que no es un pedido dice «No encontramos este pedido»', async ({
  browser,
}) => {
  const order = await placeHeld();
  const page = await openAs(browser, 'atencion', `/pedidos?pedido=${order.id}`);

  await expect(page).toHaveURL(`/pedidos/${order.id}`);
  await expect(page.locator('[data-order-title]')).toHaveText(order.code);
  for (const bad of ['abc', '../casos']) {
    await page.goto(`/pedidos?pedido=${encodeURIComponent(bad)}`);
    await expect(page).toHaveURL(/\/pedidos\/no-encontrado$/);
    await expect(notFound(page)).toBeVisible();
  }
  await cancel(order.id);
  await page.context().close();
});

test('AO Direct link — sin pantalla de origen, un pedido por entregar vuelve a «Despacho» y uno apartado a «Pedidos»', async ({
  browser,
}) => {
  const [paid] = await seedBoard([{ mode: 'PICKUP' }]);
  const held = await placeHeld();
  const page = await newPage(browser, 'atencion');

  await page.goto(`/pedidos/${paid.id}`, { referer: 'https://ejemplo.invalid/' });
  await expect(topLink(page, '‹ Despacho')).toBeVisible();
  await page.goto(`/pedidos/${held.id}`, { referer: 'https://ejemplo.invalid/' });
  await expect(topLink(page, '‹ Pedidos')).toBeVisible();
  await topLink(page, '‹ Pedidos').click();

  await expect(page).toHaveURL(/\/pedidos$/);
  await cancel(held.id);
  await page.context().close();
});

// La tarjeta de un caso solo trae el enlace al pedido en una venta retenida, difícil de producir: se pone el mismo
// enlace en la pantalla de casos y se sigue desde ahí. Va al principio de `main`: al final del `body` queda debajo
// del menú inferior fijo del teléfono y el toque cae en «Pedidos» del menú.
test('AO From a case — «‹ Casos» vuelve a los casos y «atrás» no regresa al pedido', async ({ browser }) => {
  const order = await placeHeld();
  const page = await openAs(browser, 'atencion', '/casos');
  await page.evaluate((id) => {
    document
      .querySelector('main')
      ?.insertAdjacentHTML('afterbegin', `<a id="to-order" href="/pedidos/${id}">Revisar en Pedidos</a>`);
  }, order.id);

  await page.locator('#to-order').click();
  await expect(topLink(page, '‹ Casos')).toBeVisible();
  await topLink(page, '‹ Casos').click();
  await expect(page).toHaveURL(/\/casos/);
  await page.goBack();

  await expect(page).not.toHaveURL(new RegExp(order.id));
  await cancel(order.id);
  await page.context().close();
});

test('AO Opened in a new tab — «‹ Pedidos» abre la lista, no vuelve a una página que no existe', async ({
  browser,
}) => {
  const order = await placeHeld();
  const page = await openAs(browser, 'atencion');
  const opened = page.context().waitForEvent('page');
  await page.evaluate((id) => window.open(`/pedidos/${id}`), order.id);
  const other = await opened;
  await other.waitForLoadState('networkidle');

  await expect(topLink(other, '‹ Pedidos')).toBeVisible();
  await topLink(other, '‹ Pedidos').click();

  await expect(other).toHaveURL(/\/pedidos$/);
  await cancel(order.id);
  await page.context().close();
});

// ---------------------------------------------------------------------------------------------------------
// La barra de la acción y los toques (teléfono)

test('AO The page keeps one main action within reach — la barra va al borde de abajo, tapa el menú y deja lugar', async ({
  browser,
}, info) => {
  phoneOnly(info);
  const order = await seedBigOrder();
  const page = await openOrder(browser, 'despacho', order);

  const found = await boxOf(bar(page));
  const view = page.viewportSize()?.height ?? 0;

  await expect(barButton(page).first()).toHaveText('Listo');
  expect(Math.round(found.y + found.height)).toBe(view);
  await expect(bottomNav(page)).toBeHidden();
  const space = await page.locator('main').evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
  expect(space).toBeGreaterThanOrEqual(found.height);
  const rules = await rulesWith(page, 'pb-safe');
  expect(rules.some((rule) => rule.includes('env(safe-area-inset-bottom)'))).toBe(true);
  await page.context().close();
});

test('AO The page keeps one main action within reach — con el teclado abierto no se pinta ni la barra ni el menú', async ({
  browser,
}, info) => {
  phoneOnly(info);
  const [order] = await seedBoard([{ mode: 'PICKUP' }]);
  const page = await openOrder(browser, 'gerente', order);
  await expect(bar(page)).toBeVisible();

  await page.getByRole('button', { name: 'Agregar nota' }).click();
  await page.getByRole('textbox').first().focus();

  await expect(bar(page)).toBeHidden();
  await expect(bottomNav(page)).toBeHidden();
  await page.context().close();
});

test('AO The page keeps one main action within reach — un pedido ya entregado devuelve el menú y no tiene barra', async ({
  browser,
}, info) => {
  phoneOnly(info);
  const [order] = await seedBoard([{ mode: 'PICKUP', steps: ['prepared', 'delivered'] }]);
  const page = await openOrder(browser, 'despacho', order);

  await expect(bar(page)).toHaveCount(0);
  await expect(bottomNav(page)).toBeVisible();
  await page.context().close();
});

test("AO The Orders screen keeps the panel's touch and accessibility rules — filas, pestañas y búsqueda a 360 px", async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'movil-360', 'Mide a 360 px, el tamaño de ese proyecto');
  const order = await placeHeld();
  const page = await openAs(browser, 'atencion');

  await expect(rowOf(page, order)).toBeVisible();
  const targets = [rowOf(page, order), page.getByRole('tab').first(), page.getByRole('button', { name: 'Buscar' })];
  for (const target of targets) expect(await hasTouchZone(target)).toBe(true);
  expect(await overflowOf(page)).toBeLessThanOrEqual(0);
  await page.getByRole('tab', { name: 'Pagados' }).click(); // los pasos de la entrega solo salen en «Pagados»
  const steps = page.getByRole('navigation', { name: 'Pasos de la entrega' });
  await expect(steps.getByRole('link', { name: 'Por entregar' })).toHaveAttribute('aria-current', 'page');
  await cancel(order.id);
  await page.context().close();
});

test("AO The Orders screen keeps the panel's touch and accessibility rules — un error de la red ofrece «Reintentar»", async ({
  browser,
}) => {
  closeOpenOrders();
  const page = await newPage(browser, 'despacho');
  await page.route('**/api/orders?*', (route) => route.abort());
  await page.route('**/api/orders', (route) => route.abort());

  await page.goto('/pedidos');
  await page.waitForLoadState('networkidle');

  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByText('No hay pedidos por entregar')).toBeVisible();
  await page.context().close();
});

// ---------------------------------------------------------------------------------------------------------
// Devoluciones (order-refunds): el bloque «Devolución», sus hojas y la pestaña «Por devolver»

const MONEY = /Bs [\d.]+,\d{2}/;
const dueTab = (page: Page) => page.getByRole('tab', { name: /^Por devolver/ });

// Un recojo pagado y cerrado con devolución por la API: queda con su dinero «Por devolver». Antes quita lo que
// otros recorridos dejaron por devolver, como `seedBoard` cierra los pedidos abiertos.
async function closedOrder(): Promise<Placed> {
  voidLeftoverRefunds();
  const [order] = await seedBoard([{ mode: 'PICKUP' }]);
  await closeByApi(order.id);
  return order;
}

test('AO Closed order — la página muestra «Por devolver» con «Registrar devolución», y registrar por QR lo deja «Devuelto»', async ({
  browser,
}) => {
  const order = await closedOrder();
  const page = await openOrder(browser, 'atencion', order);

  await expect(refundBlock(page).getByText(/^Por devolver Bs /)).toBeVisible();
  await expect(refundBlock(page).getByText(/^Pedido cerrado, desde el \d{2}\/\d{2}$/)).toBeVisible();
  await registerRefund(page, 'QR');

  await expect(refundBlock(page).getByText(/^Devuelto Bs .+ por QR$/)).toBeVisible();
  await expect(page.getByText('Devolución registrada')).toBeVisible();
  await page.context().close();
});

test('AO Two pending — el pedido cerrado sale en «Por devolver» y, registrado, deja la pestaña', async ({
  browser,
}) => {
  const order = await closedOrder();
  const page = await openAs(browser, 'atencion', '/pedidos?grupo=devolver');

  await expect(dueTab(page)).toHaveAttribute('aria-selected', 'true');
  await expect(rowOf(page, order)).toContainText(/Por devolver Bs .+ · desde hoy/);
  await rowOf(page, order).click();
  await expect(page.locator('[data-order-title]')).toHaveText(order.code);
  await registerRefund(page, 'Efectivo');
  await page.goto('/pedidos?grupo=devolver');
  await page.waitForLoadState('networkidle');

  await expect(rowOf(page, order)).toHaveCount(0);
  await page.context().close();
});

test('AO Small phone — a 360 px el bloque y la hoja de registro caben sin desplazarse a lo ancho', async ({
  browser,
}) => {
  const order = await closedOrder();
  const page = await openOrder(browser, 'atencion', order, { width: 360, height: 740 });

  await expect(refundBlock(page)).toBeVisible();
  expect(await overflowOf(page)).toBeLessThanOrEqual(0);
  await refundBlock(page).getByRole('button', { name: 'Registrar devolución' }).click();
  const sheet = refundSheet(page, 'Registrar devolución');
  await sheet.getByRole('button', { name: /^Ya devolví/ }).scrollIntoViewIfNeeded();

  await expect(sheet.getByRole('button', { name: /^Ya devolví/ })).toBeInViewport();
  // Cada opción se toca en toda su fila (la etiqueta), no solo en el círculo.
  for (const name of ['QR', 'Transferencia', 'Efectivo']) {
    const row = sheet.locator('label').filter({ has: page.getByRole('radio', { name }) });
    expect((await boxOf(row)).height).toBeGreaterThanOrEqual(44);
  }
  expect(await overflowOf(page)).toBeLessThanOrEqual(0);
  await page.context().close();
});

test('AO Two refunds at once — un par apartado y el cierre: dos tarjetas, un solo «Pedirle su QR», a 360 px', async ({
  browser,
}) => {
  const order = await seedBigOrder();
  const [first] = (await readOrder(order.id)).lines;
  await openPairsRefund(order.id, 1, [{ lineNo: first!.lineNo, units: 1, restock: false }]);
  await closeByApi(order.id);
  const page = await openOrder(browser, 'atencion', order, { width: 360, height: 740 });

  const block = refundBlock(page);
  await expect(block.getByText(/^Por devolver Bs /)).toHaveCount(2);
  await expect(block.getByRole('heading', { name: 'Pedido cerrado' })).toBeVisible();
  await expect(block.getByRole('link', { name: /Pedirle su QR/ })).toHaveCount(1);
  await expect(block.getByRole('button', { name: 'Registrar devolución' })).toHaveCount(2);
  expect(await overflowOf(page)).toBeLessThanOrEqual(0);
  await page.context().close();
});

test('AO One pair does not go — Atención aparta un par desde la página y el bloque lo anota', async ({ browser }) => {
  const order = await seedBigOrder();
  const page = await openOrder(browser, 'atencion', order);

  await page.getByRole('button', { name: 'Anotar dinero por devolver' }).click();
  const sheet = refundSheet(page, 'Anotar dinero por devolver');
  await sheet.getByRole('radio', { name: 'Un par no sale o lo devolvió' }).check();
  await sheet.getByRole('checkbox').first().check();
  await expect(sheet.getByText(/^Hay que devolverle Bs .+\. El pedido sale con 2 pares\.$/)).toBeVisible();
  await sheet.getByRole('button', { name: /^Anotar Bs .+ por devolver$/ }).click();

  await expect(sheet).toHaveCount(0);
  await expect(refundBlock(page).getByText(/^Por devolver Bs /)).toBeVisible();
  await expect(page.getByText('No sale: va con devolución')).toBeVisible();
  await page.context().close();
});

test('AO Refund windows — en iPhone 15 la hoja se abre abajo y su botón queda a la vista sobre la zona segura', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'iphone', 'Mide la hoja en el iPhone 15 de ese proyecto');
  const order = await closedOrder();
  const page = await openOrder(browser, 'atencion', order);

  await refundBlock(page).getByRole('button', { name: 'No hay nada que devolver' }).click();
  const sheet = refundSheet(page, 'No hay nada que devolver');
  const button = sheet.getByRole('button', { name: 'Sí, no hay nada que devolver' });
  await button.scrollIntoViewIfNeeded();

  await expect(button).toBeInViewport();
  const box = await boxOf(sheet);
  expect(box.y + box.height).toBeGreaterThanOrEqual(page.viewportSize()!.height - 1);
  await page.context().close();
});

test('AO Refund windows — en computadora la hoja «Registrar devolución» se cierra con «Volver» y el foco vuelve al botón', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'escritorio', 'Solo en computadora: se recorre con el teclado');
  const order = await closedOrder();
  const page = await openOrder(browser, 'atencion', order);
  const opener = refundBlock(page).getByRole('button', { name: 'Registrar devolución' });

  await opener.click();
  await refundSheet(page, 'Registrar devolución').getByRole('button', { name: 'Volver' }).click();

  await expect(refundSheet(page, 'Registrar devolución')).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(refundBlock(page).getByText(MONEY).first()).toBeVisible();
  await page.context().close();
});
