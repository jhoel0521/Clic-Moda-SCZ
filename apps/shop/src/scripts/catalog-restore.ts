// Volver al catálogo (shop-storefront-v2, «Back from a product»): si el navegador no guardó la página (lo normal
// en teléfonos con poca memoria), la dirección es la de la última página cargada y el servidor solo pinta esa.
// Aquí se repone lo que había arriba y el scroll, con lo que se anotó en el historial al salir.
import {
  earlierPages,
  fetchChunk,
  pageFromHref,
  pageUrlFor,
  readSaved,
  stampView,
  type SavedView,
} from './catalog-more';

const blocksOf = (doc: Document): Element[] => [
  ...doc.querySelectorAll('[data-catalog-list] > li'),
];

// «Ver modelos anteriores» apunta a la página de antes de lo que ya se repuso, o desaparece si ya está la 1.
function fixEarlierLink(from: number): void {
  const link = document.querySelector('[data-earlier]');
  if (from <= 1) link?.remove();
  else link?.setAttribute('href', pageUrlFor(location.href, from - 1));
}

async function prependEarlier(list: Element, saved: SavedView): Promise<void> {
  const pages = earlierPages(saved.from, pageFromHref(location.href));
  const docs = await Promise.all(
    pages.map((page) => fetchChunk(pageUrlFor(location.href, page, true)).catch(() => null))
  );
  if (docs.length === 0 || docs.some((doc) => !doc)) return;
  list.prepend(...docs.flatMap((doc) => blocksOf(doc as Document)));
  fixEarlierLink(saved.from);
}

async function restore(saved: SavedView): Promise<void> {
  const list = document.querySelector('[data-catalog-list]');
  if (list) await prependEarlier(list, saved);
  window.scrollTo(0, saved.scrollY);
}

// Anota la posición mientras se mueve (con una pausa) y al hacer clic, que es cuando se sale de la página. No se escribe
// el historial en `pagehide` ni en `visibilitychange`: hacerlo con la página ya saliendo la saca de la caché de ida y
// vuelta del navegador (Lighthouse lo informa como «Internal error»).
function trackScroll(): void {
  let timer = 0;
  window.addEventListener(
    'scroll',
    () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(stampView, 150);
    },
    { passive: true }
  );
  document.addEventListener('click', stampView, true);
}

export function initCatalogRestore(): void {
  if (!document.querySelector('[data-catalog-list]')) return;
  history.scrollRestoration = 'manual';
  const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  const returning = entry?.type === 'back_forward' || entry?.type === 'reload';
  const saved = returning ? readSaved(history.state) : null;
  trackScroll();
  if (saved) void restore(saved);
}
