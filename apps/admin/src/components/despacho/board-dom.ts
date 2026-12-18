import { cardsOf, columnOf, isTerminalReady, type ColumnKey, type DispatchItem } from '../../lib/dispatch';
import { nextCardAfter } from './board-state';

// Lo que el tablero busca en la página por su id: las tarjetas, sus enlaces y los títulos de las columnas.
export const cardDomId = (id: string): string => `card-${id}`;
export const cardLinkId = (id: string): string => `card-link-${id}`;
export const columnTitleId = (column: ColumnKey): string => `column-title-${column}`;
export const TERMINAL_GROUP_ATTR = 'data-terminal-group';

// El foco estaba en la tarjeta que sale (o en ningún lado: en el teléfono tocar un botón no lo enfoca).
function focusWasThere(item: DispatchItem): boolean {
  const active = document.activeElement;
  if (!active || active === document.body) return true;
  const holder = document.getElementById(cardDomId(item.id)) ?? document.querySelector(`[${TERMINAL_GROUP_ATTR}]`);
  return holder?.contains(active) ?? false;
}

// Cuando una tarjeta sale, el foco pasa a la que sigue en su columna o, si no hay otra, al título de la columna
// (D10). Va antes de que empiecen los 500 ms en que la columna ignora los toques.
export function moveFocusAfter(visible: readonly DispatchItem[], item: DispatchItem): void {
  if (!focusWasThere(item)) return;
  const column = columnOf(item);
  const next = isTerminalReady(item) ? null : nextCardAfter(cardsOf(visible, column), item.id);
  const target = document.getElementById(next ? cardLinkId(next.id) : columnTitleId(column));
  target?.focus({ preventScroll: true });
}
