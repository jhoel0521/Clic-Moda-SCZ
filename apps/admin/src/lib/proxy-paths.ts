// Solo estas rutas de la API pueden alcanzarse desde el navegador a través del panel.
const ALLOWED = ['catalog/', 'inventory/', 'auth/me'];
// Los pedidos del personal: la ruta exacta `orders` o cualquier `orders/...` (no `orders-algo`).
const isOrders = (path: string): boolean => path === 'orders' || path.startsWith('orders/');
// Cuentas de clienta: la lista, la cuenta y sus dos acciones, con el id en forma de uuid.
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const ACCOUNTS_ROUTE = new RegExp(`^customer-accounts(/${UUID}(/(reset-links|whatsapp-validation))?)?$`, 'i');
const isAccounts = (path: string): boolean => ACCOUNTS_ROUTE.test(path);
// Chats del canal (D11): la lista, sus mensajes y acciones, la descarga de un adjunto y el interruptor del agente.
const CONVERSATIONS_ROUTE = new RegExp(
  `^conversations(/${UUID}/(messages|staff-messages|return|close|attachments/${UUID}))?$`,
  'i'
);
const CHANNEL_ROUTES = ['channel/agent-switch', 'channel/info', 'channel/simulator/inbound'];
const isChats = (path: string): boolean => CONVERSATIONS_ROUTE.test(path) || CHANNEL_ROUTES.includes(path);
// Estado y textos del agente, tablero de casos, borradores y clientas (sales-agent y admin-orders-crm).
const AGENT_ROUTE = /^agent\/(status|texts(\/[A-Z]{1,16})?)$/;
const CASES_ROUTE = new RegExp(`^cases(/alerts|/${UUID}(/take)?)?$`, 'i');
const DRAFTS_ROUTE = new RegExp(`^(drafts|conversations/${UUID}/drafts/${UUID}/(approve|reject))$`, 'i');
const isCrm = (path: string): boolean =>
  AGENT_ROUTE.test(path) || CASES_ROUTE.test(path) || DRAFTS_ROUTE.test(path) || path === 'customers';
// La configuración de la tienda es una sola ruta exacta (GET público y PUT del Gerente).
const isSettings = (path: string): boolean => path === 'store-settings';

// Las imágenes viajan sin interpretar: se suben como multipart y se devuelven como bytes.
// Cuenta solo `media` exacto o `media/...` (no cualquier ruta que empiece por "media").
export const isMedia = (path: string): boolean =>
  path === 'media' || path.startsWith('media/') || path.startsWith('public/media/');
// Viajan sin interpretar: las imágenes, el envío del simulador (multipart) y los bytes de un adjunto.
const ATTACHMENT_ROUTE = new RegExp(`^conversations/${UUID}/attachments/${UUID}$`, 'i');
export const isAttachmentDownload = (path: string): boolean => ATTACHMENT_ROUTE.test(path);
export const isRawPath = (path: string): boolean =>
  isMedia(path) || path === 'channel/simulator/inbound' || isAttachmentDownload(path);
export const allowed = (path: string): boolean =>
  isMedia(path) ||
  isChats(path) ||
  isSettings(path) ||
  isOrders(path) ||
  isAccounts(path) ||
  isCrm(path) ||
  ALLOWED.some((prefix) => path.startsWith(prefix));
