import { useEffect, useLayoutEffect, type RefObject } from 'react';
import { placeKey, readPlace, savePlace } from '../../lib/return-place';

// Volver al mismo lugar (D12): la altura de cada columna, y la de la página en la computadora, se guardan por
// dirección (sin la columna ni la búsqueda). Al volver se lee primero el tablero y recién entonces se recupera.

export const SAVE_MS = 150;
const PAGE = 'page';

// La llave es la ruta con su filtro: ni la columna (se desliza) ni la búsqueda (puede llevar un nombre) entran.
const keyNow = (): string => placeKey(window.location.pathname, window.location.search, ['columna']);

const columnsIn = (root: HTMLElement): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>('[data-column]'));

function restore(root: HTMLElement): void {
  const key = keyNow();
  for (const element of columnsIn(root)) {
    const max = element.scrollHeight - element.clientHeight;
    const height = readPlace(key, element.dataset.column ?? '', max);
    if (height !== null) element.scrollTop = height;
  }
  const page = readPlace(key, PAGE, document.documentElement.scrollHeight - window.innerHeight);
  if (page !== null) window.scrollTo(0, page);
}

function save(root: HTMLElement): void {
  const key = keyNow();
  for (const element of columnsIn(root)) savePlace(key, element.dataset.column ?? '', element.scrollTop);
  savePlace(key, PAGE, window.scrollY);
}

// Guarda con un pequeño retraso mientras se desplaza, y al salir de la página.
function watchScroll(root: HTMLElement): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(() => save(root), SAVE_MS);
  };
  const now = () => save(root);
  root.addEventListener('scroll', later, true);
  window.addEventListener('scroll', later, { passive: true });
  window.addEventListener('pagehide', now);
  return () => {
    clearTimeout(timer);
    root.removeEventListener('scroll', later, true);
    window.removeEventListener('scroll', later);
    window.removeEventListener('pagehide', now);
  };
}

// `ready`: ya hay datos y las columnas tienen su alto. Se recupera una sola vez: `restored` vive en quien monta el
// tablero, para que no se repita si las columnas se quitan y se vuelven a poner (una búsqueda sin resultados).
export function usePlaces(root: RefObject<HTMLElement | null>, ready: boolean, restored: RefObject<boolean>): void {
  useLayoutEffect(() => {
    if (!ready || restored.current || !root.current) return;
    restored.current = true;
    restore(root.current);
  }, [ready, root, restored]);
  useEffect(() => {
    const node = root.current;
    return node ? watchScroll(node) : undefined;
  }, [root, ready]);
}
