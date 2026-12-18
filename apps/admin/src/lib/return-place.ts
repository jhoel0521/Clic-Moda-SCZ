import type { Order } from './orders';

// Volver al mismo lugar (D12). El panel no guarda sus pantallas (`no-store`): el navegador no recuerda la
// posición al volver. Aquí se guarda la altura de la lista, o de cada columna, y el destino del enlace de arriba.

const PREFIX = 'place:';

// Alturas guardadas por nombre: `lista`, o una columna del tablero.
type Heights = Record<string, number>;

// `sessionStorage` puede faltar o negarse (navegación privada): sin él, nada se guarda y nada falla.
function store(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

// La llave es la ruta con sus filtros, sin la búsqueda (puede llevar un nombre o un teléfono). `omit` quita
// además lo que no cambia de lugar, como la columna del tablero. Los parámetros van ordenados: el mismo lugar
// escrito en otro orden es la misma llave.
export function placeKey(pathname: string, search: string, omit: readonly string[] = []): string {
  const params = new URLSearchParams(search);
  for (const name of ['q', ...omit]) params.delete(name);
  params.sort();
  const rest = params.toString();
  return rest ? `${pathname}?${rest}` : pathname;
}

function readHeights(key: string): Heights {
  try {
    const parsed: unknown = JSON.parse(store()?.getItem(PREFIX + key) ?? '{}');
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Heights) : {};
  } catch {
    return {};
  }
}

// Guarda la altura de `name` en ese lugar; las demás alturas del lugar se conservan.
export function savePlace(key: string, name: string, height: number): void {
  if (!Number.isFinite(height) || height < 0) return;
  try {
    store()?.setItem(PREFIX + key, JSON.stringify({ ...readHeights(key), [name]: Math.round(height) }));
  } catch {
    // Sin lugar para guardar: volver al principio de la lista es lo peor que pasa.
  }
}

// La altura guardada, sin pasar de `max` (lo que mide la lista al volver: puede tener menos filas); nula si no hay.
export function readPlace(key: string, name: string, max: number): number | null {
  const height = readHeights(key)[name];
  if (typeof height !== 'number' || !Number.isFinite(height)) return null;
  return Math.max(0, Math.min(height, max));
}

// Al cerrar la sesión y con un 401: nada de lo guardado debe sobrevivir a quien se fue.
export function clearPlaces(): void {
  try {
    const storage = store();
    if (!storage) return;
    const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
    for (const key of keys) if (key?.startsWith(PREFIX)) storage.removeItem(key);
  } catch {
    // Sin acceso al almacenamiento tampoco hay nada que borrar.
  }
}

// ---------------------------------------------------------------------------------------------------------
// El enlace de arriba de la página de un pedido

export interface BackLink {
  href: string;
  label: string; // «‹ Despacho», «‹ Pedidos», «‹ Clientas» o «‹ Casos»
  // Tocarlo vuelve una página en el historial (`history.back()`) en vez de abrir otra: así «atrás» no regresa al pedido.
  useHistory: boolean;
}

const SCREENS: Record<string, string> = {
  '/despacho': '‹ Despacho',
  '/pedidos': '‹ Pedidos',
  '/clientas': '‹ Clientas',
  '/casos': '‹ Casos',
};

export const DEFAULT_BACK: BackLink = { href: '/pedidos', label: '‹ Pedidos', useHistory: false };

const OPEN_STEPS: readonly string[] = ['PENDING', 'PREPARED', 'SENT'];

// De dónde se abrió el pedido: la ruta y la consulta de `document.referrer`, si es del mismo origen y es una de
// las cuatro pantallas. Nulo si no (un enlace de fuera, o de otra pantalla). Con `historyLength` 1 (una pestaña
// nueva) no hay página anterior: el enlace abre la pantalla en vez de volver.
export function backLinkFrom(referrer: string, origin: string, historyLength: number): BackLink | null {
  try {
    const url = new URL(referrer);
    const path = url.pathname.length > 1 ? url.pathname.replace(/\/$/, '') : url.pathname;
    const label = SCREENS[path];
    if (url.origin !== origin || !Object.hasOwn(SCREENS, path) || !label) return null;
    return { href: `${path}${url.search}`, label, useHistory: historyLength > 1 };
  } catch {
    return null;
  }
}

// Sin `referrer`: «Despacho» para un pedido pagado por entregar y «Pedidos» para los demás.
export function fallbackBack(order: Pick<Order, 'status' | 'deliveryStatus'>): BackLink {
  const open = order.status === 'PAID' && OPEN_STEPS.includes(order.deliveryStatus);
  return open ? { href: '/despacho', label: '‹ Despacho', useHistory: false } : DEFAULT_BACK;
}

// El destino que corresponde: el de `referrer` si sirve y, si no, el de respaldo.
export function backLinkOf(
  order: Pick<Order, 'status' | 'deliveryStatus'>,
  referrer: string,
  origin: string,
  historyLength: number
): BackLink {
  return backLinkFrom(referrer, origin, historyLength) ?? fallbackBack(order);
}

// Al tocar el enlace: si vuelve por el historial, no abre una página nueva.
export function followBack(
  link: BackLink,
  event: { preventDefault(): void },
  win: { history: Pick<History, 'back'> } = window
): void {
  if (!link.useHistory) return;
  event.preventDefault();
  win.history.back();
}
