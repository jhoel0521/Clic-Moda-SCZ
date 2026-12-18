import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import type { DispatchBoard } from '../src/lib/dispatch';
import {
  boxOf,
  card,
  cardLink,
  checkFilter,
  cloneItem,
  column,
  columnTitle,
  deliveredToday,
  expectActive,
  expectCounts,
  hitsButton,
  isPhone,
  linesOf,
  newPage,
  openBoard,
  openEmptyBoard,
  overflowOf,
  reshapeBoard,
  ringOf,
  rulesWith,
  scrollOf,
  showColumn,
  step,
  stepButton,
  swipeTo,
  tab,
  toast,
  trackPosts,
  undoButton,
  type Column,
} from './support/board';
import {
  clearCaseAlerts,
  closeOpenOrders,
  onHand,
  seedBigOrder,
  seedBoard,
  seedLongOrder,
  type Placed,
  type SeedSpec,
} from './support/dispatch';
import {
  chooseAppointment,
  closeWithReturn,
  deliveryBlock,
  openOrder,
  openPairsRefund,
  readOrder,
  refundBlock,
  stepsLine,
  topLink,
} from './support/order-page';

// El tablero «Despacho» (DB): tres columnas, un toque por paso, y en el teléfono una columna a la vez. Corre en
// computadora, en iPhone 15 (WebKit, 393 px) y a 360 px. Los tres comparten la base: cada prueba parte de
// `seedBoard`, que cierra lo que otros recorridos dejaron abierto antes de crear sus pedidos.

test.beforeEach(() => {
  test.setTimeout(180_000); // la preparación paga los pedidos uno por uno
});

const SPARE: SeedSpec = { mode: 'PICKUP' }; // un pedido que queda: sin él, al entregar el último no habría columnas
const READY: SeedSpec = { mode: 'PICKUP', steps: ['prepared'] };
const TERMINAL_READY: SeedSpec = { mode: 'TERMINAL', steps: ['prepared'] };

const phoneOnly = (info: TestInfo) =>
  test.skip(info.project.name === 'escritorio', 'En computadora las tres columnas se ven a la vez: no hay pestañas');
const desktopOnly = (info: TestInfo) =>
  test.skip(info.project.name !== 'escritorio', 'Solo en computadora: en el teléfono el teclado no recorre el tablero');

const close = (page: Page): Promise<void> => page.context().close();

// ---------------------------------------------------------------------------------------------------------
// Un toque por paso

type Route = [Column, string][];

// El recorrido de una tarjeta: cada paso en su columna, con la pestaña que haga falta en el teléfono.
async function walk(page: Page, order: Placed, route: Route): Promise<void> {
  for (const [key, label] of route) {
    await showColumn(page, key);
    await step(page, order, label);
  }
}

async function expectDelivered(page: Page, order: Placed, before: number): Promise<void> {
  await expect(card(page, order)).toHaveCount(0);
  await expect(toast(page, `${order.code} entregado`)).toBeVisible();
  expect(await deliveredToday(page)).toBe(before + 1);
}

test('DB Prepare with one tap — «Listo» envía una sola petición y el pedido pasa a «Listos»', async ({ browser }) => {
  const [first] = await seedBoard([SPARE, SPARE]);
  const page = await openBoard(browser);
  const posts = trackPosts(page, 'prepared');
  await expectCounts(page, { preparar: 2, listos: 0 });

  await step(page, first, 'Listo');

  await expect(toast(page, `${first.code} listo`)).toBeVisible();
  await expect(undoButton(page)).toBeVisible();
  await expectCounts(page, { preparar: 1, listos: 1 });
  expect(posts).toHaveLength(1);
  await close(page);
});

test('DB Pickup skips the road — «Entregado» en un recojo listo no pasa por «En camino»', async ({ browser }) => {
  const [pickup] = await seedBoard([READY, SPARE]);
  const page = await openBoard(browser);
  const before = await deliveredToday(page);
  await showColumn(page, 'listos');

  await step(page, pickup, 'Entregado');

  await expectDelivered(page, pickup, before);
  await expectCounts(page, { preparar: 1, listos: 0, camino: 0 });
  await close(page);
});

test('DB Yango de «Por preparar» a «Entregado» — «Listo», «Salió» y «Entregado», cada uno en su columna', async ({
  browser,
}) => {
  const [yango] = await seedBoard([{ mode: 'DELIVERY' }, SPARE]);
  const page = await openBoard(browser);
  const before = await deliveredToday(page);

  await walk(page, yango, [
    ['preparar', 'Listo'],
    ['listos', 'Salió'],
    ['camino', 'Entregado'],
  ]);

  await expectDelivered(page, yango, before);
  await close(page);
});

test('DB Terminal de «Por preparar» a «Entregado» — «Listo», «Llevar 1» y «Entregado»', async ({ browser }) => {
  const [terminal] = await seedBoard([{ mode: 'TERMINAL' }, SPARE]);
  const page = await openBoard(browser);
  const before = await deliveredToday(page);
  await step(page, terminal, 'Listo');
  await showColumn(page, 'listos');

  await page.getByRole('button', { name: 'Llevar 1', exact: true }).click();

  await expect(toast(page, '1 pedido salió')).toBeVisible();
  await walk(page, terminal, [['camino', 'Entregado']]);
  await expectDelivered(page, terminal, before);
  await close(page);
});

test('DB Undo — «Deshacer» devuelve el pedido a «Por preparar» y lo anuncia', async ({ browser }) => {
  const [first] = await seedBoard([SPARE, SPARE]);
  const page = await openBoard(browser);
  await step(page, first, 'Listo');
  await expectCounts(page, { preparar: 1, listos: 1 });

  await undoButton(page).click();

  await expect(toast(page, `${first.code} volvió a Por preparar`)).toBeVisible();
  await expectCounts(page, { preparar: 2, listos: 0 });
  await expect(column(page, 'preparar').locator(`[id="card-${first.id}"]`)).toBeVisible();
  await close(page);
});

// ---------------------------------------------------------------------------------------------------------
// El grupo de terminal

const sendLabel = (count: number): string => (count === 1 ? 'Llevar 1' : `Llevar los ${count}`);
const sendButton = (page: Page, count: number): Locator =>
  page.getByRole('button', { name: sendLabel(count), exact: true });
const checkOf = (page: Page, order: Placed): Locator => page.getByRole('checkbox', { name: `Llevar ${order.code}` });

test('DB Undo the whole group — «Llevar los 3» y «Deshacer» devuelve a los 3, marcados', async ({ browser }) => {
  const orders = await seedBoard([TERMINAL_READY, TERMINAL_READY, TERMINAL_READY]);
  const page = await openBoard(browser);
  await sendButton(page, 3).click();
  await expect(toast(page, '3 pedidos salieron')).toBeVisible();
  await expectCounts(page, { listos: 0, camino: 3 });

  await undoButton(page).click();

  await expect(toast(page, '3 pedidos volvieron a Listos')).toBeVisible();
  await expectCounts(page, { listos: 3, camino: 0 });
  for (const order of orders) await expect(checkOf(page, order)).toBeChecked();
  await close(page);
});

test('DB One stays — se desmarca uno, «Llevar los 2» deja el tercero en «Listos»', async ({ browser }) => {
  const [first, second, third] = await seedBoard([TERMINAL_READY, TERMINAL_READY, TERMINAL_READY]);
  const page = await openBoard(browser);
  await checkOf(page, third).uncheck();
  await expect(sendButton(page, 2)).toBeVisible();

  await sendButton(page, 2).click();

  await expect(toast(page, '2 pedidos salieron')).toBeVisible();
  await expectCounts(page, { listos: 1, camino: 2 });
  // El desmarcado sigue desmarcado y, sin ninguno marcado, el botón dice «Llevar» y no se puede tocar («None
  // marked» y design.md, «Llevar» sin ninguno marcado).
  await expect(checkOf(page, third)).toBeChecked({ checked: false });
  await expect(page.getByRole('button', { name: 'Llevar', exact: true })).toBeDisabled();
  expect([first.code, second.code]).not.toContain(third.code);
  await close(page);
});

// ---------------------------------------------------------------------------------------------------------
// Una cita y un cierre con devolución, desde la página del pedido

test('AO Appointment choices — Atención elige «Mañana» a las 15:00 y la tarjeta lo dice', async ({ browser }) => {
  const [pickup] = await seedBoard([SPARE]);
  const page = await openOrder(browser, 'atencion', pickup);

  await chooseAppointment(page, 'Mañana', '15:00');

  await expect(deliveryBlock(page)).toContainText('Cita: Mañana 15:00');
  await page.goto('/despacho');
  await expect(card(page, pickup).getByText('Mañana 15:00')).toBeVisible();
  await close(page);
});

test('DB Cierre con devolución — el par marcado vuelve a Inventario y la página lo dice', async ({ browser }) => {
  const [pickup] = await seedBoard([READY]);
  const before = onHand(pickup.variantId);
  const page = await openOrder(browser, 'atencion', pickup);

  await closeWithReturn(page, 'No se pudo entregar');

  await expect(stepsLine(page)).toContainText('Cerrado con devolución');
  await expect(page.getByText('Volvió a Inventario')).toBeVisible({ timeout: 30_000 });
  expect(onHand(pickup.variantId)).toBe(before + 1);
  // El cierre deja el dinero «Por devolver» hasta que alguien lo registre.
  await expect(refundBlock(page).getByText(/^Por devolver Bs /)).toBeVisible();
  await close(page);
});

test('Par apartado — un par apartado con una devolución ya no sale en la tarjeta del tablero', async ({ browser }) => {
  const order = await seedBigOrder();
  const [first, second] = (await readOrder(order.id)).lines;
  await openPairsRefund(order.id, 1, [{ lineNo: first!.lineNo, units: 1, restock: false }]);
  const page = await openBoard(browser);

  await showColumn(page, 'preparar');

  await expect(card(page, order)).toContainText(second!.productName);
  await expect(card(page, order)).not.toContainText(first!.productName);
  await close(page);
});

// ---------------------------------------------------------------------------------------------------------
// On a phone one column fills the screen

test('DB Swipe to the next column — desliza a «Listos»: pestaña marcada, dirección y columna que se ve', async ({
  browser,
}, info) => {
  phoneOnly(info);
  await seedBoard([SPARE, READY]);
  const page = await openBoard(browser);
  await expectActive(page, 'preparar');

  await swipeTo(page, 'listos');

  await expect(page).toHaveURL(/columna=listos/);
  await expect(column(page, 'preparar')).toHaveAttribute('inert', '');
  await expect(column(page, 'listos')).not.toHaveAttribute('inert');
  await close(page);
});

test('DB Stay while preparing — «Listo» en el primero de 5 deja la columna y suma a «Listos»', async ({ browser }) => {
  const [first] = await seedBoard([SPARE, SPARE, SPARE, SPARE, SPARE]);
  const page = await openBoard(browser);
  await expectCounts(page, { preparar: 5, listos: 0 });

  await step(page, first, 'Listo');

  await expectCounts(page, { preparar: 4, listos: 1 });
  await expectActive(page, 'preparar');
  await expect(column(page, 'preparar')).not.toHaveAttribute('inert');
  await close(page);
});

test('DB Column finished — el último pedido dice «Todo preparado» y ofrece «Ver listos»', async ({ browser }) => {
  const [last] = await seedBoard([SPARE, READY, READY, READY, READY]);
  const page = await openBoard(browser);
  const seeReady = column(page, 'preparar').getByRole('button', { name: 'Ver listos' });

  await step(page, last, 'Listo');

  await expect(column(page, 'preparar').getByText('Todo preparado')).toBeVisible();
  await expectCounts(page, { preparar: 0, listos: 5 });
  if (!isPhone(page))
    await expect(seeReady).toBeHidden(); // con las tres columnas a la vista no lleva a ningún lado
  else await seeReady.click();
  await expectActive(page, 'listos');
  await close(page);
});

test('DB Empty columns — «Nada listo por ahora» y «Nada en camino»', async ({ browser }) => {
  await seedBoard([SPARE]);
  const page = await openBoard(browser);

  await showColumn(page, 'listos');
  await expect(column(page, 'listos').getByText('Nada listo por ahora')).toBeVisible();
  await showColumn(page, 'camino');
  await expect(column(page, 'camino').getByText('Nada en camino')).toBeVisible();
  await close(page);
});

test('DB Empty board — sin ningún pedido abierto dice «No hay pedidos por entregar»', async ({ browser }) => {
  closeOpenOrders();

  const page = await openEmptyBoard(browser);

  await expect(page.locator('[data-column]')).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Columnas del tablero' })).toBeHidden();
  await close(page);
});

// La columna que tiene el foco ahora (null fuera de ellas).
const activeColumn = (): string | null =>
  document.activeElement?.closest('[data-column]')?.getAttribute('data-column') ?? null;

// Las columnas a las que llega el teclado al recorrer 40 veces con Tab.
async function columnsReachedByTab(page: Page): Promise<Set<string | null>> {
  const reached = new Set<string | null>();
  await page.getByLabel('Buscar pedidos').focus();
  for (let n = 0; n < 40; n += 1) {
    await page.keyboard.press('Tab');
    reached.add(await page.evaluate(activeColumn));
  }
  return reached;
}

test('DB Only the visible column is reachable — Tab no entra en las otras y la pestaña lleva el foco', async ({
  browser,
}, info) => {
  phoneOnly(info);
  await seedBoard([SPARE, SPARE, READY, { mode: 'DELIVERY', steps: ['prepared', 'sent'] }]);
  const page = await openBoard(browser);

  const reached = await columnsReachedByTab(page);

  expect(reached).toContain('preparar');
  expect(reached).not.toContain('listos');
  expect(reached).not.toContain('camino');
  await tab(page, 'listos').click();
  await expect(columnTitle(page, 'listos')).toBeFocused();
  await close(page);
});

test('DB Computer — a 1280 px se ven las tres columnas juntas, sin pestañas', async ({ browser }, info) => {
  desktopOnly(info);
  await seedBoard([SPARE, READY, { mode: 'DELIVERY', steps: ['prepared', 'sent'] }]);
  const page = await openBoard(browser);

  const keys: Column[] = ['preparar', 'listos', 'camino'];
  const boxes = await Promise.all(keys.map((key) => boxOf(column(page, key))));

  await expect(page.getByRole('navigation', { name: 'Columnas del tablero' })).toBeHidden();
  expect(new Set(boxes.map((found) => Math.round(found.y))).size).toBe(1);
  expect(boxes.map((found) => found.x)).toEqual(boxes.map((found) => found.x).sort((a, b) => a - b));
  expect(boxes.every((found) => found.width > 250)).toBe(true);
  await close(page);
});

// ---------------------------------------------------------------------------------------------------------
// The board looks balanced on the team's phones

// Cien copias más en cada columna: las cantidades de tres cifras. Se agrandan en el navegador, no en la base.
function withHundreds(board: DispatchBoard): DispatchBoard {
  const [template] = board.items;
  if (!template) return board;
  const at = new Date().toISOString();
  const statuses = ['PENDING', 'PREPARED', 'SENT'] as const;
  const extra = statuses.flatMap((status, s) =>
    Array.from({ length: 100 }, (_, n) =>
      cloneItem(template, s * 100 + n + 1, {
        deliveryStatus: status,
        preparedAt: status === 'PENDING' ? null : at,
        sentAt: status === 'SENT' ? at : null,
      })
    )
  );
  return { ...board, items: [...board.items, ...extra] };
}

// El número de una pestaña no se corta: cabe entero dentro de su botón.
async function expectCountInside(page: Page, key: Column): Promise<void> {
  const button = tab(page, key);
  const count = await boxOf(button.locator('span').last());
  const own = await boxOf(button);
  expect(count.x + count.width).toBeLessThanOrEqual(own.x + own.width);
  expect(await linesOf(button)).toBe(1);
}

test('DB Long content on a small phone — nada pasa a dos líneas y la página no se desplaza a lo ancho', async ({
  browser,
}, info) => {
  phoneOnly(info);
  const order = await seedLongOrder();
  const page = await openBoard(browser, { prepare: (p) => reshapeBoard(p, withHundreds) });
  const first = card(page, order);

  for (const key of ['preparar', 'listos', 'camino'] as Column[]) await expectCountInside(page, key);

  await expect(tab(page, 'preparar')).toHaveText(/\d{3}$/);
  expect(await linesOf(first.getByText(order.productName))).toBe(1);
  expect(await linesOf(first.getByText('Falta la dirección', { exact: true }))).toBe(1);
  expect(await linesOf(cardLink(page, order))).toBe(1);
  expect(await linesOf(first.getByRole('link', { name: 'Ver', exact: true }))).toBe(1);
  await expect(first.getByText('38 · Negro · 3 pares')).toBeVisible();
  expect(await overflowOf(page)).toBeLessThanOrEqual(0);
  await close(page);
});

test('DB Touch zone — el botón se ve de 36 px y se toca 3 px por encima y por debajo de su borde', async ({
  browser,
}) => {
  const [pickup] = await seedBoard([SPARE]);
  const page = await openBoard(browser);
  const button = stepButton(page, pickup, 'Listo');

  const { height } = await boxOf(button); // `boundingBox()` mide 36 px: la zona de 44 px se mira con `elementFromPoint`

  expect(height).toBeLessThan(40);
  expect(await hitsButton(button, 'above')).toBe(true);
  expect(await hitsButton(button, 'below')).toBe(true);
  await close(page);
});

// Cuánto se ve de la pantalla: de la parte de arriba de la columna al menú de abajo.
async function visibleBand(page: Page): Promise<{ top: number; bottom: number }> {
  const top = (await boxOf(column(page, 'preparar'))).y;
  const bottom = (await boxOf(page.locator('[data-bottom-nav]'))).y;
  return { top, bottom };
}

async function expectInside(target: Locator, band: { top: number; bottom: number }): Promise<void> {
  const found = await boxOf(target);
  expect(found.y).toBeGreaterThanOrEqual(band.top - 1);
  expect(found.y + found.height).toBeLessThanOrEqual(band.bottom + 1);
}

test('DB Two whole cards — a 360 × 740 se ven dos tarjetas con su botón y solo la columna se desplaza', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'movil-360', 'Mide a 360 × 740, el tamaño de ese proyecto');
  clearCaseAlerts(); // sin el aviso de casos sin tomar arriba
  const [first, second] = await seedBoard([SPARE, SPARE, SPARE, SPARE, SPARE]);
  const page = await openBoard(browser);
  const band = await visibleBand(page);

  for (const order of [first, second]) {
    await expectInside(card(page, order), band);
    await expectInside(stepButton(page, order, 'Listo'), band);
  }

  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => (window.scrollTo(0, 400), window.scrollY))).toBe(0);
  expect(await column(page, 'preparar').evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await close(page);
});

const behaviorOf = (page: Page, selector: string): Promise<string> =>
  page.evaluate((css) => getComputedStyle(document.querySelector(css) as Element).overscrollBehaviorY, selector);

// El CSS tal como lo sirve el panel (hojas enlazadas y estilos en línea), sin pasar por el navegador.
const servedCss = (page: Page): Promise<string> =>
  page.evaluate(async () => {
    const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'));
    const linked = await Promise.all(links.map(async (link) => (await fetch(link.href)).text()));
    const inline = Array.from(document.querySelectorAll('style')).map((style) => style.textContent ?? '');
    return [...linked, ...inline].join('\n');
  });

// Chromium mide el valor calculado. El WebKit de Playwright no implementa `overscroll-behavior` (`CSS.supports` da
// false y descarta la regla al leerla): ahí se comprueba la regla servida y la clase de la columna.
async function expectNoPullToRefresh(page: Page): Promise<void> {
  if (await page.evaluate(() => CSS.supports('overscroll-behavior-y', 'none'))) {
    expect(await behaviorOf(page, 'html')).toBe('none');
    expect(await behaviorOf(page, 'body')).toBe('none');
    expect(await behaviorOf(page, '[data-column="preparar"]')).toBe('contain');
    return;
  }
  const css = await servedCss(page);
  expect(css).toMatch(
    /html:has\(body\[data-layout=['"]?board['"]?\]\),\s*body\[data-layout=['"]?board['"]?\]\s*\{\s*overscroll-behavior-y:\s*none/
  );
  expect(css).toMatch(/\.overscroll-y-contain\s*\{\s*overscroll-behavior-y:\s*contain/);
  await expect(column(page, 'preparar')).toHaveClass(/(^|\s)overscroll-y-contain(\s|$)/);
}

test('DB iPhone edges — la última tarjeta se ve entera, el final suma la zona segura y tirar no recarga', async ({
  browser,
}, info) => {
  phoneOnly(info);
  const orders = await seedBoard([SPARE, SPARE, SPARE, SPARE, SPARE]);
  const page = await openBoard(browser);
  const list = column(page, 'preparar');
  await list.evaluate((el) => el.scrollTo(0, el.scrollHeight));

  const band = await visibleBand(page);
  await expectInside(card(page, orders[4]), band);
  await expectInside(stepButton(page, orders[4], 'Listo'), band);

  await expectNoPullToRefresh(page);
  await close(page);
});

// El emulador no tiene barra inferior: `env(safe-area-inset-bottom)` se calcula a 0 px y no demostraría nada. Se
// comprueba la regla escrita (que suma la zona segura) y, con ella, el relleno que sí se mide.
test('DB iPhone edges, zona segura — el final de la columna suma 4,5 rem y `env(safe-area-inset-bottom)`', async ({
  browser,
}, info) => {
  phoneOnly(info);
  await seedBoard([SPARE]);
  const page = await openBoard(browser);

  const rules = await rulesWith(page, 'board-end-space');
  const padding = await column(page, 'preparar').evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));

  expect(rules.length).toBeGreaterThan(0);
  for (const rule of rules) expect(rule).toContain('env(safe-area-inset-bottom)');
  expect(rules.some((rule) => rule.includes('4.5rem'))).toBe(true);
  expect(padding).toBeGreaterThanOrEqual((page.viewportSize()?.width ?? 0) < 768 ? 136 : 72);
  await close(page);
});

// ---------------------------------------------------------------------------------------------------------
// The board stays reachable with the keyboard

// Lleva el foco con Tab desde la búsqueda hasta el elemento (el tablero tiene pocas paradas antes de las tarjetas).
async function tabTo(page: Page, target: Locator): Promise<void> {
  await page.getByLabel('Buscar pedidos').focus();
  for (let n = 0; n < 20; n += 1) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error('El foco no llegó con Tab');
}

const FOCUS_RING = /^solid [1-9]/;

test('DB Keyboard on a computer — Tab llega a cada tarjeta y a su botón, y tras marcar el foco sigue', async ({
  browser,
}, info) => {
  desktopOnly(info);
  const [first, second] = await seedBoard([SPARE, SPARE]);
  const page = await openBoard(browser);
  await tabTo(page, cardLink(page, first));
  expect(await ringOf(cardLink(page, first), '::after')).toMatch(FOCUS_RING);
  await page.keyboard.press('Tab');
  await expect(stepButton(page, first, 'Listo')).toBeFocused();
  expect(await ringOf(stepButton(page, first, 'Listo'))).toMatch(FOCUS_RING);

  await page.keyboard.press('Enter');

  await expect(cardLink(page, second)).toBeFocused(); // la tarjeta siguiente
  await page.keyboard.press('Tab');
  await expect(stepButton(page, second, 'Listo')).not.toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Enter');
  await expect(columnTitle(page, 'preparar')).toBeFocused(); // sin otra tarjeta, el título de la columna
  await close(page);
});

// ---------------------------------------------------------------------------------------------------------
// Coming back to the board keeps the place

// Veinte filas más en el grupo de terminal, con la del pedido de verdad pasada la mitad: la lista se puede bajar y
// el pedido no entra en la primera vista ni con las tarjetas bajas a 360 × 740 (con 10 antes quedaba a la vista).
function withLongGroup(real: Placed): (board: DispatchBoard) => DispatchBoard {
  return (board) => {
    const template = board.items.find((item) => item.id === real.id);
    if (!template) return board;
    const clones = Array.from({ length: 20 }, (_, n) => cloneItem(template, n + 1));
    return { ...board, items: [...clones.slice(0, 15), ...board.items, ...clones.slice(15)] };
  };
}

const checkedTerminal = (page: Page): Locator =>
  page
    .getByRole('group', { name: 'Filtrar por entrega' })
    .getByRole('checkbox', { name: /^Terminal \d+$/, checked: true });

async function expectSamePlace(page: Page, height: number): Promise<void> {
  await expect(page).toHaveURL(/filtro=terminal/);
  if (isPhone(page)) await expect(page).toHaveURL(/columna=listos/);
  await expectActive(page, 'listos');
  const marked = isPhone(page) ? page.getByRole('button', { name: 'Filtro 1' }) : checkedTerminal(page);
  await expect(marked).toBeVisible();
  await expect.poll(async () => Math.abs((await scrollOf(page, 'listos')) - height)).toBeLessThanOrEqual(2);
}

test('DB Back to the same place — en «Listos» con «Terminal» y a media lista, «‹ Despacho» lo deja igual', async ({
  browser,
}) => {
  const [real] = await seedBoard([TERMINAL_READY]);
  const page = await openBoard(browser, { prepare: (p) => reshapeBoard(p, withLongGroup(real)) });
  await showColumn(page, 'listos');
  await checkFilter(page, 'Terminal');
  const link = page.getByRole('link', { name: real.code, exact: true });
  await link.scrollIntoViewIfNeeded();
  const height = await scrollOf(page, 'listos');
  expect(height).toBeGreaterThan(0);

  await link.click();
  await expect(page).toHaveURL(`/pedidos/${real.id}`);
  await topLink(page, '‹ Despacho').click();

  await expectSamePlace(page, height);
  await close(page);
});

test('DB Columns are not pages — desliza a «En camino», cambia un filtro y «atrás» vuelve a «Pedidos»', async ({
  browser,
}, info) => {
  phoneOnly(info);
  await seedBoard([SPARE, { mode: 'DELIVERY', steps: ['prepared', 'sent'] }]);
  const page = await newPage(browser, 'despacho');
  await page.goto('/pedidos');
  await page.waitForLoadState('networkidle');
  await page.locator('[data-bottom-nav]').getByRole('link', { name: 'Despacho' }).click();
  await expect(page.locator('[data-column]')).toHaveCount(3);

  await swipeTo(page, 'camino');
  await checkFilter(page, 'Yango');
  await page.goBack();

  await expect(page).toHaveURL(/\/pedidos(\?.*)?$/);
  await expect(page.getByRole('heading', { name: 'Pedidos', level: 1 })).toBeVisible();
  await close(page);
});

test('DB Open in another tab — la tarjeta abre el pedido y «‹ Despacho» lleva al tablero', async ({ browser }) => {
  const [order] = await seedBoard([SPARE]);
  const page = await openBoard(browser);
  const href = await cardLink(page, order).getAttribute('href');
  if (!href) throw new Error('La tarjeta no tiene enlace al pedido');

  // Una pestaña nueva: no hay página anterior a la que volver, así que el enlace tiene que abrir el tablero.
  const opened = page.context().waitForEvent('page');
  await page.evaluate((to) => window.open(to), href);
  const other = await opened;
  await other.waitForLoadState('networkidle');
  await expect(other.getByRole('heading', { name: order.code })).toBeVisible();
  await topLink(other, '‹ Despacho').click();

  await expect(other).toHaveURL(/\/despacho/);
  await expect(other.locator('[data-column]')).toHaveCount(3);
  await close(page);
});
