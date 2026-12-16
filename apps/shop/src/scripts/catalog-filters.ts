// Filtros del catálogo al instante. Cada casilla (o el orden) pide la misma página de /catalogo con los filtros nuevos y
// pone al día, sin recargar: las cantidades y los estados de las opciones, el total, los resultados y la URL. Las casillas
// no se reemplazan (no se pierde el foco), se cancela la petición anterior si se marca otra casilla, los resultados se
// quedan (atenuados) mientras llega la página nueva, y un fallo de red deja lo que había y ofrece reintentar.
// En el teléfono los filtros viven en un <dialog> a pantalla completa: ahí los resultados cambian al cerrarlo («Ver N
// modelos»), y el botón Atrás del teléfono lo cierra.
import { initCatalogMore } from './catalog-more';

const FILTER_KEYS = ['categoria', 'talla', 'color', 'precio', 'disponibles'];

/** Los pares de la URL de un estado: los filtros de las casillas marcadas, la búsqueda y el orden. */
export function buildQuery(checked: [string, string][], q: string | null, sort: string): string {
  const params = new URLSearchParams();
  for (const [key, value] of checked)
    if (FILTER_KEYS.includes(key) && value) params.append(key, value);
  if (q) params.set('q', q);
  if (sort) params.set('orden', sort);
  const text = params.toString();
  return text ? `?${text}` : '';
}

interface Pending {
  url: string;
  doc: Document;
}

const state = {
  controller: null as AbortController | null,
  pending: null as Pending | null,
  last: null as (() => void) | null,
  dialogEntry: false,
  viaPop: false,
  ignorePop: false,
  errorHome: null as Comment | null,
};

const $ = <T extends Element>(selector: string, scope: ParentNode = document): T | null =>
  scope.querySelector<T>(selector);
const all = <T extends Element>(selector: string, scope: ParentNode = document): T[] => [
  ...scope.querySelectorAll<T>(selector),
];
const dialog = (): HTMLDialogElement | null => $<HTMLDialogElement>('[data-filter-dialog]');

function checkedPairs(source: HTMLElement | null): [string, string][] {
  const form =
    source?.closest<HTMLFormElement>('[data-filter-form]') ?? $<HTMLFormElement>('#filtros-d');
  if (!form) return [];
  return [...new FormData(form)].filter((e): e is [string, string] => typeof e[1] === 'string');
}

function urlFor(source: HTMLElement | null): string {
  const q = new URLSearchParams(location.search).get('q');
  const sort = $<HTMLSelectElement>('[data-toolbar] select')?.value ?? '';
  return `/catalogo${buildQuery(checkedPairs(source), q, sort)}`;
}

// Pone al día cada opción (conteo, escondida, apagada, marcada) copiando la de la página nueva.
function syncOptions(doc: Document): void {
  for (const form of all<HTMLFormElement>('[data-filter-form]')) {
    const next = doc.getElementById(form.id);
    if (!next) continue;
    for (const item of all<HTMLElement>('[data-opt]', form)) {
      const fresh = $<HTMLElement>(`[data-opt="${CSS.escape(item.dataset.opt ?? '')}"]`, next);
      if (fresh) copyOption(item, fresh);
    }
  }
}

function copyOption(item: HTMLElement, fresh: HTMLElement): void {
  item.hidden = fresh.hidden;
  item.className = fresh.className;
  const input = $<HTMLInputElement>('input', item);
  const freshInput = $<HTMLInputElement>('input', fresh);
  if (input && freshInput) {
    input.checked = freshInput.checked;
    input.disabled = freshInput.disabled;
  }
  const label = $('[data-label]', item);
  const text = $('[data-label]', fresh)?.textContent;
  if (label && text) label.textContent = text;
}

function syncTexts(doc: Document): void {
  for (const selector of ['[data-active-count]', '[data-total-label]', '[data-toolbar-hidden]'])
    all(selector).forEach((el, i) => {
      const fresh = all(selector, doc)[i];
      if (fresh) el.innerHTML = fresh.innerHTML;
    });
  const live = $('[data-live-total]');
  const total = $('[data-results]', doc)?.getAttribute('data-total-text');
  if (live && total) live.textContent = total;
}

function swapResults(doc: Document): void {
  const current = $('[data-results]');
  const fresh = $('[data-results]', doc);
  if (!current || !fresh) return;
  current.innerHTML = fresh.innerHTML;
  initCatalogMore();
}

function setError(visible: boolean): void {
  const box = $<HTMLElement>('[data-live-error]');
  if (box) box.hidden = !visible;
}

async function fetchDoc(url: string, signal: AbortSignal): Promise<Document> {
  const response = await fetch(url, { signal, headers: { Accept: 'text/html' } });
  if (!response.ok) throw new Error(String(response.status));
  return new DOMParser().parseFromString(await response.text(), 'text/html');
}

type History = 'push' | 'replace' | 'none';

/** Pide la página con esos filtros y la aplica; `deferResults` deja los resultados para cuando se cierre el panel. */
async function load(url: string, history: History, deferResults: boolean): Promise<void> {
  state.controller?.abort();
  const controller = (state.controller = new AbortController());
  state.last = () => void load(url, history, deferResults);
  $('[data-results]')?.setAttribute('aria-busy', 'true');
  try {
    const doc = await fetchDoc(url, controller.signal);
    setError(false);
    syncOptions(doc);
    syncTexts(doc);
    if (deferResults) state.pending = { url, doc };
    else commit({ url, doc }, history);
  } catch (error) {
    if ((error as Error).name !== 'AbortError') setError(true);
  } finally {
    if (state.controller === controller) $('[data-results]')?.removeAttribute('aria-busy');
  }
}

function commit(page: Pending, history: History): void {
  swapResults(page.doc);
  if (history === 'push') window.history.pushState({ live: true }, '', page.url);
  if (history === 'replace') window.history.replaceState({ live: true }, '', page.url);
  state.pending = null;
}

function onChange(event: Event): void {
  const target = event.target as HTMLElement;
  const isFilter = target.matches('[data-filter-form] input[type="checkbox"]');
  const isSort = target.matches('[data-toolbar] select');
  if (!isFilter && !isSort) return;
  const inDialog = Boolean(target.closest('[data-filter-dialog]')) && Boolean(dialog()?.open);
  void load(urlFor(target), inDialog ? 'none' : 'push', inDialog);
}

function clearAll(): void {
  for (const box of all<HTMLInputElement>('[data-filter-form] input[type="checkbox"]'))
    box.checked = false;
  const inDialog = Boolean(dialog()?.open);
  void load(urlFor(null), inDialog ? 'none' : 'push', inDialog);
}

// ---- Panel del teléfono ----

// Con el panel abierto la página queda inerte: el aviso de error y su botón se llevan adentro mientras dure.
function moveErrorIntoPanel(): void {
  const box = $<HTMLElement>('[data-live-error]');
  const slot = $('[data-form-slot]');
  if (!box || !slot) return;
  state.errorHome = document.createComment('live-error');
  box.before(state.errorHome);
  box.classList.add('mx-4', 'mb-4');
  slot.after(box);
}

function moveErrorBack(): void {
  const box = $<HTMLElement>('[data-live-error]');
  box?.classList.remove('mx-4', 'mb-4');
  if (box) state.errorHome?.replaceWith(box);
  state.errorHome = null;
}

function openPanel(): void {
  const panel = dialog();
  if (!panel || panel.open) return;
  panel.showModal();
  moveErrorIntoPanel();
  window.history.pushState({ dialog: true }, '');
  state.dialogEntry = true;
}

function onPanelClose(): void {
  moveErrorBack();
  const page = state.pending;
  state.pending = null;
  if (page) swapResults(page.doc);
  if (state.viaPop) {
    if (page) window.history.pushState({ live: true }, '', page.url);
  } else if (state.dialogEntry) {
    if (page) window.history.replaceState({ live: true }, '', page.url);
    else {
      state.ignorePop = true;
      window.history.back();
    }
  }
  state.dialogEntry = false;
  state.viaPop = false;
}

function onPop(): void {
  if (state.ignorePop) {
    state.ignorePop = false;
    return;
  }
  const panel = dialog();
  if (panel?.open) {
    state.viaPop = true;
    panel.close();
    return;
  }
  if (location.pathname === '/catalogo')
    void load(location.pathname + location.search, 'none', false);
}

function onClick(event: Event): void {
  const target = event.target as HTMLElement;
  if (target.closest('[data-open-filters]')) openPanel();
  else if (target.closest('[data-close-filters]')) dialog()?.close();
  else if (target.closest('[data-clear-filters]')) {
    event.preventDefault();
    clearAll();
  } else if (target.closest('[data-retry-filters]')) state.last?.();
  else if (!followChip(event, target)) toggleMore(target.closest<HTMLButtonElement>('[data-more]'));
}

// Quitar un filtro desde su chip también se aplica sin recargar (sin JavaScript es un enlace común).
function followChip(event: Event, target: HTMLElement): boolean {
  const link = target.closest<HTMLAnchorElement>('[data-results] [aria-label="Filtros activos"] a');
  if (!link || (event as MouseEvent).ctrlKey || (event as MouseEvent).metaKey) return false;
  event.preventDefault();
  void load(link.getAttribute('href') ?? '/catalogo', 'push', false);
  return true;
}

function toggleMore(button: HTMLButtonElement | null): void {
  const group = button?.closest<HTMLElement>('[data-group]');
  if (!button || !group) return;
  const open = group.toggleAttribute('data-expanded');
  button.setAttribute('aria-expanded', String(open));
  const extra = all('[data-extra]', group).length;
  button.textContent = open ? 'Ver menos' : `Ver más (${String(extra)})`;
}

export function initCatalogFilters(): void {
  const panel = dialog();
  const slot = $('[data-form-slot]');
  const form = $('#filtros-m');
  // El formulario del teléfono, que sin JavaScript vive en un <details>, pasa al panel.
  if (panel && slot && form) slot.append(form);
  document.addEventListener('change', onChange);
  document.addEventListener('click', onClick);
  panel?.addEventListener('close', onPanelClose);
  window.addEventListener('popstate', onPop);
}
