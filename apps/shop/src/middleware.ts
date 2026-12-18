import { defineMiddleware } from 'astro:middleware';
import { ACCOUNT_COOKIE, renewAccountCookie, renewsAccountCookie } from './lib/account-cookies';
import { CART_COOKIE, cartPairs, readCart } from './lib/cart';
import { clientIp } from './lib/client-ip';
import { noindexEnabled, withNoindex } from './lib/noindex';
import { REF_COOKIE, resolveRef } from './lib/ref';

// Recuerda el código `ref` del enlace en una cookie de SESIÓN (sin fecha de vencimiento, solo servidor, sin
// datos personales) para que viaje en el mensaje de WhatsApp aunque el visitante navegue a otras páginas.
export const onRequest = defineMiddleware(async (context, next) => {
  const { ref, remember } = resolveRef(context.url, context.cookies.get(REF_COOKIE)?.value);
  if (remember && ref) {
    context.cookies.set(REF_COOKIE, ref, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: context.url.protocol === 'https:',
    });
  }
  context.locals.ref = ref;
  context.locals.clientIp = clientIp(
    context.request.headers.get('x-forwarded-for'),
    () => context.clientAddress
  );
  context.locals.cartCount = cartPairs(readCart(context.cookies.get(CART_COOKIE)?.value));
  // Solo mira si existe la cookie de sesión; no llama a la API.
  context.locals.signedIn = !!context.cookies.get(ACCOUNT_COOKIE)?.value;
  // Renueva ANTES de la página: si ella borra o cambia `cuenta`, gana la página (una sola salida por nombre).
  if (renewsAccountCookie(context.url.pathname)) {
    renewAccountCookie(context.cookies, { secure: context.url.protocol === 'https:' });
  }
  const response = await next();
  // Demo pública: que los buscadores no la muestren (SITE_NOINDEX=1).
  return noindexEnabled() ? withNoindex(response) : response;
});
