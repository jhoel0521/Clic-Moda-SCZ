import { useEffect, useState } from 'react';
import {
  boardViewSearch,
  isModeKey,
  parseBoardView,
  startColumn,
  type BoardView,
  type ColumnKey,
  type Counts,
} from '../../lib/dispatch';

// Lo que la persona eligió (columna, filtro y búsqueda) y vive en la dirección (D12). Solo abrir un pedido suma una
// página al historial: la dirección se reemplaza, así «atrás» no recorre columnas.

export const URL_DELAY_MS = 300; // la búsqueda llega a la dirección 300 ms después de la última tecla

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

function useViewUrl(view: BoardView): void {
  const q = useDebounced(view.q, URL_DELAY_MS);
  const { column } = view;
  const modes = view.modes.join(',');
  useEffect(() => {
    const search = boardViewSearch({ column, modes: modes.split(',').filter(isModeKey), q });
    if (search === window.location.search.replace(/^\?/, '')) return;
    const { pathname, hash } = window.location;
    window.history.replaceState(window.history.state, '', `${pathname}${search ? `?${search}` : ''}${hash}`);
  }, [column, modes, q]);
}

// La vista del tablero, tomada de la dirección al abrir y escrita en ella al cambiar.
export function useBoardView(initialSearch: string) {
  const [view, setView] = useState(() => parseBoardView(initialSearch));
  useViewUrl(view);
  return { view, setView };
}

// La columna que se ve: la de la dirección o, si no hay, la primera con pedidos al abrir (y esa no cambia sola).
export function useActiveColumn(chosen: ColumnKey | null, ready: boolean, counts: Counts<ColumnKey>) {
  const [start, setStart] = useState<ColumnKey | null>(null);
  if (ready && start === null) setStart(startColumn(chosen, counts));
  return { active: chosen ?? start ?? 'preparar', started: start !== null };
}
