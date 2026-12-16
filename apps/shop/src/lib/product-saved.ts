import { AccountUnavailableError, isSaved, type AccountCallContext } from './account-api';
import { ACCOUNT_COOKIE } from './account-cookies';
import { productPath } from './inquiry';

interface Jar {
  delete(name: string, options: object): void;
}

// ¿Está el producto en su lista? Un 401 borra la sesión; si la API no responde, se ofrece «Guardar».
export async function loadSaved(ctx: AccountCallContext, slug: string, jar: Jar): Promise<boolean> {
  try {
    const reply = await isSaved(ctx, slug);
    if (reply.status === 401) jar.delete(ACCOUNT_COOKIE, { path: '/' });
    return reply.status === 200 && reply.body?.saved === true;
  } catch (error) {
    if (error instanceof AccountUnavailableError) return false;
    throw error;
  }
}

// El detalle al que vuelve la clienta, con la talla y el color que había elegido.
export function returnPath(slug: string, size: string | null, color: string | null): string {
  const query = new URLSearchParams();
  if (size) query.set('talla', size);
  if (color) query.set('color', color);
  const text = query.toString();
  return text ? `${productPath(slug)}?${text}` : productPath(slug);
}
