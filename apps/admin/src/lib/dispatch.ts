import { laPazTime } from './customer-accounts';
import { MODE_TEXT, pickupText, problemLine } from './delivery-steps';
import type { DeliveryMode, DeliveryStatus, OrderPhoto, OrderProblem } from './orders';

// El tablero de «Despacho»: lo que responde `GET /orders/dispatch` y lo que el panel calcula sin pedir nada
// a la API (columnas, filtro, búsqueda, cantidades, avisos y horas). Todo es puro (D4, D8, D9, D10).

export type DispatchAlert = 'PROBLEM' | 'PICKUP_MISSED' | 'NOT_CONFIRMED';

// Los tres pasos que el tablero muestra; un pedido entregado o cerrado ya no está en él.
export type OpenStatus = Extract<DeliveryStatus, 'PENDING' | 'PREPARED' | 'SENT'>;

export interface DispatchContact {
  name: string | null;
  phone: string;
  recipientName: string | null;
  city: string | null;
}

export interface DispatchLine {
  productName: string;
  size: string | null;
  color: string | null;
  sku: string;
  units: number;
  photo: OrderPhoto | null;
  location: string | null; // estante, o nulo si la variante no tiene
}

export interface DispatchItem {
  id: string;
  code: string;
  deliveryMode: DeliveryMode;
  deliveryStatus: OpenStatus;
  paidAt: string;
  preparedAt: string | null;
  sentAt: string | null;
  pickupAt: string | null;
  note: string | null;
  problem: OrderProblem | null;
  missing: 'ADDRESS' | null;
  alert: DispatchAlert | null;
  contact: DispatchContact;
  lines: DispatchLine[];
}

export interface DispatchBoard {
  serverNow: string;
  items: DispatchItem[];
  truncated: boolean;
  deliveredToday: number;
}

// ---------------------------------------------------------------------------------------------------------
// Columnas

export type ColumnKey = 'preparar' | 'listos' | 'camino';

export interface ColumnDef {
  key: ColumnKey; // el valor de `?columna=`
  status: OpenStatus;
  title: string; // título de la columna
  tab: string; // rótulo de la pestaña del teléfono
  empty: string; // lo que dice la columna vacía
}

const PREPARE_COLUMN: ColumnDef = {
  key: 'preparar',
  status: 'PENDING',
  title: 'Por preparar',
  tab: 'Preparar',
  empty: 'Todo preparado',
};

export const COLUMNS: readonly ColumnDef[] = [
  PREPARE_COLUMN,
  { key: 'listos', status: 'PREPARED', title: 'Listos', tab: 'Listos', empty: 'Nada listo por ahora' },
  { key: 'camino', status: 'SENT', title: 'En camino', tab: 'En camino', empty: 'Nada en camino' },
];

export const columnDef = (key: ColumnKey): ColumnDef => COLUMNS.find((column) => column.key === key) ?? PREPARE_COLUMN;

export const columnOf = (item: Pick<DispatchItem, 'deliveryStatus'>): ColumnKey =>
  COLUMNS.find((column) => column.status === item.deliveryStatus)?.key ?? 'preparar';

export const isColumnKey = (value: string | null): value is ColumnKey => COLUMNS.some((column) => column.key === value);

export type Counts<K extends string> = Record<K, number>;

const emptyCounts = <K extends string>(keys: readonly K[]): Counts<K> =>
  Object.fromEntries(keys.map((key) => [key, 0])) as Counts<K>;

const COLUMN_KEYS = COLUMNS.map((column) => column.key);

// Cuántos pedidos hay en cada columna (el grupo de terminal cuenta: es parte de «Listos»).
export function columnCounts(items: readonly DispatchItem[]): Counts<ColumnKey> {
  const counts = emptyCounts(COLUMN_KEYS);
  for (const item of items) counts[columnOf(item)] += 1;
  return counts;
}

// La columna en que abre el tablero: la de la dirección o, si no hay, la primera con pedidos (y si ninguna, la primera).
export function startColumn(wanted: ColumnKey | null, counts: Counts<ColumnKey>): ColumnKey {
  if (wanted) return wanted;
  return COLUMN_KEYS.find((key) => counts[key] > 0) ?? 'preparar';
}

// Los pedidos de terminal listos no salen como tarjetas: salen juntos por el grupo «Terminal».
export const isTerminalReady = (item: Pick<DispatchItem, 'deliveryMode' | 'deliveryStatus'>): boolean =>
  item.deliveryMode === 'TERMINAL' && item.deliveryStatus === 'PREPARED';

// Las tarjetas de una columna, en el orden recibido.
export function cardsOf(items: readonly DispatchItem[], column: ColumnKey): DispatchItem[] {
  return items.filter((item) => columnOf(item) === column && !isTerminalReady(item));
}

// ---------------------------------------------------------------------------------------------------------
// Filtro por modalidad

export type ModeKey = 'recojo' | 'yango' | 'terminal'; // el valor de `?filtro=`

export const MODE_FILTERS: readonly { key: ModeKey; mode: DeliveryMode; label: string }[] = [
  { key: 'recojo', mode: 'PICKUP', label: MODE_TEXT.PICKUP },
  { key: 'yango', mode: 'DELIVERY', label: MODE_TEXT.DELIVERY },
  { key: 'terminal', mode: 'TERMINAL', label: MODE_TEXT.TERMINAL },
];

const MODE_KEYS = MODE_FILTERS.map((filter) => filter.key);

export const isModeKey = (value: string): value is ModeKey => MODE_KEYS.some((key) => key === value);

// Ningún filtro marcado es «todas».
export const matchesModes = (item: Pick<DispatchItem, 'deliveryMode'>, modes: readonly ModeKey[]): boolean =>
  modes.length === 0 || MODE_FILTERS.some((f) => modes.includes(f.key) && f.mode === item.deliveryMode);

// ---------------------------------------------------------------------------------------------------------
// Búsqueda: sin mayúsculas ni tildes, por código, nombre, teléfono, producto, SKU o ciudad

export const foldText = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

function searchFields(item: DispatchItem): string[] {
  const { contact } = item;
  const own = [item.code, contact.name, contact.recipientName, contact.phone, contact.city];
  const lines = item.lines.flatMap((line) => [line.productName, line.sku]);
  return [...own, ...lines].flatMap((value) => (value ? [foldText(value)] : []));
}

// Cada palabra de la búsqueda tiene que estar en algún dato del pedido. Sin búsqueda, todos coinciden.
export function matchesSearch(item: DispatchItem, query: string): boolean {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const fields = searchFields(item);
  return words.every((word) => fields.some((field) => field.includes(word)));
}

// ---------------------------------------------------------------------------------------------------------
// La vista: lo que la persona eligió y vive en la dirección (`?columna=&filtro=&q=`)

export interface BoardView {
  column: ColumnKey | null; // nulo: no eligió columna
  modes: ModeKey[];
  q: string;
}

const MAX_QUERY = 60;

export function parseBoardView(search: string): BoardView {
  const params = new URLSearchParams(search);
  const column = params.get('columna');
  const modes = (params.get('filtro') ?? '').split(',').filter(isModeKey);
  return {
    column: isColumnKey(column) ? column : null,
    modes: MODE_KEYS.filter((key) => modes.includes(key)),
    q: (params.get('q') ?? '').slice(0, MAX_QUERY),
  };
}

// Sin el `?`; vacío si no hay nada elegido.
export function boardViewSearch(view: BoardView): string {
  const params = new URLSearchParams();
  if (view.column) params.set('columna', view.column);
  if (view.modes.length > 0) params.set('filtro', MODE_KEYS.filter((key) => view.modes.includes(key)).join(','));
  if (view.q.trim()) params.set('q', view.q.trim());
  return params.toString();
}

export interface BoardFilter {
  modes: readonly ModeKey[];
  q: string;
  attention: boolean; // la franja: solo los pedidos con aviso
}

export const needsAttention = (item: Pick<DispatchItem, 'alert'>): boolean => item.alert !== null;

// Lo que se ve: pasa el filtro de modalidad, la búsqueda y, si se tocó la franja, tiene aviso.
export function visibleItems(items: readonly DispatchItem[], filter: BoardFilter): DispatchItem[] {
  return items.filter(
    (item) =>
      matchesModes(item, filter.modes) && matchesSearch(item, filter.q) && (!filter.attention || needsAttention(item))
  );
}

// Cuántos hay de cada modalidad entre los que pasan la búsqueda (el filtro no cuenta, para que marcar una
// casilla no vacíe el número de las otras) y, si se tocó la franja, tienen aviso.
export function modeCounts(
  items: readonly DispatchItem[],
  filter: Pick<BoardFilter, 'q' | 'attention'>
): Counts<ModeKey> {
  const counts = emptyCounts(MODE_KEYS);
  const seen = visibleItems(items, { modes: [], ...filter });
  for (const item of seen) {
    const found = MODE_FILTERS.find((f) => f.mode === item.deliveryMode);
    if (found) counts[found.key] += 1;
  }
  return counts;
}

// La franja cuenta los pedidos con aviso entre los que pasan el filtro y la búsqueda.
export const attentionCount = (items: readonly DispatchItem[], filter: Pick<BoardFilter, 'modes' | 'q'>): number =>
  visibleItems(items, { ...filter, attention: true }).length;

export const attentionText = (count: number): string =>
  count === 1 ? '1 necesita atención' : `${count} necesitan atención`;

// ---------------------------------------------------------------------------------------------------------
// Avisos y textos de la tarjeta

// El motivo del aviso en palabras, para su propia línea; nulo si no hay aviso.
export function alertText(item: Pick<DispatchItem, 'alert' | 'problem' | 'deliveryStatus'>): string | null {
  if (item.alert === 'PROBLEM') return item.problem ? problemLine(item.problem) : 'Tiene un problema abierto';
  if (item.alert === 'PICKUP_MISSED') {
    return item.deliveryStatus === 'PENDING' ? 'Pasó su cita y no está listo' : 'No vino a su cita';
  }
  return item.alert === 'NOT_CONFIRMED' ? '¿Ya llegó? Pregúntale por el chat' : null;
}

export const MISSING_ADDRESS_CARD = 'Falta la dirección';

// La línea de motivo de la tarjeta: el aviso, o «Falta la dirección»; nula si no hay ninguno.
export function cardReason(
  item: Pick<DispatchItem, 'alert' | 'problem' | 'deliveryStatus' | 'missing'>
): string | null {
  return alertText(item) ?? (item.missing === 'ADDRESS' ? MISSING_ADDRESS_CARD : null);
}

// El rótulo de la esquina de la tarjeta: la cita de un recojo («Hoy 15:00», «Sin cita»), «Yango» o «Terminal».
export function cardTag(item: Pick<DispatchItem, 'deliveryMode' | 'pickupAt'>, now: number): string {
  return item.deliveryMode === 'PICKUP' ? pickupText(item.pickupAt, now) : MODE_TEXT[item.deliveryMode];
}

// «hace un momento», «hace 12 min», «hace 3 h», «hace 2 d».
export function elapsedText(iso: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return 'hace un momento';
  if (minutes < 60) return `hace ${minutes} min`;
  return minutes < 1440 ? `hace ${Math.floor(minutes / 60)} h` : `hace ${Math.floor(minutes / 1440)} d`;
}

// «Salió hace 3 h»; nulo si el pedido no salió.
export const sentAgoText = (item: Pick<DispatchItem, 'sentAt'>, now: number): string | null =>
  item.sentAt ? `Salió ${elapsedText(item.sentAt, now)}` : null;

// ---------------------------------------------------------------------------------------------------------
// Horas: salen del reloj del servidor, no del teléfono

export interface Reading {
  serverNow: string; // la hora del servidor al responder
  readAt: number; // la hora de este navegador (ms) al recibir la respuesta
}

// La hora del servidor ahora: la de la lectura más lo que pasó desde que llegó. `local` es la hora actual de este
// navegador, con el mismo reloj que `readAt`.
export const serverTime = (reading: Reading, local: number): number =>
  new Date(reading.serverNow).getTime() + (local - reading.readAt);

// «Sin conexión. Datos de las 15:00», con la hora de la última lectura que sí llegó.
export const offlineText = (serverNow: string): string => `Sin conexión. Datos de las ${laPazTime(serverNow)}`;

// ---------------------------------------------------------------------------------------------------------
// El grupo de terminal

// Quienes se pueden llevar: sin problema abierto y sin desmarcar. Las casillas guardan los desmarcados, así que un
// pedido nuevo entra marcado.
export function terminalBatch(items: readonly DispatchItem[], unchecked: ReadonlySet<string>): DispatchItem[] {
  return items.filter((item) => isTerminalReady(item) && !item.problem && !unchecked.has(item.id));
}

export function terminalButtonText(count: number): string {
  if (count === 0) return 'Llevar';
  return count === 1 ? 'Llevar 1' : `Llevar los ${count}`;
}

// El mensaje de un lote: «2 pedidos salieron» o, si alguno no salió, «2 de 3 pedidos salieron».
export function sentGroupMessage(done: number, total: number): string {
  if (done < total) return `${done} de ${total} pedidos salieron`;
  return done === 1 ? '1 pedido salió' : `${done} pedidos salieron`;
}

// Al deshacer: «3 pedidos volvieron a Listos» o «2 de 3 volvieron a Listos. A-0004 no volvió» (con varios, «no volvieron»).
export function undoGroupMessage(back: number, total: number, stayed: readonly string[]): string {
  if (back === total) return back === 1 ? '1 pedido volvió a Listos' : `${back} pedidos volvieron a Listos`;
  const first = `${back} de ${total} volvieron a Listos`;
  if (stayed.length === 0) return first;
  return `${first}. ${stayed.join(', ')} ${stayed.length === 1 ? 'no volvió' : 'no volvieron'}`;
}

// ---------------------------------------------------------------------------------------------------------
// Las tarjetas guardan su lugar (D10)

// Una lectura de fondo: cada tarjeta se actualiza donde estaba, las nuevas van al final y las que ya no están se quitan.
export function keepPlace<T extends { id: string }>(previous: readonly T[], fresh: readonly T[]): T[] {
  const byId = new Map(fresh.map((item) => [item.id, item]));
  const known = new Set(previous.map((item) => item.id));
  const kept = previous.flatMap((item) => byId.get(item.id) ?? []);
  return [...kept, ...fresh.filter((item) => !known.has(item.id))];
}

// Tras un paso, la tarjeta entra al final de su columna nueva.
export const moveToEnd = <T extends { id: string }>(list: readonly T[], item: T): T[] => [
  ...list.filter((other) => other.id !== item.id),
  item,
];

// El id de la tarjeta que tiene encima, o nulo si es la primera.
export function cardAbove(list: readonly { id: string }[], id: string): string | null {
  const index = list.findIndex((item) => item.id === id);
  return index > 0 ? (list[index - 1]?.id ?? null) : null;
}

// «Deshacer» la devuelve a su lugar: debajo de la que tenía encima, primera si no tenía ninguna, o al final si esa
// tarjeta ya no está.
export function placeBack<T extends { id: string }>(list: readonly T[], item: T, aboveId: string | null): T[] {
  const rest = list.filter((other) => other.id !== item.id);
  if (aboveId === null) return [item, ...rest];
  const at = rest.findIndex((other) => other.id === aboveId);
  return at < 0 ? [...rest, item] : [...rest.slice(0, at + 1), item, ...rest.slice(at + 1)];
}

// ---------------------------------------------------------------------------------------------------------
// Columnas vacías y búsquedas sin resultado

// `none`: no hay ningún pedido por entregar. `no-results`: los hay, pero el filtro o la búsqueda no deja ver ninguno
// (el tablero ofrece «Quitar filtros» y «Buscar en todos los pedidos»). `column`: solo esa columna está vacía.
export type EmptyKind = 'none' | 'no-results' | 'column';

export interface EmptyColumn {
  kind: EmptyKind;
  title: string;
  // Si hay otra columna a la que ir: su clave y el rótulo del botón.
  go: { column: ColumnKey; label: string } | null;
}

export const NOTHING_OPEN = 'No hay pedidos por entregar';

const sumOf = (counts: Counts<ColumnKey>): number => COLUMN_KEYS.reduce((sum, key) => sum + counts[key], 0);

// Lo que dice una columna sin pedidos. `counts` son los de lo que se ve; `openTotal`, los pedidos abiertos sin
// filtro ni búsqueda (los de `columnCounts(items)`). «Todo preparado» ofrece «Ver listos» si los hay.
export function emptyColumn(column: ColumnKey, counts: Counts<ColumnKey>, openTotal: number): EmptyColumn {
  if (openTotal === 0) return { kind: 'none', title: NOTHING_OPEN, go: null };
  if (sumOf(counts) === 0) return { kind: 'no-results', title: NO_RESULTS, go: null };
  const go = column === 'preparar' && counts.listos > 0 ? { column: 'listos' as const, label: 'Ver listos' } : null;
  return { kind: 'column', title: columnDef(column).empty, go };
}

export const NO_RESULTS = 'Ningún pedido por entregar coincide';
export const CLEAR_FILTERS = 'Quitar filtros';
export const SEARCH_ALL = 'Buscar en todos los pedidos';

// Cuando la columna que se ve no tiene resultados y otra sí: en cuál están y cómo ir.
export interface ElsewhereMatch {
  column: ColumnKey;
  text: string;
  label: string;
}

export function matchElsewhere(column: ColumnKey, counts: Counts<ColumnKey>): ElsewhereMatch | null {
  const other = COLUMN_KEYS.find((key) => key !== column && counts[key] > 0);
  if (!other) return null;
  const title = columnDef(other).title;
  return { column: other, text: `Hay resultados en ${title}`, label: `Ir a ${title}` };
}

// ---------------------------------------------------------------------------------------------------------
// Enlaces y textos fijos

export const orderHref = (id: string): string => `/pedidos/${id}`;
export const ORDERS_OPEN_HREF = '/pedidos?grupo=pagados&entrega=por-entregar';
export const ORDERS_CLOSED_HREF = '/pedidos?grupo=pagados&entrega=entregados';
export const ordersSearchHref = (q: string): string => `/pedidos?${new URLSearchParams({ q: q.trim() }).toString()}`;

export const deliveredTodayText = (count: number): string => `Entregados hoy ${count}`;

export const DISPATCH_TEXT = {
  truncated: 'Hay más de 300 pedidos sin entregar. Se ven los más recientes; los más antiguos están en Pedidos',
  truncatedLink: 'Ver en Pedidos',
  saving: 'Guardando…',
  saveFailed: 'No se pudo guardar. Revisa la conexión',
  retry: 'Reintentar',
  undo: 'Deshacer',
  problemOpen: 'Tiene un problema abierto',
  loadFailed: 'No se pudo leer el tablero. Revisa la conexión',
  searchLabel: 'Buscar pedidos',
  seeOrder: 'Ver',
} as const;
