# Spec Delta

## MODIFIED Requirements

### Requirement: Order routes are restricted by role
Crear, confirmar el pago, cancelar y cerrar con devolución un pedido, y toda acción sobre una devolución, SHALL estar permitidos a Atención y Gerente. Consultar y listar pedidos, leer el historial y toda acción de la entrega SHALL estar permitidos a los tres roles, y a Despacho solo sobre pedidos `PAID`, con el contacto para coordinar la entrega. Sin sesión MUST responder 401; con otro rol, 403. Un id inexistente, o un pedido no `PAID` pedido por Despacho, MUST responder 404 `ORDER_NOT_FOUND`.

#### Scenario: Roles per route
- **WHEN** se llama a cada ruta de pedidos sin sesión y con la sesión de Despacho
- **THEN** las respuestas son estas, y ninguna llamada rechazada cambia nada:
  - `POST /orders`: 401 sin sesión; 403 con Despacho.
  - `GET /orders`: 401 sin sesión; 200 con Despacho, solo con pedidos `PAID`.
  - `GET /orders/:id` de un pedido `PAID`: 401 sin sesión; 200 con Despacho.
  - `GET /orders/:id` de un pedido `RESERVED`: 401 sin sesión; 404 `ORDER_NOT_FOUND` con Despacho.
  - `POST /orders/:id/confirm-payment`: 401 sin sesión; 403 con Despacho.
  - `POST /orders/:id/cancel`: 401 sin sesión; 403 con Despacho.
  - `POST /orders/:id/return`: 401 sin sesión; 403 con Despacho.
  - `POST /orders/:id/refunds`, y `POST /orders/:id/refunds/:no/` con `done`, `reopen` y `void`: 401 sin sesión; 403 con Despacho.
  - `GET /orders/dispatch`: 401 sin sesión; 200 con Despacho.
  - `GET /orders/:id/history`, `PUT /orders/:id/delivery`, `PUT /orders/:id/note`, `PUT /orders/:id/tracking` y `POST /orders/:id/` con `prepared`, `sent`, `delivered`, `step-back`, `problem` y `problem/solved`, cada una de un pedido `PAID` en un paso que la admite: 401 sin sesión; 200 con Despacho.
  - Las mismas diez rutas de un pedido `RESERVED`: 401 sin sesión; 404 `ORDER_NOT_FOUND` con Despacho.

#### Scenario: Dispatch reads a paid order
- **WHEN** Despacho consulta un pedido `PAID` por su id
- **THEN** recibe el pedido con sus líneas, estado, número, su paso de entrega y el contacto (teléfono y nombre de la clienta, nombre de quien recibe y dirección de entrega)

#### Scenario: Dispatch reads an unpaid order
- **WHEN** Despacho consulta un pedido `RESERVED` por su id
- **THEN** recibe 404 `ORDER_NOT_FOUND`, igual que con un id inexistente

#### Scenario: Unknown order id
- **WHEN** Atención llama, con un id de pedido que no existe, a la consulta, al historial y a cada ruta que cambia un pedido
- **THEN** todas reciben 404 `ORDER_NOT_FOUND`

#### Scenario: Order id that is not a uuid
- **WHEN** Atención llama a las mismas rutas con un id que no tiene forma de uuid (por ejemplo, `abc`)
- **THEN** todas reciben 404 `ORDER_NOT_FOUND`, sin leer reservas ni cambiar nada

#### Scenario: Staff can act on a web order
- **WHEN** Atención confirma el pago de un pedido `WEB` `RESERVED`
- **THEN** el pedido pasa por `CONFIRMING` a `PAID` igual que uno del personal

### Requirement: Attention and expire reasons are cleared
El motivo de atención MUST limpiarse al confirmar, al empezar un intento nuevo, al llegar a `PAID` o al cancelar sin pago anotado; cancelar con pago anotado lo cambia a `CANCELLED_WITH_PAYMENT`. Ese motivo y `PAYMENT_ON_CLOSED_ORDER` MUST limpiarse al registrar o quitar la devolución `UNUSED` del pedido, y volver si se corrige. El motivo de vencimiento MUST limpiarse al empezar un pago tardío y al llegar a `PAID`, y MUST conservarse al cancelar.

#### Scenario: Reason cleared by a new attempt
- **WHEN** Atención confirma el pago tardío de un pedido `EXPIRED` con `SALE_NOT_APPLIED` (sembrado en la base, como quedaban antes de este cambio) y el `RESERVE` nuevo sigue en la cola detenida
- **THEN** el pedido queda `RESERVING` sin motivo de atención y sin `expireReason`

#### Scenario: Reason cleared by a confirmation
- **WHEN** Atención confirma el pago de un pedido `RESERVED` con `PAYMENT_TO_CONFIRM`
- **THEN** el pedido pasa a `CONFIRMING` sin motivo de atención y conserva la fecha del primer pago anotado

#### Scenario: Reason cleared when a held sale is applied
- **WHEN** un pedido `CONFIRMING` con `SALE_NOT_APPLIED` concilia con todas sus reservas `SOLD`
- **THEN** el pedido queda `PAID` sin motivo de atención

#### Scenario: Cancel with a claimed payment changes the reason
- **WHEN** Atención cancela un pedido `EXPIRED` con `LATE_PAYMENT_NO_STOCK`
- **THEN** el motivo de atención pasa a `CANCELLED_WITH_PAYMENT` y `expireReason` sigue `LATE_PAYMENT_NO_STOCK`

#### Scenario: Expire reason cleared when paid
- **WHEN** en una prueba de dominio, un pedido `EXPIRED` con `expireReason` `SALE_NOT_APPLIED` llega a `PAID` porque todas sus líneas quedan `SOLD`
- **THEN** el pedido queda `PAID` sin `expireReason` y sin motivo de atención

#### Scenario: Case closed by its refund
- **WHEN** Atención registra la devolución de un pedido `CANCELLED` con `CANCELLED_WITH_PAYMENT`
- **THEN** el pedido queda sin motivo de atención; si corrige el registro, el motivo vuelve, sin publicar otro `order.attention_required`

#### Scenario: Another case stays open
- **WHEN** un pedido `CANCELLED` con una devolución `UNUSED` tiene el motivo `SALE_AFTER_CLOSE` y la devolución se registra
- **THEN** el motivo `SALE_AFTER_CLOSE` sigue

#### Scenario: Another refund leaves the case open
- **WHEN** un pedido `CANCELLED` tiene la `UNUSED` `VOID`, el motivo `PAYMENT_ON_CLOSED_ORDER` y una `EXTRA` `DUE`, y la `EXTRA` se registra
- **THEN** el motivo `PAYMENT_ON_CLOSED_ORDER` sigue

### Requirement: Confirming the payment in other states
Tras conciliar, confirmar el pago de un pedido `CONFIRMING` MUST esperar como la primera vez y devolverlo; uno `PAID`, devolverlo enseguida. En uno `CANCELLED` o `REJECTED` MUST anotar el pago y responder 409 `ORDER_TRANSITION_CONFLICT` sin cambiar el estado; sin una `UNUSED` `DUE` o `DONE`, MUST además guardar `PAYMENT_ON_CLOSED_ORDER` y publicar `order.attention_required`. En uno `RESERVING` MUST anotar el pago sin cambiar el estado. En uno `EXPIRED`, anotarlo y empezar un pago tardío.

#### Scenario: Confirm a confirming order
- **WHEN** se confirma otra vez un pedido que está `CONFIRMING` y su venta se aplica durante la espera
- **THEN** la segunda confirmación espera y devuelve el pedido `PAID`, sin otra venta

#### Scenario: Confirm a closed order
- **WHEN** Atención confirma el pago de un pedido `CANCELLED` sin pago anotado, y en otra prueba de uno `REJECTED`
- **THEN** el sistema responde 409 `ORDER_TRANSITION_CONFLICT`, el pedido sigue en su estado con el pago anotado por esa persona y `PAYMENT_ON_CLOSED_ORDER`, y se publica `order.attention_required` con ese motivo

#### Scenario: Confirm an order that the same call rejects
- **WHEN** Atención confirma el pago de un pedido `RESERVING` sin pago cuya única reserva ya está `REJECTED` con `INSUFFICIENT_STOCK` sin que el pedido lo supiera (su aviso se perdió, con un suscriptor de prueba que falla en sus 5 intentos)
- **THEN** la conciliación lo deja `REJECTED` y la confirmación responde 409 con el pago anotado y `PAYMENT_ON_CLOSED_ORDER`

#### Scenario: Confirm while still reserving
- **WHEN** se confirma el pago de un pedido `RESERVING` (con un fake de reservas que todavía no responde) y después su reserva queda `ACTIVE`
- **THEN** el pago queda anotado, el pedido sigue `RESERVING` hasta la conciliación y después pasa a `RESERVED` con el motivo de atención `PAYMENT_TO_CONFIRM`

#### Scenario: Reserved order with an expired line is reconciled before paying late
- **WHEN** Atención confirma el pago de un pedido `RESERVED` sin pago anotado cuya reserva ya está `EXPIRED` y cuyo aviso `reservation.expired` se perdió (la entrega queda en «necesita revisión» porque un suscriptor de prueba que reemplaza al de pedidos falla en sus 5 intentos, con un reloj inyectado que salta las esperas), y el par sigue libre
- **THEN** el pedido no publica `EXPIRED_WITH_PAYMENT`: pasa a `EXPIRED` con `TTL`, anota el pago y empieza el intento 2, y termina `RESERVED` con `PAYMENT_TO_CONFIRM`

#### Scenario: Confirm a closed order whose refund is registered
- **WHEN** Atención confirma el pago de un pedido `CANCELLED` cuya devolución `UNUSED` está `DONE`
- **THEN** recibe 409 `ORDER_TRANSITION_CONFLICT`, el pedido sigue sin motivo de atención y no se publica `order.attention_required`
