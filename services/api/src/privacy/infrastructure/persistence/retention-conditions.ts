// Las condiciones de borrado como fragmentos SQL con nombre (D1 a D4, whatsapp-channel D12). Cada una
// recibe el alias de la tabla y usa `$1` como el corte; las usan juntas `count*`, `purge*` y la
// revisión sobre las filas ya bloqueadas, para que lo contado sea lo que se borra.

// Pedido cerrado sin pago ni pago anotado, cuyo estado no cambia desde antes del corte.
export const CLOSED_UNPAID = (o: string): string =>
  `${o}.status IN ('CANCELLED', 'EXPIRED', 'REJECTED') AND ${o}.paid_at IS NULL ` +
  `AND ${o}.payment_claimed_at IS NULL AND ${o}.status_since < $1`;

export const NO_CASE = (o: string): string => `${o}.attention_reason IS NULL`;

export const HAS_CASE = (o: string): string => `${o}.attention_reason IS NOT NULL`;

// Stock vivo: una línea que retiene o vendió, una reserva a su nombre o un comando de stock pendiente.
export const LIVE_STOCK = (o: string): string =>
  `(EXISTS (SELECT 1 FROM order_lines l WHERE l.order_id = ${o}.id ` +
  `AND l.reservation_status IN ('REQUESTED', 'ACTIVE', 'SOLD')) ` +
  `OR EXISTS (SELECT 1 FROM stock_reservations r WHERE r.holder_ref = ${o}.id::text ` +
  `AND r.status IN ('ACTIVE', 'FROZEN', 'SOLD')) ` +
  `OR EXISTS (SELECT 1 FROM stock_commands s WHERE s.holder_ref = ${o}.id::text ` +
  `AND s.status = 'PENDING'))`;

// Pedido borrable: cerrado sin pago, sin caso abierto y sin stock vivo.
export const DELETABLE = (o: string): string =>
  `${CLOSED_UNPAID(o)} AND ${NO_CASE(o)} AND NOT ${LIVE_STOCK(o)}`;

// Clienta sin pedido que la retenga: ninguno, o (al contar) solo pedidos que la misma pasada borra.
export const CUSTOMER_FREE = `NOT EXISTS (SELECT 1 FROM orders k WHERE k.customer_id = c.id)`;
export const CUSTOMER_FREE_AFTER_PURGE = `NOT EXISTS (SELECT 1 FROM orders k WHERE k.customer_id = c.id AND NOT (${DELETABLE('k')}))`;

// Un pedido con dinero por devolver (order-refunds D6): una devolución `DUE`.
export const REFUND_DUE = (o: string): string =>
  `EXISTS (SELECT 1 FROM order_refunds r WHERE r.order_id = ${o}.id AND r.status = 'DUE')`;

// Cuenta sin entrar desde el corte (`$1`) y sin pedido abierto, caso abierto ni dinero por devolver.
export const IDLE_ACCOUNT = `a.last_sign_in_at < $1 AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.account_id = a.id AND (o.status IN ('RESERVING', 'RESERVED', 'CONFIRMING') OR ${HAS_CASE('o')} OR ${REFUND_DUE('o')}))`;

// Chat quieto: sin actividad ni mensajes desde el corte y sin mensajes de entrada por procesar.
export const CHAT_QUIET =
  `cv.updated_at < $1 ` +
  `AND NOT EXISTS (SELECT 1 FROM conversation_messages m WHERE m.conversation_id = cv.id AND m.created_at >= $1) ` +
  `AND NOT EXISTS (SELECT 1 FROM conversation_messages p WHERE p.conversation_id = cv.id ` +
  `AND p.direction = 'IN' AND p.status IN ('PENDING', 'PROCESSING'))`;

// Un chat que espera a una persona o que una persona atiende: un caso abierto.
export const CHAT_HELD = `cv.state IN ('WAITING_PERSON', 'PERSON')`;

const PHONE_ORDERS = `SELECT 1 FROM orders k JOIN customers u ON u.id = k.customer_id WHERE u.phone = cv.contact_phone`;
export const PHONE_FREE = `NOT EXISTS (${PHONE_ORDERS})`;
export const PHONE_FREE_AFTER_PURGE = `NOT EXISTS (${PHONE_ORDERS} AND NOT (${DELETABLE('k')}))`;
