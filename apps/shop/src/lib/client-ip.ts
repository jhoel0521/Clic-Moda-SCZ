// IP de la clienta detrás de un solo proxy: el proxy agrega al final de X-Forwarded-For la IP que le llegó.
// El primer valor lo escribe la clienta y puede ser inventado, por eso se toma el último.
export function clientIp(forwardedFor: string | null, socket: () => string): string | null {
  if (forwardedFor?.trim()) return lastValue(forwardedFor);
  try {
    return socket() || null;
  } catch {
    return null;
  }
}

function lastValue(list: string): string | null {
  const values = list
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  return values.at(-1) ?? null;
}
