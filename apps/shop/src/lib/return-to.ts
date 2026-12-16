// Destino al que vuelve la clienta después de entrar. Solo valen rutas de la propia tienda.
export const ACCOUNT_HOME = '/cuenta';

const hasControl = (text: string): boolean =>
  [...text].some((char) => {
    const code = char.charCodeAt(0);
    return code <= 0x20 || code === 0x7f;
  });

// `raw` vale si empieza con una sola `/` y no trae `\`, controles ni espacios en ninguna posición.
export function safeReturn(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return ACCOUNT_HOME;
  if (raw.includes('\\') || hasControl(raw)) return ACCOUNT_HOME;
  return raw;
}

// `<base>?volver=<destino>` con las `/` a la vista; el resto del destino se codifica.
export function withReturn(base: string, destination: string): string {
  const encoded = encodeURIComponent(destination).replace(/%2F/gi, '/');
  return `${base}?volver=${encoded}`;
}
