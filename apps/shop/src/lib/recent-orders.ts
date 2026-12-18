// Los pedidos que recuerda el navegador (D10): `<id>~<segundos>` por pedido, separados por punto, el más
// nuevo primero. Los segundos son los de Unix (UTC) del momento en que la tienda recibió el pedido.
export const RECENT_COOKIE = 'ultimo_pedido';
export const RECENT_MAX = 20;
export const RECENT_DAYS = 30;
// La cookie dura 30 días desde el último pedido; cada pedido cuenta sus propios 30 días al leerla.
export const RECENT_MAX_AGE = RECENT_DAYS * 86_400;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Entry {
  id: string;
  at: number;
}

const toSeconds = (now: number): number => Math.floor(now / 1000);

// Un id sin fecha (cookie de antes) toma la de ahora; lo que no es un uuid o trae una fecha rota, se descarta.
function parseEntry(part: string, nowSec: number): Entry | null {
  const [id = '', stamp] = part.split('~');
  if (!UUID.test(id)) return null;
  if (stamp === undefined) return { id, at: nowSec };
  if (!/^\d{1,12}$/.test(stamp)) return null;
  return { id, at: Math.min(Number(stamp), nowSec) };
}

// Los vigentes, sin repetir (gana el primero) y como mucho 20.
function entriesOf(value: string | undefined | null, now: number): Entry[] {
  const nowSec = toSeconds(now);
  const seen = new Set<string>();
  const kept: Entry[] = [];
  for (const part of (value ?? '').split('.')) {
    const entry = parseEntry(part, nowSec);
    if (!entry || seen.has(entry.id) || nowSec - entry.at > RECENT_MAX_AGE) continue;
    seen.add(entry.id);
    kept.push(entry);
  }
  return kept.slice(0, RECENT_MAX);
}

const serialize = (entries: readonly Entry[]): string =>
  entries.map(({ id, at }) => `${id}~${String(at)}`).join('.');

// Los ids vigentes, el más nuevo primero. Un texto roto da una lista vacía.
export function readRecent(value: string | undefined | null, now: number): string[] {
  return entriesOf(value, now).map((entry) => entry.id);
}

// El valor nuevo de la cookie. Un id que ya estaba queda en su lugar y con su fecha.
export function addRecent(value: string | undefined | null, id: string, now: number): string {
  const entries = entriesOf(value, now);
  if (entries.some((entry) => entry.id === id)) return serialize(entries);
  return serialize([{ id, at: toSeconds(now) }, ...entries].slice(0, RECENT_MAX));
}
