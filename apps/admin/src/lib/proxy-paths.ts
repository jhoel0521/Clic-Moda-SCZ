// Solo estas rutas de la API pueden alcanzarse desde el navegador a través del panel.
const ALLOWED = ['catalog/', 'inventory/', 'auth/me'];
// Los pedidos del personal: la ruta exacta `orders` o cualquier `orders/...` (no `orders-algo`).
const isOrders = (path: string): boolean => path === 'orders' || path.startsWith('orders/');
// La configuración de la tienda es una sola ruta exacta (GET público y PUT del Gerente).
const isSettings = (path: string): boolean => path === 'store-settings';

// Las imágenes viajan sin interpretar: se suben como multipart y se devuelven como bytes.
// Cuenta solo `media` exacto o `media/...` (no cualquier ruta que empiece por "media").
export const isMedia = (path: string): boolean =>
  path === 'media' || path.startsWith('media/') || path.startsWith('public/media/');
export const allowed = (path: string): boolean =>
  isMedia(path) || isSettings(path) || isOrders(path) || ALLOWED.some((prefix) => path.startsWith(prefix));
