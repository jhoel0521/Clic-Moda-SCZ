# Spec Delta

## ADDED Requirements

### Requirement: An order with the payment noted keeps its pairs
Un pedido con el pago anotado y sus reservas congeladas (`RESERVED` o `CONFIRMING`) SHALL salir de ese estado solo porque su venta se aplica (`PAID`), porque una persona lo cancela, o, si está `RESERVED`, para pasar a `CONFIRMING` cuando una persona confirma el pago. MUST NOT pasar a `EXPIRED` ni a `REJECTED`, y sus pares MUST seguir apartados sin límite de tiempo. Si la venta no se aplica, el pedido MUST quedar en la pestaña «Atención» con `SALE_NOT_APPLIED`.

#### Scenario: Sale notice lost
- **WHEN** Atención confirma el pago de un pedido `WEB` `RESERVED` de 1 par, la entrega de `order.payment_confirmed` queda en «necesita revisión» (un suscriptor de prueba que reemplaza al de inventario falla en sus 5 intentos), el reloj inyectado avanza 2 horas y corren el barrido, la cola y una pasada de conciliación
- **THEN** el pedido sigue `CONFIRMING` con `SALE_NOT_APPLIED`, su reserva sigue `FROZEN`, las reservadas de la variante siguen en 1, y `GET /orders?group=attention` lo trae

#### Scenario: Sale retries exhausted
- **WHEN** Atención confirma el pago de un pedido `WEB` `RESERVED` de 1 par, su `SELL` agota sus reintentos (con un decisor de prueba que siempre falla para esa reserva), el reloj inyectado avanza 2 horas y corren el barrido, la cola y una pasada de conciliación
- **THEN** el pedido sigue `CONFIRMING` con `SALE_NOT_APPLIED`, se publicó un solo `order.attention_required`, su reserva sigue `FROZEN` con la venta fallida y las reservadas de la variante siguen en 1

#### Scenario: No pair of a paid order is sold to another order
- **WHEN** una variante tiene 1 par en existencia; un pedido `WEB` lo aparta, Atención confirma su pago y su `SELL` agota sus reintentos (con un decisor de prueba que siempre falla para esa reserva); después llegan a la vez 20 pedidos web de otras clientas por ese par, cada uno con su teléfono, y corren la cola y el despachador
- **THEN** los 20 quedan `REJECTED` con `INSUFFICIENT_STOCK`, ninguna otra reserva de esa variante queda `ACTIVE`, `FROZEN` ni `SOLD`, y la reserva del pedido con el pago anotado sigue `FROZEN`

#### Scenario: The lost sale is applied later
- **WHEN** en el caso «Sale notice lost», el Gerente reintenta la entrega de `order.payment_confirmed` con el suscriptor normal y corren la cola y el despachador
- **THEN** el pedido queda `PAID` sin motivo de atención y la existencia baja una vez

#### Scenario: A person cancels an order whose sale was not applied
- **WHEN** en el caso «Sale retries exhausted», Atención cancela el pedido y corren la cola y el despachador
- **THEN** el pedido queda `CANCELLED` con `CANCELLED_WITH_PAYMENT`, su reserva queda `RELEASED` y el par vuelve al disponible

#### Scenario: A late sale cannot follow a cancellation
- **WHEN** en el caso «Sale notice lost», Atención cancela el pedido con el despachador apagado; después el Gerente reintenta la entrega de `order.payment_confirmed` con el suscriptor normal, y corren el despachador y la cola
- **THEN** el pedido sigue `CANCELLED`, la reserva queda `RELEASED`, no existe ningún movimiento `SALE` para ella, la existencia de la variante no cambia y el par vuelve al disponible

#### Scenario: Every reading of the reservations keeps the order
- **WHEN** en una prueba de dominio, un pedido `CONFIRMING` de 2 líneas concilia con cada combinación de estados de sus dos reservas (`ACTIVE`, `FROZEN`, `SOLD`, `RELEASED`, `EXPIRED` y `REJECTED`, con y sin la venta fallida, y con 10 s y con 300 s en ese estado), y un pedido `RESERVED` con el pago anotado concilia con sus dos reservas `FROZEN`, o con la línea 1 `SOLD` y la 2 `FROZEN`, con 10 s y con 300 s desde el pago
- **THEN** el `CONFIRMING` pasa a `PAID` solo cuando las dos están `SOLD` y si no sigue `CONFIRMING`; el `RESERVED` sigue `RESERVED`; ninguno queda `EXPIRED`, `REJECTED` ni `CANCELLED` ni publica un evento con `release`

### Requirement: A reserved order with the payment noted holds its pairs
Al conciliar un pedido `RESERVED` con el pago anotado, el sistema SHALL congelar sin plazo las reservas vigentes de sus líneas no vendidas que lea `ACTIVE`, todas o ninguna, sin cambiar el estado del pedido. Si el congelamiento falla, el pedido no cambia y la conciliación siguiente decide con lo que lea. Una persona confirma el pago otra vez para venderlo.

#### Scenario: Late payment with the pair free is held
- **WHEN** Atención confirma el pago de un pedido `EXPIRED` cuyo par sigue libre, corren la cola y el despachador, y después el reloj inyectado avanza 2 horas y corren el barrido, la cola y una pasada de conciliación
- **THEN** el pedido sigue `RESERVED` con `PAYMENT_TO_CONFIRM`, su reserva nueva está `FROZEN` y al confirmar otra vez termina `PAID`

#### Scenario: Crash after claiming is held by the reconciliation
- **WHEN** un pedido `RESERVED` tiene el pago anotado y su reserva `ACTIVE`, como queda si el proceso cae entre anotar el pago y congelar (sembrado en la base), y corre una pasada de conciliación
- **THEN** su reserva queda `FROZEN`, el pedido sigue `RESERVED` con el pago anotado y la reserva no vence aunque el reloj inyectado avance 2 horas

#### Scenario: A reservation that expired before being held
- **WHEN** un pedido `RESERVED` con el pago anotado concilia con su reserva vigente ya `EXPIRED`
- **THEN** no se congela nada y el pedido queda `EXPIRED` con `TTL` y `EXPIRED_WITH_PAYMENT`, como antes

#### Scenario: Nothing to hold
- **WHEN** un pedido `RESERVED` sin pago anotado, y en otra prueba uno con el pago anotado y sus reservas ya `FROZEN`, concilian con un fake de reservas que registra cada congelamiento
- **THEN** no se pide ningún congelamiento

### Requirement: A confirming order is cancelled only when its sale cannot arrive
Cancelar un pedido `CONFIRMING` con `SALE_NOT_APPLIED` SHALL bloquear antes las ventas de sus reservas no vendidas, de modo que un `SELL` posterior de esas reservas no se encole. Si alguna tiene un `SELL` pendiente, MUST responder 409 `SALE_IN_PROGRESS` sin cambiar nada. Si no, cancela como «An order can be cancelled». La lectura de las reservas del pedido MUST decir por línea si su venta falló y si está pendiente.

#### Scenario: Cancel while the sale is still retrying
- **WHEN** un pedido `CONFIRMING` lleva 120 s con `SALE_NOT_APPLIED` porque su `SELL` sigue esperando un reintento (con un decisor de prueba que falla para esa reserva), y Atención lo cancela
- **THEN** recibe 409 `SALE_IN_PROGRESS`, el pedido sigue `CONFIRMING` con `SALE_NOT_APPLIED`, su reserva sigue `FROZEN` y `GET /orders/:id` trae su línea con `salePending` verdadero

#### Scenario: Cancel after the sale applied a moment before
- **WHEN** un pedido `CONFIRMING` de 1 línea con `SALE_NOT_APPLIED` tiene su `SELL` aplicado sin que el pedido lo supiera, y Atención lo cancela
- **THEN** recibe 409 `ORDER_TRANSITION_CONFLICT` y el pedido queda `PAID`

#### Scenario: Cancel a confirming order without blocking its sales
- **WHEN** en una prueba de dominio se cancela un pedido `CONFIRMING` con `SALE_NOT_APPLIED` sin indicar que sus ventas están bloqueadas
- **THEN** el resultado es un conflicto y el pedido no cambia

### Requirement: A closed order releases the pairs it still holds
Si un pedido `CANCELLED`, `EXPIRED` o `REJECTED` lleva 120 s o más (configurable) en ese estado y la lectura trae viva (`ACTIVE` o `FROZEN`) la reserva vigente de una línea no vendida, la conciliación SHALL pedir a inventario su `RELEASE`. Una clave que ya existe no crea otro comando, y un `RELEASE` agotado se reabre. El estado del pedido no cambia.

#### Scenario: Release lost after cancelling a held order
- **WHEN** Atención cancela un pedido `CONFIRMING` cuya venta agotó sus reintentos, la entrega de `order.cancelled` a inventario queda en «necesita revisión» (un suscriptor de prueba que reemplaza al de inventario falla en sus 5 intentos), el reloj inyectado avanza 120 s y corren una pasada de conciliación y la cola
- **THEN** la reserva queda `RELEASED`, las reservadas de la variante bajan en 1 y el pedido sigue `CANCELLED`

#### Scenario: Release retries exhausted after closing
- **WHEN** un pedido `CANCELLED` hace 120 s tiene su reserva `FROZEN` y su `RELEASE` `REJECTED` con `PROCESSING_FAILED`, y corren una pasada de conciliación y la cola
- **THEN** el mismo `RELEASE` vuelve a procesarse y queda `APPLIED`, y la reserva queda `RELEASED`

#### Scenario: A just closed order is left alone
- **WHEN** un pedido `CANCELLED` hace 119 s concilia con su reserva todavía `FROZEN`, con un fake de reservas que registra cada pedido
- **THEN** no se pide ninguna liberación

## MODIFIED Requirements

### Requirement: The caller learns the outcome in the same request
Crear un pedido y confirmar su pago SHALL esperar un tiempo acotado (5 s por defecto, configurable; un caso de uso MAY pedir una espera menor, y una mayor queda acotada a la de configuración) a que el pedido salga de `RESERVING` y, al confirmar, de `CONFIRMING`. Al crear, MUST responder 201 con el pedido estable, también `REJECTED`, y 202 en tránsito si la espera se agota. Al confirmar, MUST responder 200 con el pedido estable, también `EXPIRED`, y 202 si la espera se agota.

#### Scenario: Pair reserved within the wait
- **WHEN** Atención crea un pedido de 1 par con stock, con la cola y el despachador encendidos
- **THEN** recibe 201 con el pedido `RESERVED` y el vencimiento de su reserva

#### Scenario: Wait runs out
- **WHEN** se crea un pedido con `ORDER_SETTLE_WAIT_MS=0` (puesto con `startApp({ env })`) y la cola detenida
- **THEN** recibe 202 con el pedido `RESERVING`, y `GET /orders/:id` devuelve ese pedido `RESERVING`

#### Scenario: Confirmation that runs out of wait
- **WHEN** se confirma el pago de un pedido `RESERVED` con `ORDER_SETTLE_WAIT_MS=0` y la cola detenida
- **THEN** recibe 202 con el pedido `CONFIRMING`

#### Scenario: Confirming a reserving order answers 202
- **WHEN** con la cola detenida y `ORDER_SETTLE_WAIT_MS=0`, se confirma el pago de un pedido `RESERVING`
- **THEN** recibe 202 con el pedido `RESERVING` y el pago anotado

#### Scenario: Confirmation ending expired answers 200
- **WHEN** Atención confirma el pago de un pedido `EXPIRED` cuyo par ya se vendió a otra clienta, con la cola y el despachador encendidos
- **THEN** recibe 200 con el pedido `EXPIRED` y `LATE_PAYMENT_NO_STOCK`

#### Scenario: Shorter wait per call on create
- **WHEN** se llama al caso de uso de crear pedido con una espera máxima de 0 ms y la cola detenida, con `ORDER_SETTLE_WAIT_MS=5000`
- **THEN** el caso de uso devuelve enseguida el pedido `RESERVING`

#### Scenario: Shorter wait per call on confirm
- **WHEN** se llama al caso de uso de confirmar el pago de un pedido `RESERVED` con una espera máxima de 0 ms y la cola detenida, con `ORDER_SETTLE_WAIT_MS=5000`
- **THEN** el caso de uso devuelve enseguida el pedido `CONFIRMING`

#### Scenario: Longer wait per call is capped
- **WHEN** se llama al caso de uso de crear pedido con una espera máxima de 60000 ms, la cola detenida y `ORDER_SETTLE_WAIT_MS=1000`, con el `FakeClock` y la ayuda de espera de prueba
- **THEN** el caso de uso devuelve el pedido `RESERVING` cuando el reloj marca 1000 ms desde el inicio

#### Scenario: Rejected order in the body
- **WHEN** se crea un pedido de un par sin stock
- **THEN** recibe 201 con el pedido `REJECTED` y el motivo `INSUFFICIENT_STOCK`

#### Scenario: Late payment answered in the body
- **WHEN** Atención confirma el pago de un pedido `EXPIRED` cuyo par sigue libre
- **THEN** recibe 200 con el pedido `RESERVED` y `PAYMENT_TO_CONFIRM`

#### Scenario: Frozen reservation on an active line
- **WHEN** se consulta un pedido `CONFIRMING` por `GET /orders/:id`
- **THEN** la línea figura `ACTIVE` y su reserva figura `FROZEN` sin fin de congelamiento (`frozenUntil` nulo), con `saleFailed` y `salePending` falsos

### Requirement: The order response carries its full state
Las respuestas HTTP de un pedido SHALL llevar `id`, `number`, estado, origen, modalidad, `ref`, `customerId`, `createdBy`, el contacto (teléfono y nombre de la clienta y de quien recibe), las líneas (`lineNo`, variante, SKU, unidades, precio, estado de la línea, estado real de su reserva, vencimiento, fin de congelamiento (nulo si `FROZEN`), venta fallida y pendiente), total, intento, `paymentClaimedAt`, `paymentClaimedBy`, `paidAt`, `rejectReason`, `expireReason`, `attentionReason` y fechas.

#### Scenario: Shape of a reserved order
- **WHEN** Atención consulta por `GET /orders/:id` un pedido `RESERVED` de 2 líneas creado por ella, sin pago anotado
- **THEN** la respuesta trae todos esos campos: `createdBy` con su id, cada línea `ACTIVE` con su reserva `ACTIVE`, su vencimiento y `saleFailed` y `salePending` falsos, el total de las dos líneas, intento 1, y `paymentClaimedAt`, `paymentClaimedBy`, `paidAt`, `rejectReason`, `expireReason` y `attentionReason` nulos


### Requirement: A reserved order is decided by its lines
Un pedido `RESERVED` MUST pasar a `PAID` y publicar `order.paid` si todas sus líneas están `SOLD`. Si no, y alguna no vendida está `EXPIRED`, `RELEASED` o `REJECTED`, MUST pasar a `EXPIRED` con `TTL` y publicar `order.expired`; con pago, además guarda `EXPIRED_WITH_PAYMENT` y publica `order.attention_required`. Si no, con el pago anotado hace 120 s o más (configurable) y sin motivo de atención, MUST guardar `PAYMENT_TO_CONFIRM` y publicar `order.attention_required`.

#### Scenario: Reserved, all lines sold
- **WHEN** en una prueba de dominio, con el estado construido (las rutas no venden desde `RESERVED`), un pedido `RESERVED` concilia con todas sus reservas `SOLD`
- **THEN** el pedido queda `PAID` y se publica `order.paid`

#### Scenario: Reserved, a reservation expired without payment
- **WHEN** un pedido `RESERVED` de 2 líneas sin pago concilia con la línea 1 `EXPIRED` y la línea 2 `ACTIVE`
- **THEN** el pedido queda `EXPIRED` con `expireReason` `TTL`, se publica `order.expired` y su `release` lleva la reserva de la línea 2

#### Scenario: Reserved, a reservation released or rejected
- **WHEN** en una prueba de dominio, con el estado construido (las rutas no llegan a ellas), un pedido `RESERVED` sin pago concilia, en dos pruebas, con la línea 1 `RELEASED` y con la línea 1 `REJECTED`
- **THEN** en las dos el pedido queda `EXPIRED` con `expireReason` `TTL`

#### Scenario: Reserved, a reservation expired with payment
- **WHEN** un pedido `RESERVED` con pago y `PAYMENT_TO_CONFIRM` concilia con la línea 1 `EXPIRED`
- **THEN** el pedido queda `EXPIRED` con `expireReason` `TTL` y `EXPIRED_WITH_PAYMENT`, y se publica `order.attention_required`

#### Scenario: Reserved, reservations alive
- **WHEN** un pedido `RESERVED` sin pago concilia con sus reservas `ACTIVE` y `FROZEN`
- **THEN** el pedido no cambia, no se publica ningún evento y `statusSince` no cambia

#### Scenario: Reserved with a payment nobody confirmed
- **WHEN** en una prueba de dominio, un pedido `RESERVED` sin motivo de atención, con el pago anotado hace 120 s según un reloj inyectado, concilia con su reserva `FROZEN`, y después concilia otra vez
- **THEN** la primera guarda `PAYMENT_TO_CONFIRM` y publica un `order.attention_required`; la segunda no publica nada; con el pago anotado hace 119 s no se publica nada

### Requirement: A confirming order is decided by its lines
Un pedido `CONFIRMING` MUST pasar a `PAID` y publicar `order.paid` si todas sus líneas están `SOLD`. Si no, y alguna no vendida está `EXPIRED`, `RELEASED` o `REJECTED`, su reserva vigente tiene la venta fallida o lleva 120 s o más (configurable) en `CONFIRMING`, MUST seguir `CONFIRMING`, sin liberar nada, y guardar `SALE_NOT_APPLIED` con `order.attention_required` si ese no era ya su motivo. Si no, no cambia: la venta sigue en camino.

#### Scenario: Confirming, all lines sold
- **WHEN** un pedido `CONFIRMING` de 2 líneas concilia con las dos reservas `SOLD`
- **THEN** el pedido queda `PAID` y se publica `order.paid`

#### Scenario: Confirming, a reservation expired
- **WHEN** en una prueba de dominio, con el estado construido (una reserva congelada ya no vence), un pedido `CONFIRMING` de 2 líneas concilia con la línea 1 `SOLD` y la línea 2 `EXPIRED`
- **THEN** la línea 1 queda `SOLD`, el pedido sigue `CONFIRMING` con `SALE_NOT_APPLIED`, se publica `order.attention_required` y ningún evento con `release`

#### Scenario: Confirming, a reservation released or rejected
- **WHEN** en una prueba de dominio, con el estado construido (las rutas no llegan a ellas), un pedido `CONFIRMING` concilia, en dos pruebas, con la línea 1 `RELEASED` y con la línea 1 `REJECTED`
- **THEN** en las dos el pedido sigue `CONFIRMING` con `SALE_NOT_APPLIED`

#### Scenario: Confirming, a sale failed
- **WHEN** un pedido `CONFIRMING` concilia con su reserva `FROZEN` marcada con la venta fallida
- **THEN** el pedido sigue `CONFIRMING` con `SALE_NOT_APPLIED`, se publica `order.attention_required` y la reserva no se libera

#### Scenario: Confirming, the sale does not arrive
- **WHEN** un pedido lleva 120 s en `CONFIRMING` según un reloj inyectado, a la hora de la lectura, y concilia con su reserva `FROZEN` sin venta fallida
- **THEN** el pedido sigue `CONFIRMING` con `SALE_NOT_APPLIED`, `statusSince` no cambia y se publica `order.attention_required`

#### Scenario: Confirming, the case is opened once
- **WHEN** un pedido `CONFIRMING` con `SALE_NOT_APPLIED` concilia otra vez con lo mismo
- **THEN** no se publica ningún evento y el pedido no cambia

#### Scenario: Confirming, sales on their way
- **WHEN** un pedido lleva 119 s en `CONFIRMING` y concilia con la línea 1 `SOLD` y la línea 2 `FROZEN` sin venta fallida
- **THEN** la línea 1 queda `SOLD`, el pedido sigue `CONFIRMING`, no se publica ningún evento y `statusSince` no cambia

### Requirement: Confirming the payment of a reserved order
Atención o Gerente SHALL poder confirmar el pago de un pedido `RESERVED`. El sistema concilia primero, anota el pago, congela todas las reservas no vendidas y pasa el pedido a `CONFIRMING`, sin motivo de atención, publicando `order.payment_confirmed` con las líneas a vender y quién confirmó. Dos confirmaciones MUST dejar un solo `order.payment_confirmed` y una sola venta por reserva. El pago MUST quedar anotado aunque el proceso caiga antes de `CONFIRMING`.

#### Scenario: Confirm twice
- **WHEN** Atención confirma dos veces seguidas el pago del mismo pedido `RESERVED` de 1 par
- **THEN** el pedido termina `PAID` con un solo `paidAt`, se publicaron un solo `order.payment_confirmed` y un solo `order.paid`, existe un solo comando `SELL` para su reserva y un solo movimiento `SALE`, y la existencia de la variante bajó una sola vez

#### Scenario: Confirm twice at the same time
- **WHEN** Atención y Gerente confirman a la vez el pago del mismo pedido `RESERVED` de 1 par
- **THEN** el pedido termina `PAID` con un solo `paidAt`, un solo `order.payment_confirmed`, un solo `SELL`, un solo `order.paid` y un solo movimiento `SALE`

#### Scenario: Confirm again after a crash between freezing and saving
- **WHEN** el proceso cae después de congelar las reservas de un pedido `RESERVED` y antes del segundo guardado (con un fake de repositorio que falla en el segundo `modify`), y Atención confirma otra vez
- **THEN** el pago quedó anotado con el primer guardado, la segunda confirmación encuentra las reservas congeladas, el pedido pasa a `CONFIRMING` y termina `PAID` sin tomar el camino del pago tardío

#### Scenario: Crash after claiming and nobody confirms again
- **WHEN** el proceso cae después de anotar el pago de un pedido `RESERVED` y antes de pasar a `CONFIRMING` (con un fake que falla en el segundo `modify`), nadie confirma otra vez, el reloj inyectado avanza 2 horas y corren el barrido, la cola y una pasada de conciliación
- **THEN** el pedido sigue `RESERVED` con el pago anotado y `PAYMENT_TO_CONFIRM`, su reserva sigue `FROZEN` y se publicó `order.attention_required`

### Requirement: A late payment reserves again or opens a case
Si se confirma el pago de un pedido `EXPIRED`, o de uno `RESERVED` cuyas reservas no se pueden congelar, el sistema SHALL anotar el pago, limpiar el motivo de vencimiento y apartar de nuevo las líneas no vendidas en un intento nuevo, liberando antes las anteriores. Si se apartan, MUST volver a `RESERVED` con `PAYMENT_TO_CONFIRM`, `order.reserved` y `order.attention_required`. Si no, MUST quedar `EXPIRED` con `LATE_PAYMENT_NO_STOCK`, o `STOCK_PROCESSING_FAILED` con otro motivo, y abrir un caso.

#### Scenario: Late payment with the pair free
- **WHEN** Atención confirma el pago de un pedido `EXPIRED` con `expireReason` `TTL` cuyo par sigue libre
- **THEN** el pedido aparta el par en el intento 2, queda `RESERVED` con el pago anotado, sin `expireReason` y con `PAYMENT_TO_CONFIRM`, su reserva nueva queda `FROZEN`, se publican `order.reserved` y `order.attention_required` con `PAYMENT_TO_CONFIRM`, y al confirmar otra vez termina `PAID`

#### Scenario: Late payment without stock
- **WHEN** Atención confirma el pago de un pedido `EXPIRED` cuyo par ya se vendió a otra clienta
- **THEN** el pedido queda `EXPIRED` con `LATE_PAYMENT_NO_STOCK` guardado como motivo de vencimiento y como motivo de atención, se publica `order.attention_required` con ese motivo, y el disponible de la variante, consultado después de vaciar la cola, es 0

#### Scenario: Reserved order whose reservation cannot be frozen
- **WHEN** Atención confirma el pago de un pedido `RESERVED` cuya reserva ya alcanzó su vencimiento según un reloj inyectado, con el barrido apagado, y el par sigue libre
- **THEN** el congelamiento falla, el pedido toma el camino del pago tardío y queda `RESERVED` con una reserva nueva y `PAYMENT_TO_CONFIRM`

#### Scenario: Own reservation does not block the late payment
- **WHEN** el par de un pedido `RESERVED` es el último de su variante, su reserva ya alcanzó su vencimiento según un reloj inyectado con el barrido apagado, y Atención confirma el pago
- **THEN** la reserva vieja se libera antes de procesar la nueva, y el pedido queda `RESERVED` con `PAYMENT_TO_CONFIRM`

#### Scenario: Partial sale then late payment
- **WHEN** en un pedido de 2 líneas `CONFIRMING` la venta de la línea 1 se aplica y la de la línea 2 agota sus reintentos (con un decisor de prueba que falla siempre para esa reserva)
- **THEN** no hay pago tardío: el pedido sigue `CONFIRMING` con `SALE_NOT_APPLIED`, la línea 1 queda `SOLD` con una sola venta, la reserva de la línea 2 sigue `FROZEN`, y confirmar el pago otra vez devuelve el pedido sin empezar un intento nuevo ni liberar nada

### Requirement: A sale is never lost from the order
Una venta aplicada SHALL marcar su línea como vendida en cualquier estado del pedido, sea o no la reserva vigente, en la conciliación siguiente: por su evento, por la conciliación periódica si el pedido está abierto o tiene una línea `ACTIVE`, o cuando se reintenta su entrega. Una línea vendida MUST NOT volver a apartarse ni venderse. Un rechazo por línea ocupada MUST NOT cerrar el pedido como «sin stock» cuando la línea está ocupada por una reserva vendida.

#### Scenario: Line already held by a sold reservation
- **WHEN** en un pago tardío, con el pago anotado, el `RESERVE` nuevo de la línea 1 se rechaza con `LINE_ALREADY_HELD` porque la reserva anterior de esa línea se vendió y su aviso `reservation.sold` se perdió (la entrega queda en «necesita revisión» porque un suscriptor de prueba que reemplaza al de pedidos falla en sus 5 intentos, con un reloj inyectado que salta las esperas), y el `RESERVE` de la línea 2 queda `ACTIVE`
- **THEN** el pedido queda `RESERVED` con `PAYMENT_TO_CONFIRM`, la línea 1 `SOLD` con la reserva anterior y sin `LATE_PAYMENT_NO_STOCK`, y existe un solo movimiento `SALE` para la línea 1

#### Scenario: Sale that arrives after the sale failure
- **WHEN** en un pedido de 2 líneas `CONFIRMING`, con el despachador apagado, la prueba procesa primero el `SELL` de la línea 2 hasta agotar sus reintentos (con un decisor de prueba que falla siempre para esa reserva), después ejecuta la entrega del `reservation.sale_rejected`, después procesa el `SELL` de la línea 1, que se aplica, y al final ejecuta la entrega del `reservation.sold`
- **THEN** el pedido sigue `CONFIRMING` con la línea 1 `SOLD` y `SALE_NOT_APPLIED`, y se publicó un solo `order.attention_required`

### Requirement: Orders are reconciled periodically
El sistema SHALL recorrer, con el periodo del barrido y apagándose con él, los pedidos abiertos (`RESERVING`, `RESERVED` y `CONFIRMING`) y los `EXPIRED`, `CANCELLED` o `REJECTED` con una línea `ACTIVE`, de forma pareja por id y hasta 100 por pasada, y MUST conciliar cada uno con sus reservas. Los demás no se recorren. Una pasada que trae 100 MUST seguir sin esperar. Un error con un pedido MUST registrarse con su id y MUST NOT detener a los demás.

#### Scenario: Sales applied but the notice was lost
- **WHEN** las ventas de un pedido `CONFIRMING` se aplicaron (reservas `SOLD`, stock descontado), la entrega de `reservation.sold` quedó en «necesita revisión» (un suscriptor de prueba que reemplaza al de pedidos falla en sus 5 intentos, con un reloj inyectado que salta las esperas), y corre una pasada
- **THEN** la conciliación marca las líneas `SOLD` y el pedido queda `PAID` con `order.paid`

#### Scenario: Reservation command never answered
- **WHEN** la entrega de `order.placed` de un pedido `AGENT` de 2 pares quedó en «necesita revisión» (un suscriptor de prueba que reemplaza al de inventario falla en sus 5 intentos, con un reloj inyectado), el reloj marca 120 s desde que entró en `RESERVING` y corre una pasada
- **THEN** el pedido queda `EXPIRED` con `RESERVING_TIMEOUT`, su `release` lleva las reservas sin fila, y crear otro pedido `AGENT` de 2 pares para la misma clienta ya no se rechaza con `PAIR_LIMIT_EXCEEDED`

#### Scenario: Confirming with live reservations waits
- **WHEN** un pedido lleva 100 s en `CONFIRMING`, sus reservas siguen `FROZEN` sin venta fallida y corre una pasada
- **THEN** el pedido sigue `CONFIRMING` sin motivo de atención y `statusSince` no cambia

#### Scenario: Sale never requested
- **WHEN** un pedido queda `CONFIRMING`, la entrega de `order.payment_confirmed` queda en «necesita revisión» (un suscriptor de prueba que reemplaza al de inventario falla en sus 5 intentos), el reloj inyectado avanza 15 minutos, corren el barrido y la cola y corre una pasada de conciliación
- **THEN** el pedido sigue `CONFIRMING` con `SALE_NOT_APPLIED`, su reserva sigue `FROZEN` y se publica `order.attention_required`

#### Scenario: Closed orders are not walked
- **WHEN** hay un pedido `EXPIRED`, uno `CANCELLED` y uno `REJECTED`, cada uno con su línea `RELEASED` y una reserva `SOLD` que el pedido todavía no conoce, y un pedido `PAID`, y corre una pasada con un fake de reservas que registra cada lectura por titular
- **THEN** la pasada no lee las reservas de ninguno de los cuatro y los cuatro siguen sin cambios

#### Scenario: A closed order with a held line is walked
- **WHEN** hay un pedido `CANCELLED` con su línea `ACTIVE` y corre una pasada con un fake de reservas que registra cada lectura por titular
- **THEN** la pasada lee las reservas de ese pedido

#### Scenario: A full pass runs the next one without waiting
- **WHEN** hay 150 pedidos `RESERVED` y corren pasadas con la ayuda de espera de prueba
- **THEN** después de la primera pasada, que trae 100, no se pide ninguna pausa, y después de la segunda, que trae 50, se pide una pausa de `RESERVATION_SWEEP_MS`

#### Scenario: At most 100 per pass, evenly
- **WHEN** hay 150 pedidos `RESERVED` y corren tres pasadas, con un fake de reservas que registra cada lectura por titular
- **THEN** la primera lee los 100 titulares de menor id, la segunda los 50 restantes y la tercera vuelve a empezar por el de menor id

### Requirement: An order can be cancelled
Atención o Gerente SHALL poder cancelar un pedido que tras conciliar está `RESERVING`, `RESERVED`, `EXPIRED` o `CONFIRMING` con `SALE_NOT_APPLIED`: responde 200, queda `CANCELLED` y libera sus reservas no vendidas, aun en cola. Cancelar uno `CANCELLED` MUST NOT cambiar nada; uno `PAID`, `REJECTED` o `CONFIRMING` sin ese motivo MUST dar 409 `ORDER_TRANSITION_CONFLICT`. Con pago anotado MUST guardar `CANCELLED_WITH_PAYMENT` y publicar `order.attention_required`. Conserva el motivo de vencimiento.

#### Scenario: Cancel a reserved order
- **WHEN** Atención cancela un pedido `RESERVED` de 1 par
- **THEN** recibe 200, el pedido queda `CANCELLED` y el par vuelve al disponible

#### Scenario: Cancel reconciles first
- **WHEN** Atención cancela un pedido `RESERVED` cuya reserva ya está `EXPIRED` sin que el pedido lo supiera (su aviso se perdió, con un suscriptor de prueba que falla en sus 5 intentos)
- **THEN** el pedido pasa por `EXPIRED` con `TTL` y queda `CANCELLED` conservando `expireReason` `TTL`

#### Scenario: Cancel an order that reconciles to paid
- **WHEN** Atención cancela un pedido `CONFIRMING` cuyas ventas ya se aplicaron sin que el pedido lo supiera (su aviso se perdió, con un suscriptor de prueba que falla en sus 5 intentos)
- **THEN** el sistema responde 409 `ORDER_TRANSITION_CONFLICT` y el pedido queda `PAID`

#### Scenario: Cancel without a claimed payment clears the reason
- **WHEN** Atención cancela un pedido `EXPIRED` con `RESERVING_TIMEOUT` y sin pago anotado
- **THEN** el pedido queda `CANCELLED` sin motivo de atención y con `expireReason` `RESERVING_TIMEOUT`

#### Scenario: Cancel twice
- **WHEN** Atención cancela dos veces el mismo pedido
- **THEN** la segunda vez recibe 200 con el pedido `CANCELLED` sin cambios

#### Scenario: Cancel a paid order
- **WHEN** se cancela un pedido `PAID`
- **THEN** el sistema responde 409 `ORDER_TRANSITION_CONFLICT` y nada cambia

#### Scenario: Cancel a confirming order
- **WHEN** se cancela un pedido `CONFIRMING` sin motivo de atención, con sus reservas `FROZEN` y 10 s en ese estado
- **THEN** el sistema responde 409 `ORDER_TRANSITION_CONFLICT` y nada cambia

#### Scenario: Cancel a confirming order whose sale was not applied
- **WHEN** Atención cancela un pedido `CONFIRMING` de 2 líneas con `SALE_NOT_APPLIED`, la línea 1 `SOLD` y la línea 2 `FROZEN` con la venta fallida
- **THEN** recibe 200, el pedido queda `CANCELLED` con `CANCELLED_WITH_PAYMENT`, se publica `order.attention_required`, el `release` de `order.cancelled` lleva solo la reserva de la línea 2, y la existencia de la línea 1 no vuelve

#### Scenario: Cancel a rejected order
- **WHEN** se cancela un pedido `REJECTED`
- **THEN** el sistema responde 409 `ORDER_TRANSITION_CONFLICT` y nada cambia

#### Scenario: Cancel an order with a sold line
- **WHEN** Atención cancela un pedido `EXPIRED` de 2 líneas cuya línea 1 está `SOLD`
- **THEN** el pedido queda `CANCELLED` con `CANCELLED_WITH_PAYMENT`, se publica `order.attention_required`, y la existencia de la línea vendida no vuelve: la devolución es un ingreso manual

#### Scenario: Cancel an order with a claimed payment
- **WHEN** Atención cancela un pedido `RESERVED` con el pago anotado
- **THEN** el pedido queda `CANCELLED` con `CANCELLED_WITH_PAYMENT` y se publica `order.attention_required`

#### Scenario: Reservation activated after cancelling
- **WHEN** con la cola detenida, un pedido se cancela mientras su `RESERVE` está en la cola, y luego se enciende la cola y procesa el `RESERVE` y el `RELEASE`
- **THEN** el pedido sigue `CANCELLED` y la reserva termina `RELEASED`, con las reservadas de la variante como antes de crear el pedido

### Requirement: An order expires with its reservation
Cuando vence una reserva vigente de un pedido `RESERVING` o `RESERVED`, el sistema SHALL dejar el pedido `EXPIRED` con el motivo de vencimiento `TTL` y liberar sus demás reservas; con el pago anotado MUST además guardar `EXPIRED_WITH_PAYMENT` y publicar `order.attention_required`. Un pedido `CONFIRMING` MUST NOT vencer: sus reservas están congeladas.

#### Scenario: Reservation expires
- **WHEN** en un pedido `RESERVED` de 2 líneas, con el reloj inyectado, la reserva de la línea 1 alcanza su vencimiento antes que la de la línea 2 (se creó 1 minuto antes), y corren el barrido, la cola y el despachador
- **THEN** el pedido queda `EXPIRED` con `expireReason` `TTL`, `order.expired` lleva ese motivo y la reserva de la línea 2 queda `RELEASED`

#### Scenario: Reservation expires with a claimed payment
- **WHEN** un pedido queda `RESERVED` con `PAYMENT_TO_CONFIRM` tras un pago tardío, nadie lo confirma, el reloj inyectado pasa el vencimiento de su reserva y corren el barrido, la cola y el despachador
- **THEN** el pedido sigue `RESERVED` con `PAYMENT_TO_CONFIRM` y su reserva sigue `FROZEN`

### Requirement: Cases needing a person are flagged on the order
Cuando un pedido necesita a una persona, el sistema SHALL guardar el motivo y publicar `order.attention_required`: `PAYMENT_TO_CONFIRM`, `LATE_PAYMENT_NO_STOCK`, `SALE_NOT_APPLIED`, `STOCK_PROCESSING_FAILED`, `RESERVING_TIMEOUT`, `EXPIRED_WITH_PAYMENT`, `SALE_AFTER_CLOSE`, `CANCELLED_WITH_PAYMENT` o `PAYMENT_ON_CLOSED_ORDER`. Un motivo nuevo reemplaza al anterior. El pago anotado MUST NOT borrarse.

#### Scenario: Sale not applied
- **WHEN** un pedido pasa a `CONFIRMING` con el despachador apagado, así que su `SELL` nunca se encoló; el reloj inyectado avanza 2 horas, corren el barrido y la cola, y corre una pasada de conciliación
- **THEN** el pedido sigue `CONFIRMING` con `SALE_NOT_APPLIED`, se publica `order.attention_required` y su reserva sigue `FROZEN`

#### Scenario: Stock processing failed with a claimed payment
- **WHEN** el `RESERVE` de un pago tardío agota sus reintentos (con un decisor de prueba que siempre falla)
- **THEN** el pedido queda `EXPIRED` con `STOCK_PROCESSING_FAILED` y conserva su pago anotado

### Requirement: Attention and expire reasons are cleared
El motivo de atención MUST limpiarse al confirmar, al empezar un intento nuevo, al llegar a `PAID` o al cancelar sin pago anotado; cancelar con pago anotado lo cambia a `CANCELLED_WITH_PAYMENT`. El motivo de vencimiento MUST limpiarse al empezar un pago tardío y al llegar a `PAID`, y MUST conservarse al cancelar.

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
