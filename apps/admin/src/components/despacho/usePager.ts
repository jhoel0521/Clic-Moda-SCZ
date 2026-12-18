import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { ColumnKey } from '../../lib/dispatch';

// Las tres columnas en el teléfono (D9): una a la vez, con desplazamiento a los lados que se detiene en cada una.

// Por debajo de 1024 px el tablero muestra una columna a la vez.
export const PHONE_QUERY = '(max-width: 1023.98px)';
export const SETTLE_MS = 200; // sin `scroll` este tiempo, el desplazamiento se detuvo

// Falso en el servidor y en la primera pintura: el tablero se arma como en la computadora y, ya en el navegador,
// pasa a una columna si la pantalla es de teléfono.
export function usePhone(): boolean {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(PHONE_QUERY);
    const sync = () => setPhone(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  return phone;
}

// Falso desde el primer `scroll` y verdadero cuando pasan 200 ms sin otro: `inert` se quita con el primero.
export function useSettled(pager: RefObject<HTMLElement | null>): boolean {
  const [settled, setSettled] = useState(true);
  useEffect(() => {
    const node = pager.current;
    if (!node) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      setSettled(false);
      clearTimeout(timer);
      timer = setTimeout(() => setSettled(true), SETTLE_MS);
    };
    node.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      node.removeEventListener('scroll', onScroll);
    };
  }, [pager]);
  return settled;
}

// `inert` se calcula, no se guarda: lo llevan las columnas que no se ven, solo en el teléfono y con el desplazamiento
// detenido. Un elemento `inert` no recibe el foco ni toques.
export const isInert = (phone: boolean, settled: boolean, column: ColumnKey, active: ColumnKey): boolean =>
  phone && settled && column !== active;

const columnEl = (root: HTMLElement, column: ColumnKey): HTMLElement | null =>
  root.querySelector<HTMLElement>(`[data-column="${column}"]`);

// La posición inicial se pone antes de crear el observador: así no se confunde con un deslizamiento.
export function useInitialPosition(
  pager: RefObject<HTMLElement | null>,
  phone: boolean,
  started: boolean,
  active: ColumnKey
) {
  const latest = useRef(active);
  useEffect(() => {
    latest.current = active;
  });
  useLayoutEffect(() => {
    const root = pager.current;
    if (!phone || !started || !root) return;
    root.scrollTo?.({ left: columnEl(root, latest.current)?.offsetLeft ?? 0, behavior: 'auto' });
  }, [pager, phone, started]);
}

// La columna que ocupa más de la mitad del contenedor; nula si ninguna.
export function mostVisible(ratios: ReadonlyMap<ColumnKey, number>): ColumnKey | null {
  let best: ColumnKey | null = null;
  let top = 0.5;
  for (const [column, ratio] of ratios) {
    if (ratio >= top) {
      best = column;
      top = ratio;
    }
  }
  return best;
}

function record(ratios: Map<ColumnKey, number>, entries: IntersectionObserverEntry[]): void {
  for (const entry of entries) {
    const column = (entry.target as HTMLElement).dataset.column as ColumnKey | undefined;
    if (column) ratios.set(column, entry.isIntersecting ? entry.intersectionRatio : 0);
  }
}

// Cuánto de cada columna se ve en el contenedor, según el `IntersectionObserver`.
function useColumnRatios(pager: RefObject<HTMLElement | null>, on: boolean): RefObject<Map<ColumnKey, number>> {
  const ratios = useRef(new Map<ColumnKey, number>());
  useEffect(() => {
    const root = pager.current;
    if (!on || !root || typeof IntersectionObserver === 'undefined') return;
    const options = { root, threshold: [0, 0.5, 1] };
    const observer = new IntersectionObserver((entries) => record(ratios.current, entries), options);
    root.querySelectorAll('[data-column]').forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [pager, on]);
  return ratios;
}

// Marca la pestaña de la columna que quedó a la vista cuando el desplazamiento se detiene.
export function useSnapSync(
  pager: RefObject<HTMLElement | null>,
  on: boolean,
  settled: boolean,
  active: ColumnKey,
  onActive: (column: ColumnKey) => void
) {
  const ratios = useColumnRatios(pager, on);
  const wasSettled = useRef(settled);
  useEffect(() => {
    const was = wasSettled.current;
    wasSettled.current = settled;
    if (!on || !settled || was) return;
    const column = mostVisible(ratios.current);
    if (column && column !== active) onActive(column);
  }, [settled, on, active, onActive, ratios]);
}
