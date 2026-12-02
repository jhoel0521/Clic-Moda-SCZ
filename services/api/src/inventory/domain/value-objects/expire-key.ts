// La clave de idempotencia de `EXPIRE` se arma y se lee solo aquí (D2 «Claves de idempotencia»): la
// usan el barrido, el manejador de `EXPIRE` y `failed()`. La generación 0 no lleva sufijo.
const EXPIRE_KEY_FORMAT =
  /^EXPIRE:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):(\d+)(?::(\d+))?$/i;

export function expireKey(reservationId: string, dueAt: Date, generation: number): string {
  const base = `EXPIRE:${reservationId}:${dueAt.getTime()}`;
  return generation > 0 ? `${base}:${generation}` : base;
}

export interface ParsedExpireKey {
  reservationId: string;
  dueAtMs: number;
  generation: number;
}

export function parseExpireKey(key: string): ParsedExpireKey | null {
  const match = EXPIRE_KEY_FORMAT.exec(key);
  if (!match) return null;
  return {
    reservationId: match[1]!,
    dueAtMs: Number(match[2]),
    generation: match[3] === undefined ? 0 : Number(match[3]),
  };
}
