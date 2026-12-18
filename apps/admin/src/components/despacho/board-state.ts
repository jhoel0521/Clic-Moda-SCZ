import { cardAction, subjectOfItem } from '../../lib/delivery-steps';
import {
  cardsOf,
  isTerminalReady,
  keepPlace,
  moveToEnd,
  placeBack,
  cardAbove,
  columnOf,
  COLUMNS,
  type ColumnKey,
  type DispatchBoard,
  type DispatchItem,
  type OpenStatus,
  type Reading,
} from '../../lib/dispatch';
import type { DeliveryStatus, Order } from '../../lib/orders';

// Lo que el tablero muestra y cómo cambia. Todo es puro: el gancho solo lo guarda y lo avisa (D10).

export interface BoardState {
  items: DispatchItem[]; // en el orden en que se ven las tarjetas
  fresh: DispatchItem[]; // en el orden de la última lectura (por urgencia), para cuando toca reordenar
  reading: Reading;
  truncated: boolean;
  deliveredToday: number;
}

export type Sort = 'urgency' | 'keep';

// Dónde queda una tarjeta tras un cambio: al final de su columna, debajo de otra, o donde estaba.
export type Place = 'end' | 'stay' | { above: string | null };

export const OPEN_STATUSES: readonly DeliveryStatus[] = ['PENDING', 'PREPARED', 'SENT'];

export const isOpen = (status: DeliveryStatus): status is OpenStatus => OPEN_STATUSES.includes(status);

// Una lectura nueva. La primera, o una que pide orden por urgencia, toma el orden del servidor; las demás
// actualizan cada tarjeta en su lugar, suman las nuevas al final y quitan las que ya no están.
export function applyReading(
  previous: BoardState | null,
  board: DispatchBoard,
  readAt: number,
  sort: Sort
): BoardState {
  const items = previous === null || sort === 'urgency' ? board.items : keepPlace(previous.items, board.items);
  return {
    items,
    fresh: board.items,
    reading: { serverNow: board.serverNow, readAt },
    truncated: board.truncated,
    deliveredToday: board.deliveredToday,
  };
}

// Toma el orden por urgencia de la última lectura (al cambiar de columna o de filtro, o al tocar la franja).
export const resortBoard = (state: BoardState): BoardState => ({ ...state, items: state.fresh });

function changeList(list: DispatchItem[], id: string, patch: Partial<DispatchItem>, place: Place): DispatchItem[] {
  const current = list.find((item) => item.id === id);
  if (!current) return list;
  const next = { ...current, ...patch };
  if (place === 'stay') return list.map((item) => (item.id === id ? next : item));
  return place === 'end' ? moveToEnd(list, next) : placeBack(list, next, place.above);
}

// Cambia una tarjeta (con lo que respondió la API) y la pone donde corresponde.
export function patchItem(state: BoardState, id: string, patch: Partial<DispatchItem>, place: Place): BoardState {
  return {
    ...state,
    items: changeList(state.items, id, patch, place),
    fresh: changeList(state.fresh, id, patch, 'stay'),
  };
}

// Una tarjeta sale del tablero. Si salió entregada, «Entregados hoy» sube.
export function dropItem(state: BoardState, id: string, delivered: boolean): BoardState {
  const keep = (item: DispatchItem) => item.id !== id;
  const known = state.items.some((item) => item.id === id);
  return {
    ...state,
    items: state.items.filter(keep),
    fresh: state.fresh.filter(keep),
    deliveredToday: state.deliveredToday + (known && delivered ? 1 : 0),
  };
}

// «Deshacer» un entregado: la tarjeta vuelve a su lugar y «Entregados hoy» baja.
export function putBack(state: BoardState, item: DispatchItem, aboveId: string | null): BoardState {
  const without = (list: DispatchItem[]) => list.filter((other) => other.id !== item.id);
  const known = state.items.some((other) => other.id === item.id);
  return {
    ...state,
    items: placeBack(without(state.items), item, aboveId),
    fresh: placeBack(without(state.fresh), item, aboveId),
    deliveredToday: Math.max(0, state.deliveredToday - (known ? 0 : 1)),
  };
}

// Lo que el panel toma de la respuesta de un paso: la tarjeta cambia de columna con lo que dijo la API.
export function patchOf(order: Order): Partial<DispatchItem> {
  const patch: Partial<DispatchItem> = {
    deliveryMode: order.deliveryMode,
    preparedAt: order.preparedAt,
    sentAt: order.sentAt,
    pickupAt: order.pickupAt,
    note: order.note,
    problem: order.problem,
    alert: order.problem ? 'PROBLEM' : null,
    missing: order.deliveryMode === 'DELIVERY' && !order.contact.deliveryAddress ? 'ADDRESS' : null,
  };
  return isOpen(order.deliveryStatus) ? { ...patch, deliveryStatus: order.deliveryStatus } : patch;
}

// ---------------------------------------------------------------------------------------------------------
// Qué columnas cambiaron con una lectura (para que ignoren los toques 500 ms)

const actionKey = (item: DispatchItem): string => {
  const action = cardAction(subjectOfItem(item));
  return action ? `${action.kind}:${action.label}` : '-';
};

const signature = (items: readonly DispatchItem[], column: ColumnKey): string =>
  cardsOf(items, column)
    .map((item) => `${item.id}:${actionKey(item)}`)
    .join('|');

// Las columnas cuyas tarjetas, orden o paso ofrecido cambiaron.
export function changedColumns(before: readonly DispatchItem[], after: readonly DispatchItem[]): ColumnKey[] {
  return COLUMNS.map((def) => def.key).filter((key) => signature(before, key) !== signature(after, key));
}

// ---------------------------------------------------------------------------------------------------------
// Dónde estaba una tarjeta al salir

// El id de la tarjeta que tenía encima en su columna (el grupo de terminal tiene su propia fila de pares).
export function aboveOf(items: readonly DispatchItem[], item: DispatchItem): string | null {
  const peers = isTerminalReady(item) ? items.filter(isTerminalReady) : cardsOf(items, columnOf(item));
  return cardAbove(peers, item.id);
}

// La que sigue a `item` en su columna, o nula si es la última.
export function nextCardAfter(cards: readonly DispatchItem[], id: string): DispatchItem | null {
  const index = cards.findIndex((card) => card.id === id);
  return index < 0 ? null : (cards[index + 1] ?? null);
}
