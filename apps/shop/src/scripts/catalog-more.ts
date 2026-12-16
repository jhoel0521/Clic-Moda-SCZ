// Mejora progresiva del catálogo (shop-storefront-v2, D5): al acercarse al final de la lista trae la página
// siguiente desde /catalogo/mas y la agrega al final, sin mover lo que ya está. Sin JavaScript queda la
// paginación por enlaces. Las funciones puras se prueban en catalog-more.test.ts (Vitest sin DOM).

/** Cargas automáticas seguidas antes de pedir un toque (así el pie de la tienda se alcanza). */
export const AUTO_LOAD_LIMIT = 3;
const ROOT_MARGIN = '0px 0px 600px 0px';
const REQUEST_TIMEOUT_MS = 15_000;
export const LOADING_TEXT = 'Cargando más modelos…';

/** Lo mínimo de un documento que leen las funciones puras (un `Document` real o un doble de prueba). */
export interface Queryable {
  querySelector(selector: string): { getAttribute(name: string): string | null } | null;
}

export const nextHrefIn = (doc: Queryable): string | null =>
  doc.querySelector('[data-next]')?.getAttribute('href') ?? null;

export function totalIn(doc: Queryable): number | null {
  const raw = doc.querySelector('[data-total]')?.getAttribute('data-total');
  const total = raw ? Number(raw) : Number.NaN;
  return Number.isInteger(total) && total >= 0 ? total : null;
}

export const statusText = (added: number, shown: number, total: number): string =>
  `${added === 1 ? 'Se agregó 1 modelo' : `Se agregaron ${String(added)} modelos`}. Ves ${String(shown)} de ${String(total)}.`;

export const endText = (total: number): string =>
  total === 1 ? 'Viste el único modelo.' : `Viste los ${String(total)} modelos.`;

export const shouldAutoLoad = (autoLoads: number): boolean => autoLoads < AUTO_LOAD_LIMIT;

// El número de página de una URL del catálogo (1 si no lo trae).
export function pageFromHref(href: string): number {
  const page = Number.parseInt(
    new URL(href, 'http://tienda.local').searchParams.get('pagina') ?? '1',
    10
  );
  return Number.isFinite(page) && page > 1 ? page : 1;
}

// Lo que se guarda en la entrada del historial para volver: desde qué página empezó la visita y hasta dónde bajó.
export interface SavedView {
  from: number;
  scrollY: number;
}

export function readSaved(state: unknown): SavedView | null {
  const saved = state as Partial<SavedView> | null;
  const { from, scrollY } = saved ?? {};
  return Number.isInteger(from) && (from as number) >= 1 && Number.isFinite(scrollY)
    ? { from: from as number, scrollY: scrollY as number }
    : null;
}

// La misma dirección del catálogo (o de su fragmento) para otra página, con los filtros intactos.
export function pageUrlFor(href: string, page: number, chunk = false): string {
  const url = new URL(href, 'http://tienda.local');
  if (page > 1) url.searchParams.set('pagina', String(page));
  else url.searchParams.delete('pagina');
  return `${chunk ? '/catalogo/mas' : url.pathname}${url.search}`;
}

// Las páginas que faltan arriba al volver: desde donde empezó la visita hasta la anterior a la actual.
export const earlierPages = (from: number, current: number): number[] =>
  Array.from({ length: Math.max(current - from, 0) }, (_, index) => from + index);

// Anota en el historial desde qué página empezó la visita y dónde está el scroll.
export function stampView(): void {
  const from = readSaved(history.state)?.from ?? pageFromHref(location.href);
  history.scrollRestoration = 'manual'; // el scroll lo repone catalog-restore, con las tarjetas ya puestas
  history.replaceState({ from, scrollY: window.scrollY }, '', location.href);
}

interface Ui {
  list: HTMLElement;
  next: HTMLElement;
  status: HTMLElement;
  sentinel: HTMLElement;
  loading: HTMLElement;
  error: HTMLElement;
  button: HTMLButtonElement;
  end: HTMLElement;
}

interface Run {
  autoLoads: number;
  busy: boolean;
  observer: IntersectionObserver | null;
}

function uiOf(root: HTMLElement): Ui | null {
  const list = document.querySelector<HTMLElement>('[data-catalog-list]');
  const next = document.querySelector<HTMLElement>('[data-next]');
  const pick = (name: string): HTMLElement | null => root.querySelector(`[data-${name}]`);
  const [status, sentinel, loading, error, button, end] = [
    'status',
    'sentinel',
    'loading',
    'error',
    'load-more',
    'end',
  ].map(pick);
  if (!list || !next || !status || !sentinel || !loading || !error || !button || !end) return null;
  return { list, next, status, sentinel, loading, error, button: button as HTMLButtonElement, end };
}

const cardsIn = (scope: ParentNode): number => scope.querySelectorAll('.masonry-grid > *').length;

export async function fetchChunk(url: string): Promise<Document> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'text/html' },
    });
    if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
    return new DOMParser().parseFromString(await response.text(), 'text/html');
  } finally {
    clearTimeout(timer);
  }
}

// Agrega los bloques nuevos al final y devuelve cuántas tarjetas llegaron y el primer enlace nuevo.
function append(ui: Ui, doc: Document): { added: number; first: HTMLElement | null } {
  const blocks = [...doc.querySelectorAll('[data-catalog-list] > li')];
  ui.list.append(...blocks);
  const first = blocks[0]?.querySelector<HTMLElement>('h3 a') ?? null;
  return { added: blocks.reduce((sum, block) => sum + cardsIn(block), 0), first };
}

// El enlace siguiente de la página pasa a ser el del fragmento; si no hay, desaparece.
function moveNext(ui: Ui, doc: Document): string | null {
  const incoming = doc.querySelector('[data-next]');
  const href = incoming?.getAttribute('href') ?? null;
  if (href) {
    ui.next.setAttribute('href', href);
    ui.next.setAttribute('data-chunk', incoming?.getAttribute('data-chunk') ?? '');
  } else {
    ui.next.removeAttribute('href');
    ui.next.removeAttribute('data-chunk');
  }
  return href;
}

function show(ui: Ui, part: 'loading' | 'error' | 'button' | 'end' | null): void {
  ui.loading.hidden = part !== 'loading';
  ui.error.hidden = part !== 'error';
  ui.button.hidden = part !== 'button';
  ui.end.hidden = part !== 'end';
}

function finish(ui: Ui, run: Run, doc: Document, total: number): void {
  if (!moveNext(ui, doc)) {
    run.observer?.disconnect();
    ui.end.querySelector('[data-end-text]')?.replaceChildren(endText(total));
    show(ui, 'end');
  } else if (shouldAutoLoad(run.autoLoads)) {
    show(ui, null);
    run.observer?.unobserve(ui.sentinel);
    run.observer?.observe(ui.sentinel);
  } else {
    run.observer?.disconnect();
    show(ui, 'button');
  }
}

// Mientras llega la página: el botón, si se ve, queda inactivo con el texto de carga; si no, el aviso.
function startLoading(ui: Ui): string | null {
  const label = ui.button.textContent;
  if (ui.button.hidden) show(ui, 'loading');
  else ui.button.textContent = LOADING_TEXT;
  ui.button.setAttribute('aria-disabled', 'true');
  return label;
}

async function load(ui: Ui, run: Run, manual: boolean): Promise<void> {
  const chunk = ui.next.getAttribute('data-chunk');
  const page = ui.next.getAttribute('href');
  if (run.busy || !chunk || !page) return;
  run.busy = true;
  const label = startLoading(ui);
  try {
    const doc = await fetchChunk(chunk);
    const { added, first } = append(ui, doc);
    if (!manual) run.autoLoads += 1;
    stampView(); // antes de cambiar la dirección: anota desde qué página empezó la visita
    history.replaceState(history.state, '', page);
    ui.status.textContent = statusText(added, cardsIn(ui.list), totalIn(doc) ?? cardsIn(ui.list));
    finish(ui, run, doc, totalIn(doc) ?? cardsIn(ui.list));
    if (manual) first?.focus();
  } catch {
    run.observer?.disconnect();
    show(ui, 'error');
  } finally {
    run.busy = false;
    ui.button.removeAttribute('aria-disabled');
    ui.button.textContent = label;
  }
}

function wire(ui: Ui, run: Run): void {
  const manual = (): void => void load(ui, run, true);
  ui.button.addEventListener('click', (event) => {
    event.preventDefault();
    if (ui.button.getAttribute('aria-disabled') !== 'true') manual();
  });
  ui.error.querySelector('[data-retry]')?.addEventListener('click', manual);
  if (!('IntersectionObserver' in window)) return;
  const onSight = (entries: IntersectionObserverEntry[]): void => {
    if (entries.some((entry) => entry.isIntersecting)) void load(ui, run, false);
  };
  run.observer = new IntersectionObserver(onSight, { rootMargin: ROOT_MARGIN });
}

export function initCatalogMore(): void {
  const root = document.querySelector<HTMLElement>('[data-catalog-more]');
  const ui = root ? uiOf(root) : null;
  if (!ui || !ui.next.getAttribute('href')) return;
  const run: Run = { autoLoads: 0, busy: false, observer: null };
  wire(ui, run);
  if (run.observer) run.observer.observe(ui.sentinel);
  else show(ui, 'button');
}
