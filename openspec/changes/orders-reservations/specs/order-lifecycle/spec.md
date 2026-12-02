# Spec Delta

## Purpose

Llevar cada pedido de una clienta desde que se apartan sus pares hasta que el pago queda confirmado, se cancela, vence o no se pudo apartar, con transiciones explícitas que se pueden repetir sin efectos dobles.

## ADDED Requirements

### Requirement: An order is created with its lines and context
El sistema SHALL crear un pedido con la clienta (por su teléfono), sus líneas numeradas (variante, unidades y precio del servidor al crearlo), la modalidad (`DELIVERY` o `PICKUP`), su origen (`AGENT` o `STAFF`), un `ref` y el nombre de quien recibe opcionales, un número creciente y legible, y su intento. Todo pedido nuevo MUST nacer en `RESERVING` con el intento 1. La petición MUST traer exactamente uno de código de carrito o líneas.

#### Scenario: Order from lines
- **WHEN** Atención crea un pedido con el teléfono de la clienta, 1 par de una variante y `PICKUP`
- **THEN** el pedido nace `RESERVING` con origen `STAFF`, intento 1, un número mayor que el del pedido anterior, la clienta registrada y el precio actual de la variante en la línea

#### Scenario: Invalid phone
- **WHEN** se crea un pedido con un teléfono que no está en formato E.164
- **THEN** el sistema responde 422 con el error en el campo del teléfono y no crea pedido ni clienta

#### Scenario: Both cart code and lines
- **WHEN** se crea un pedido con un código de carrito y además con líneas
- **THEN** el sistema responde 422 y no crea nada

#### Scenario: Customer kept when the order is refused
- **WHEN** se intenta crear un pedido para un teléfono nuevo y el pedido se rechaza por el límite de pares o por el código del carrito
- **THEN** no existe el pedido, y la clienta queda registrada

### Requirement: An order only takes available variants
Al crear un pedido, cada variante, venga en las líneas o en un carrito emitido antes, MUST existir, estar activa y estar publicada (la variante, su producto y su categoría activos). Si alguna no lo cumple, el sistema MUST responder 422 con el error en el campo de esa línea (con su índice), no crear nada y no gastar el código del carrito.

#### Scenario: Unavailable variant in the lines
- **WHEN** Atención crea un pedido de 2 líneas y la segunda es una variante inactiva
- **THEN** el sistema responde 422 con el error en `lines[1].variantId` y no existe ningún pedido nuevo

#### Scenario: Variant unpublished after the cart was issued
- **WHEN** se crea un pedido con un código vigente cuyo carrito tiene una variante cuyo producto se desactivó después de emitirlo
- **THEN** el sistema responde 422 indicando la línea del carrito, no crea el pedido y el código sigue vigente al leerlo

### Requirement: Creating an order is idempotent with a key
El sistema SHALL aceptar al crear un pedido una clave de idempotencia opcional (cabecera `Idempotency-Key`, formato `^[A-Za-z0-9._:-]{8,64}$`; otro formato responde 422). Con una clave ya usada y el mismo contenido MUST devolver el pedido original, sin crear nada, sin contar para el límite y sin tocar el código: 200 si está estable, 202 si sigue en tránsito. Con otro contenido MUST responder 409 `ORDER_IDEMPOTENCY_CONFLICT`.

#### Scenario: Retry with the same key
- **WHEN** Atención crea un pedido con la clave "pedido-0001", recibe 202 y repite la misma petición con la misma clave cuando el pedido ya está `RESERVED`
- **THEN** recibe 200 con el mismo pedido `RESERVED`, y existe un solo pedido con una sola reserva por línea

#### Scenario: Sequential retry after the cart code was consumed
- **WHEN** Atención crea un pedido con un código de carrito y la clave "pedido-0003", y repite después la misma petición, cuando ese código ya está consumido por ese mismo pedido
- **THEN** recibe el mismo pedido y no `CART_CODE_CONSUMED`

#### Scenario: Retry does not count twice for the cap
- **WHEN** se llama al caso de uso de crear pedido con origen `AGENT`, 2 pares y la clave "agente-0001", y se repite la llamada con la misma clave y el mismo contenido
- **THEN** la repetición devuelve el pedido original y no se rechaza con `PAIR_LIMIT_EXCEEDED`

#### Scenario: Same key at the same time with the same cart code
- **WHEN** llegan a la vez dos peticiones de crear pedido con la clave "pedido-0002", el mismo contenido y el mismo código de carrito
- **THEN** existe un solo pedido, las dos peticiones reciben ese pedido y ninguna recibe `CART_CODE_CONSUMED`

#### Scenario: Same key, different content
- **WHEN** se repite la clave "pedido-0001" con otra variante en las líneas
- **THEN** el sistema responde 409 `ORDER_IDEMPOTENCY_CONFLICT` y no crea nada

#### Scenario: Invalid key format
- **WHEN** se crea un pedido con la cabecera `Idempotency-Key` "corta"
- **THEN** el sistema responde 422 y no crea nada

### Requirement: Use case results carry no personal data
Los resultados de crear, confirmar el pago, cancelar y consultar un pedido en la capa de aplicación SHALL llevar la clienta solo por su identificador y MUST NOT llevar su teléfono, su nombre ni el nombre de quien recibe. Las rutas del personal MAY agregar ese contacto en un paso aparte.

#### Scenario: No personal keys in results
- **WHEN** se crea, se confirma, se cancela y se consulta un pedido llamando a los casos de uso, y se recorre cada resultado, también sus objetos anidados
- **THEN** no aparece ninguna de las claves `phone`, `name`, `customerName`, `customerPhone` ni `recipientName`, y sí aparece `customerId`

#### Scenario: Staff route shows the contact
- **WHEN** Atención consulta por `GET /orders/:id` un pedido con nombre de quien recibe
- **THEN** la respuesta incluye el teléfono y el nombre de la clienta y el nombre de quien recibe

### Requirement: Open orders of a customer can be listed
El sistema SHALL listar, sin ruta HTTP en este bloque, los pedidos abiertos de una clienta: los que están `RESERVING`, `RESERVED` o `CONFIRMING`, el mismo conjunto que cuenta el límite de pares. El resultado MUST NOT llevar teléfono ni nombre.

#### Scenario: Open orders only
- **WHEN** una clienta tiene un pedido `RESERVED`, uno `PAID` y uno `EXPIRED`, y se listan sus pedidos abiertos
- **THEN** el resultado tiene solo el pedido `RESERVED`

### Requirement: An order follows an explicit state machine
El pedido SHALL estar en `RESERVING` (apartando), `RESERVED` (apartado), `CONFIRMING` (vendiendo), `PAID` (pago confirmado), `CANCELLED`, `EXPIRED` o `REJECTED`. `RESERVING` y `CONFIRMING` esperan la respuesta del stock; los demás son estables. `PAID`, `CANCELLED` y `REJECTED` MUST ser finales. Una acción sobre un estado que no la acepta MUST NOT cambiar nada.

#### Scenario: Pairs reserved
- **WHEN** todas las reservas de un pedido `RESERVING` quedan `ACTIVE`
- **THEN** el pedido pasa a `RESERVED` y se publica `order.reserved`

#### Scenario: Sale applied
- **WHEN** todas las ventas de un pedido `CONFIRMING` quedan aplicadas
- **THEN** el pedido pasa a `PAID` sin motivo de atención y se publica `order.paid`

### Requirement: A cart is reserved whole or not at all
Si alguna línea de un pedido no se puede apartar, el sistema MUST liberar las líneas que sí se apartaron, de modo que al terminar ninguna quede retenida. Sin pago anotado, el pedido SHALL quedar `REJECTED` con el motivo de la reserva. Con pago anotado, SHALL quedar `EXPIRED` con `LATE_PAYMENT_NO_STOCK` o, si la reserva agotó sus reintentos, `STOCK_PROCESSING_FAILED`.

#### Scenario: Multi-variant cart with one sold out
- **WHEN** se crea un pedido de 3 variantes, una de ellas sin disponible, y se vacían la cola y las entregas
- **THEN** el pedido queda `REJECTED` con `INSUFFICIENT_STOCK` y ninguna reserva del pedido queda `ACTIVE` ni `FROZEN`

#### Scenario: Reservation processing failed without payment
- **WHEN** el `RESERVE` de una línea de un pedido `RESERVING` sin pago anotado agota sus reintentos (con un decisor de prueba que siempre falla)
- **THEN** el pedido queda `REJECTED` con el motivo `PROCESSING_FAILED` y ninguna otra reserva del pedido queda `ACTIVE`

#### Scenario: Multi-variant cart with stock
- **WHEN** se crea un pedido de 3 variantes con disponible en todas
- **THEN** el pedido queda `RESERVED` con las 3 reservas `ACTIVE`

### Requirement: Each customer has a cap of reserved pairs on agent orders
Para pedidos de origen `AGENT`, el sistema MUST rechazar con `PAIR_LIMIT_EXCEEDED`, sin crear nada, un pedido si las unidades de la clienta en pedidos `RESERVING`, `RESERVED` o `CONFIRMING` de cualquier origen, más las del nuevo, superan el límite (2 por defecto, configurable). `PAID` no cuenta. Un pedido de origen `STAFF` y un pago tardío MUST NOT revisar el límite.

#### Scenario: Third simultaneous pair from the same phone
- **WHEN** se llama a la vez tres veces al caso de uso de crear pedido con origen `AGENT`, 1 par cada vez y el mismo teléfono, contra Postgres
- **THEN** exactamente dos pedidos se crean y el tercero se rechaza con `PAIR_LIMIT_EXCEEDED`, sin crear pedido ni reserva

#### Scenario: Cart over the limit by itself
- **WHEN** se llama al caso de uso de crear pedido con origen `AGENT` y 3 pares para una clienta sin pedidos activos
- **THEN** se rechaza con `PAIR_LIMIT_EXCEEDED` y no se crea nada

#### Scenario: Staff orders count for the cap
- **WHEN** una clienta tiene un pedido `STAFF` `RESERVED` de 2 pares y se llama al caso de uso con origen `AGENT` y 1 par
- **THEN** se rechaza con `PAIR_LIMIT_EXCEEDED`

#### Scenario: Staff order is not capped
- **WHEN** Atención crea un pedido de 3 pares para una clienta
- **THEN** recibe 201 con el pedido `RESERVED`, origen `STAFF` y 3 reservas `ACTIVE`

#### Scenario: Late payment is not capped
- **WHEN** una clienta tiene 2 pares en pedidos `RESERVED` y Atención confirma el pago tardío de otro pedido suyo `EXPIRED` cuyo par sigue libre
- **THEN** ese pedido queda `RESERVED` con una reserva `ACTIVE` nueva y la clienta tiene 3 pares apartados

### Requirement: Confirming payment is idempotent
Atención o Gerente SHALL poder confirmar el pago de un pedido `RESERVED`: sus reservas no vendidas se congelan todas y el pedido pasa a `CONFIRMING` hasta que el stock confirme la venta. Confirmar uno `CONFIRMING` MUST esperar como la primera vez y devolverlo; uno `PAID`, devolverlo de inmediato. Confirmar uno `CANCELLED` o `REJECTED` MUST responder 409 `ORDER_TRANSITION_CONFLICT`.

#### Scenario: Confirm twice
- **WHEN** Atención confirma dos veces seguidas el pago del mismo pedido `RESERVED` de 1 par
- **THEN** el pedido termina `PAID` con un solo `paidAt`, se publicó un solo `order.paid`, existe un solo movimiento `SALE` y la existencia de la variante bajó una sola vez

#### Scenario: Confirm twice at the same time
- **WHEN** Atención y Gerente confirman a la vez el pago del mismo pedido `RESERVED` de 1 par
- **THEN** el pedido termina `PAID` con un solo `paidAt`, un solo `order.paid` y un solo movimiento `SALE`

#### Scenario: Confirm a confirming order
- **WHEN** se confirma otra vez un pedido que está `CONFIRMING` y su venta se aplica durante la espera
- **THEN** la segunda confirmación espera y devuelve el pedido `PAID`, sin otra venta

#### Scenario: Confirm a cancelled order
- **WHEN** se confirma el pago de un pedido `CANCELLED`
- **THEN** el sistema responde 409 `ORDER_TRANSITION_CONFLICT` y nada cambia

#### Scenario: Confirm a rejected order
- **WHEN** se confirma el pago de un pedido `REJECTED`
- **THEN** el sistema responde 409 `ORDER_TRANSITION_CONFLICT` y nada cambia

#### Scenario: Confirm an order whose lines are all sold
- **WHEN** se confirma el pago de un pedido `EXPIRED` con `SALE_AFTER_CLOSE`, o de uno `RESERVED`, cuyas líneas ya están todas `SOLD`
- **THEN** el pedido queda `PAID` sin motivo de atención y se publica `order.paid`, sin encolar ninguna reserva ni venta

#### Scenario: Confirm while still reserving
- **WHEN** se confirma el pago de un pedido `RESERVING` (con un fake de reservas que todavía no responde) y después su reserva queda `ACTIVE`
- **THEN** el pago queda anotado, y el pedido pasa a `RESERVED` con el motivo de atención `PAYMENT_TO_CONFIRM` para que una persona confirme otra vez

#### Scenario: Confirm again after a crash between freezing and saving
- **WHEN** el proceso cae después de congelar las reservas de un pedido `RESERVED` y antes de guardar el pedido (con un fake que falla al guardar), y Atención confirma otra vez
- **THEN** la segunda confirmación encuentra las reservas congeladas, el pedido pasa a `CONFIRMING` y termina `PAID` sin tomar el camino del pago tardío

### Requirement: A late payment reserves again or opens a case
Si se confirma el pago de un pedido `EXPIRED`, o de uno `RESERVED` cuyas reservas ya no se pueden congelar, el sistema SHALL anotar el pago y apartar de nuevo sus líneas no vendidas en un intento nuevo, liberando antes las del anterior. Si se apartan, MUST volver a `RESERVED` con `PAYMENT_TO_CONFIRM`. Si no, MUST quedar `EXPIRED` con `LATE_PAYMENT_NO_STOCK`, o `STOCK_PROCESSING_FAILED` si la reserva agotó sus reintentos.

#### Scenario: Late payment with the pair free
- **WHEN** Atención confirma el pago de un pedido `EXPIRED` cuyo par sigue libre
- **THEN** el pedido aparta el par en el intento 2, queda `RESERVED` con el pago anotado y `PAYMENT_TO_CONFIRM`, se publican `order.reserved` y `order.attention_required` con `PAYMENT_TO_CONFIRM`, y al confirmar otra vez termina `PAID`

#### Scenario: Late payment without stock
- **WHEN** Atención confirma el pago de un pedido `EXPIRED` cuyo par ya se vendió a otra clienta
- **THEN** el pedido queda `EXPIRED` con `LATE_PAYMENT_NO_STOCK`, se publica `order.attention_required`, y el disponible de la variante, consultado después de vaciar la cola, es 0 y no negativo

#### Scenario: Reserved order whose reservation expired without being swept
- **WHEN** Atención confirma el pago de un pedido `RESERVED` cuya reserva ya pasó su vencimiento (con un reloj inyectado y el barrido apagado) y el par sigue libre
- **THEN** el congelamiento falla, el pedido toma el camino del pago tardío y queda `RESERVED` con una reserva nueva y `PAYMENT_TO_CONFIRM`

#### Scenario: Own reservation does not block the late payment
- **WHEN** el par de un pedido `RESERVED` es el último de su variante, su reserva no se puede congelar y Atención confirma el pago
- **THEN** la reserva vieja se libera antes de procesar la nueva, y el pedido no queda `EXPIRED` con `LATE_PAYMENT_NO_STOCK`

#### Scenario: Partial sale then late payment
- **WHEN** en un pedido de 2 líneas `CONFIRMING` la venta de la línea 1 se aplica y la de la línea 2 se rechaza, después Atención confirma un pago tardío y, con el pedido otra vez `RESERVED`, confirma de nuevo
- **THEN** el intento nuevo solo aparta la línea 2, la línea 1 sigue `SOLD` con una sola venta, y el pedido termina `PAID` con dos movimientos `SALE` en total

### Requirement: A sale is never lost from the order
Una venta aplicada SHALL marcar su línea como vendida en cualquier estado del pedido, sea o no la reserva vigente, y una línea vendida MUST NOT volver a apartarse ni venderse. Si con eso todas las líneas quedan vendidas en `RESERVING` o `RESERVED`, el pedido pasa a `PAID`. En `CANCELLED`, `EXPIRED` o `REJECTED` MUST guardar `SALE_AFTER_CLOSE` y publicar `order.attention_required`.

#### Scenario: Line already held does not close the order
- **WHEN** en un pago tardío, con el pago anotado, el `RESERVE` nuevo de la línea 1 se rechaza con `LINE_ALREADY_HELD` porque la reserva anterior de esa línea se vendió y su `reservation.sold` todavía no llegó
- **THEN** el pedido sigue `RESERVING` sin `LATE_PAYMENT_NO_STOCK`, y cuando llega el `reservation.sold` la línea 1 queda `SOLD` y el pedido vuelve a evaluar su apartado

#### Scenario: Last line sold while reserving or reserved
- **WHEN** llega el `reservation.sold` que deja todas las líneas `SOLD` de un pedido `RESERVING`, y en otra prueba de uno `RESERVED`
- **THEN** cada pedido pasa a `PAID` sin motivo de atención y se publica `order.paid`

#### Scenario: Repeated sale on a paid order
- **WHEN** llega otra vez el `reservation.sold` de una línea de un pedido `PAID`
- **THEN** el pedido no cambia y no publica nada

#### Scenario: Sale that arrives at a closed order
- **WHEN** llega `reservation.sold` de una línea de un pedido `CANCELLED`, y en otra prueba de uno `REJECTED`
- **THEN** la línea queda `SOLD`, el pedido sigue en su estado con `SALE_AFTER_CLOSE` y se publica `order.attention_required`

#### Scenario: Sale that arrives after the sale rejection
- **WHEN** en un pedido de 2 líneas `CONFIRMING` llega primero el rechazo de la venta de la línea 2 y después la venta aplicada de la línea 1
- **THEN** el pedido queda `EXPIRED` con la línea 1 `SOLD`, el motivo `SALE_AFTER_CLOSE` y un `order.attention_required` publicado

### Requirement: An order can be cancelled
Atención o Gerente SHALL poder cancelar un pedido `RESERVING`, `RESERVED` o `EXPIRED`, también con líneas vendidas: queda `CANCELLED` y sus reservas no vendidas se liberan. Cancelar uno `CANCELLED` MUST NOT cambiar nada. Cancelar uno `CONFIRMING`, `PAID` o `REJECTED` MUST responder 409 `ORDER_TRANSITION_CONFLICT`. Con el pago anotado MUST guardar `CANCELLED_WITH_PAYMENT` y publicar `order.attention_required`.

#### Scenario: Cancel a reserved order
- **WHEN** Atención cancela un pedido `RESERVED` de 1 par
- **THEN** el pedido queda `CANCELLED` y el par vuelve al disponible

#### Scenario: Cancel without a claimed payment clears the reason
- **WHEN** Atención cancela un pedido `EXPIRED` con `RESERVING_TIMEOUT` y sin pago anotado
- **THEN** el pedido queda `CANCELLED` sin motivo de atención

#### Scenario: Cancel twice
- **WHEN** Atención cancela dos veces el mismo pedido
- **THEN** la segunda vez recibe el pedido `CANCELLED` sin cambios

#### Scenario: Cancel a paid order
- **WHEN** se cancela un pedido `PAID`
- **THEN** el sistema responde 409 `ORDER_TRANSITION_CONFLICT` y nada cambia

#### Scenario: Cancel a confirming order
- **WHEN** se cancela un pedido `CONFIRMING`
- **THEN** el sistema responde 409 `ORDER_TRANSITION_CONFLICT` y nada cambia

#### Scenario: Cancel a rejected order
- **WHEN** se cancela un pedido `REJECTED`
- **THEN** el sistema responde 409 `ORDER_TRANSITION_CONFLICT` y nada cambia

#### Scenario: Cancel an order with a sold line
- **WHEN** Atención cancela un pedido `EXPIRED` de 2 líneas cuya línea 1 está `SOLD`
- **THEN** el pedido queda `CANCELLED` con `CANCELLED_WITH_PAYMENT`, se publica `order.attention_required`, y la existencia de la línea vendida no vuelve: la devolución es un ingreso manual

#### Scenario: Cancel an order with a claimed payment
- **WHEN** Atención cancela un pedido `RESERVED` con el pago anotado
- **THEN** el pedido queda `CANCELLED` con `CANCELLED_WITH_PAYMENT` y se publica `order.attention_required`

### Requirement: An order expires with its reservation
Cuando vence una reserva vigente de un pedido `RESERVING` o `RESERVED`, el sistema SHALL dejar el pedido `EXPIRED` con el motivo de vencimiento `TTL` y liberar sus demás reservas; con el pago anotado MUST además guardar `EXPIRED_WITH_PAYMENT` y publicar `order.attention_required`. Si el pedido está `CONFIRMING`, MUST quedar `EXPIRED` con `SALE_NOT_APPLIED`, liberar sus reservas no vendidas y abrir un caso.

#### Scenario: Reservation expires
- **WHEN** vence una de las dos reservas de un pedido `RESERVED` (con `RESERVATION_TTL_SECONDS=1`)
- **THEN** el pedido queda `EXPIRED` con `expireReason` `TTL`, `order.expired` lleva ese motivo y la otra reserva queda `RELEASED`

#### Scenario: Reservation expires while the order is still reserving
- **WHEN** en un pedido `RESERVING` de 2 líneas vence la reserva ya `ACTIVE` de la línea 1 mientras la línea 2 sigue esperando
- **THEN** el pedido queda `EXPIRED` con el motivo `TTL` y la reserva de la línea 2 queda `RELEASED` o, si aún no existía, nunca aparta

#### Scenario: Reservation expires with a claimed payment while reserving
- **WHEN** en un pedido `RESERVING` con el pago anotado vence una reserva ya `ACTIVE`
- **THEN** el pedido queda `EXPIRED` con `EXPIRED_WITH_PAYMENT` y se publica `order.attention_required`

#### Scenario: Reservation expires with a claimed payment
- **WHEN** un pedido queda `RESERVED` con `PAYMENT_TO_CONFIRM` tras un pago tardío y nadie lo confirma antes de que venza su reserva (con `RESERVATION_TTL_SECONDS=1`)
- **THEN** el pedido queda `EXPIRED` con `EXPIRED_WITH_PAYMENT`, `order.expired` lleva el motivo `TTL` y se publica `order.attention_required`

#### Scenario: Sale never requested
- **WHEN** un pedido queda `CONFIRMING`, la entrega que pide la venta queda en «necesita revisión» y vence el congelamiento de su reserva (con un reloj inyectado que avanza 15 minutos)
- **THEN** el pedido queda `EXPIRED` con `SALE_NOT_APPLIED` y se publica `order.attention_required`

### Requirement: Orders in transit are reconciled with their reservations
El sistema SHALL revisar, con el periodo del barrido, los pedidos que llevan en `RESERVING` o en `CONFIRMING` más de 120 s (por defecto, configurables por separado), hasta 100 por pasada. MUST leer el estado real de sus reservas y aplicar los hechos que faltan. Un `RESERVING` que sigue sin resolverse MUST quedar `EXPIRED` con `RESERVING_TIMEOUT`, liberando sus reservas. Un `CONFIRMING` con reservas vivas no cambia.

#### Scenario: Sales applied but the fact was lost
- **WHEN** las ventas de un pedido `CONFIRMING` se aplicaron (reservas `SOLD`, stock descontado), la entrega de `reservation.sold` queda en «necesita revisión» y pasan 120 s (con un reloj inyectado)
- **THEN** la conciliación marca las líneas `SOLD` y el pedido termina `PAID` con `order.paid`

#### Scenario: Reservation command never answered
- **WHEN** la entrega de `order.placed` de un pedido queda en «necesita revisión» y pasan 120 s desde que entró en `RESERVING` (con un reloj inyectado)
- **THEN** el pedido queda `EXPIRED` con `RESERVING_TIMEOUT` y deja de contar para el límite de pares

#### Scenario: Confirming with live reservations waits
- **WHEN** un pedido lleva más de 120 s en `CONFIRMING` y sus reservas siguen `FROZEN` sin vencer
- **THEN** la conciliación no lo cambia

#### Scenario: At most 100 per pass
- **WHEN** hay 150 pedidos atascados en `RESERVING` y corre una pasada
- **THEN** la pasada concilia 100 y la siguiente los 50 restantes

### Requirement: Stale or repeated stock facts do not move an order
El pedido SHALL reaccionar solo a los hechos de las reservas vigentes de sus líneas. Un hecho repetido o de un intento anterior MUST NOT cambiar el pedido, salvo una venta aplicada. Un hecho vigente que llega a un pedido `CANCELLED`, `EXPIRED` o `REJECTED` MUST marcar la línea sin cambiar el estado, y una reserva que queda activa para un pedido que ya no la espera MUST liberarse.

#### Scenario: Reservation activated after cancelling
- **WHEN** un pedido se cancela mientras su `RESERVE` todavía estaba en la cola y luego la reserva queda `ACTIVE`
- **THEN** el pedido sigue `CANCELLED`, la línea queda `ACTIVE` y después `RELEASED`, y la reserva queda `RELEASED`

#### Scenario: Facts that arrive at closed orders
- **WHEN** llega un `reservation.rejected` vigente a un pedido `EXPIRED`, un `reservation.released` vigente a uno `REJECTED` y un `reservation.expired` vigente a uno `CANCELLED`
- **THEN** cada línea queda `REJECTED`, `RELEASED` y `EXPIRED` respectivamente, y ningún pedido cambia de estado ni publica eventos

#### Scenario: Repeated fact
- **WHEN** el mismo `reservation.activated` llega dos veces
- **THEN** el pedido cambia una sola vez

#### Scenario: Fact from a previous attempt
- **WHEN** llega `reservation.expired` de la reserva del intento 1 de un pedido que ya está en el intento 2
- **THEN** el pedido no cambia

### Requirement: Cases needing a person are flagged on the order
Cuando un pedido necesita a una persona, el sistema SHALL guardar el motivo y publicar `order.attention_required`: `PAYMENT_TO_CONFIRM`, `LATE_PAYMENT_NO_STOCK`, `SALE_NOT_APPLIED`, `STOCK_PROCESSING_FAILED`, `RESERVING_TIMEOUT`, `EXPIRED_WITH_PAYMENT`, `SALE_AFTER_CLOSE` o `CANCELLED_WITH_PAYMENT`. El motivo MUST limpiarse al confirmar, al llegar a `PAID` o al cancelar sin pago anotado. El pago anotado MUST NOT borrarse.

#### Scenario: Sale not applied
- **WHEN** la venta de un pedido `CONFIRMING` no se aplica porque su reserva ya había vencido
- **THEN** el pedido queda `EXPIRED` con `SALE_NOT_APPLIED` y se publica `order.attention_required`

#### Scenario: Stock processing failed with a claimed payment
- **WHEN** el `RESERVE` de un pago tardío agota sus reintentos (con un decisor de prueba que siempre falla)
- **THEN** el pedido queda `EXPIRED` con `STOCK_PROCESSING_FAILED` y conserva su pago anotado

#### Scenario: Reason cleared by a confirmation
- **WHEN** Atención confirma el pago de un pedido `RESERVED` con `PAYMENT_TO_CONFIRM`
- **THEN** el pedido pasa a `CONFIRMING` sin motivo de atención y conserva la fecha del primer pago anotado

#### Scenario: Cancel with a claimed payment changes the reason
- **WHEN** Atención cancela un pedido `EXPIRED` con `LATE_PAYMENT_NO_STOCK`
- **THEN** el motivo pasa a `CANCELLED_WITH_PAYMENT`

### Requirement: Order events carry no personal data and release what they leave
Cada evento del pedido SHALL llevar su id, número, clienta por identificador, intento y estado resultante, y MUST NOT llevar teléfono ni nombres. `order.cancelled`, `order.rejected`, `order.expired` y el `order.placed` de un intento nuevo MUST llevar en `release` todas las reservas del intento que dejan que no están vendidas, liberadas, vencidas ni rechazadas. `order.expired` MUST llevar su motivo.

#### Scenario: No phone in any order event
- **WHEN** un pedido se crea, se aparta, se confirma, se paga y se publica cada uno de sus eventos
- **THEN** ningún evento lleva el teléfono ni el nombre de la clienta ni el nombre de quien recibe

#### Scenario: Shape of order.placed and order.payment_confirmed
- **WHEN** se crea un pedido de 2 líneas y después se confirma su pago
- **THEN** `order.placed` lleva en `lines` cada reserva con su `reservationId`, `lineNo`, `variantId` y `units`, y `release` vacío; y `order.payment_confirmed` lleva en `lines` las 2 reservas a vender y `confirmedBy` con el id de quien confirmó

#### Scenario: Cancel releases the attempt
- **WHEN** se cancela un pedido de 2 líneas con una reserva `ACTIVE` y otra todavía pedida
- **THEN** `order.cancelled` lleva las dos reservas a liberar

#### Scenario: Paid carries nothing to release
- **WHEN** un pedido llega a `PAID`
- **THEN** `order.paid` no lleva reservas a liberar

### Requirement: The caller learns the outcome in the same request
Crear un pedido y confirmar su pago SHALL esperar un tiempo acotado (5 s por defecto, configurable; un caso de uso MAY pedir una espera menor) a que el pedido salga de `RESERVING` y, al confirmar, de `CONFIRMING`. En un estado estable MUST responder 201 al crear o 200 al confirmar, también si es `REJECTED` o `EXPIRED`. Si la espera se agota, MUST responder 202 con el pedido en tránsito.

#### Scenario: Pair reserved within the wait
- **WHEN** Atención crea un pedido de 1 par con stock, con la cola y el despachador encendidos
- **THEN** recibe 201 con el pedido `RESERVED` y el vencimiento de su reserva

#### Scenario: Wait runs out
- **WHEN** se crea un pedido con `ORDER_SETTLE_WAIT_MS=0` y la cola detenida
- **THEN** recibe 202 con el pedido `RESERVING`, y `GET /orders/:id` devuelve ese pedido `RESERVING`

#### Scenario: Confirmation that runs out of wait
- **WHEN** se confirma el pago de un pedido `RESERVED` con `ORDER_SETTLE_WAIT_MS=0` y la cola detenida
- **THEN** recibe 202 con el pedido `CONFIRMING`

#### Scenario: Shorter wait per call
- **WHEN** se llama al caso de uso de crear pedido con una espera máxima de 0 ms y la cola detenida, con `ORDER_SETTLE_WAIT_MS=5000`
- **THEN** el caso de uso devuelve enseguida el pedido `RESERVING`

#### Scenario: Rejected order in the body
- **WHEN** se crea un pedido de un par sin stock
- **THEN** recibe 201 con el pedido `REJECTED` y el motivo `INSUFFICIENT_STOCK`

#### Scenario: Latency threshold
- **WHEN** se crean 20 pedidos seguidos por `POST /orders`, con stock y con la cola y el despachador encendidos
- **THEN** los 20 responden 201 y el p95 de la duración de la petición es de 2000 ms o menos; si no, la prueba falla

#### Scenario: Late payment answered in the body
- **WHEN** Atención confirma el pago de un pedido `EXPIRED` cuyo par sigue libre
- **THEN** recibe 200 con el pedido `RESERVED` y `PAYMENT_TO_CONFIRM`

#### Scenario: Frozen reservation on an active line
- **WHEN** se consulta un pedido `CONFIRMING` por `GET /orders/:id`
- **THEN** la línea figura `ACTIVE` y su reserva figura `FROZEN` con su fin de congelamiento

### Requirement: Order routes are restricted by role
Crear, confirmar el pago y cancelar un pedido SHALL estar permitidos a Atención y Gerente. Consultar un pedido SHALL estar permitido a Atención y Gerente, y a Despacho solo si está `PAID`, con el contacto para coordinar la entrega. Sin sesión MUST responder 401; con otro rol, 403. Un id inexistente, o un pedido no `PAID` pedido por Despacho, MUST responder 404 `ORDER_NOT_FOUND`.

#### Scenario: Dispatch reads a paid order
- **WHEN** Despacho consulta un pedido `PAID` por su id
- **THEN** recibe el pedido con sus líneas, estado, número y el contacto (teléfono y nombre de la clienta y nombre de quien recibe)

#### Scenario: Dispatch reads an unpaid order
- **WHEN** Despacho consulta un pedido `RESERVED` por su id
- **THEN** recibe 404 `ORDER_NOT_FOUND`, igual que con un id inexistente

#### Scenario: Unknown order id
- **WHEN** Atención consulta, confirma el pago y cancela un id de pedido que no existe
- **THEN** las tres peticiones reciben 404 `ORDER_NOT_FOUND`

#### Scenario: Dispatch tries to confirm
- **WHEN** Despacho intenta confirmar el pago de un pedido
- **THEN** el sistema responde 403 y nada cambia

#### Scenario: No session
- **WHEN** se intenta crear un pedido sin sesión
- **THEN** el sistema responde 401 y no crea nada

### Requirement: The link ref is kept on the order
El pedido SHALL guardar el `ref` del enlace que trajo a la clienta: el del carrito si se crea con un código, o el recibido directamente si se crea sin carrito. Si llegan los dos, MUST mandar el del carrito. Un `ref` que no cumple `^[a-z0-9_-]{1,32}$` MUST rechazarse con 422.

#### Scenario: Ref from the cart
- **WHEN** se crean 10 pedidos desde carritos emitidos con un `ref`
- **THEN** el 100 % de esos pedidos conserva el `ref` de su carrito

#### Scenario: Direct ref without a cart
- **WHEN** se crea un pedido con líneas y el `ref` "live-dic"
- **THEN** el pedido guarda "live-dic"

#### Scenario: Invalid ref on create
- **WHEN** se crea un pedido con el `ref` "Live Dic!"
- **THEN** el sistema responde 422 y no crea nada

#### Scenario: Both refs
- **WHEN** se crea un pedido con un código de carrito emitido con `ref` "live-nov" y además el `ref` "otro"
- **THEN** el pedido guarda "live-nov"

### Requirement: Every new port has a contract test
Cada puerto nuevo de este change SHALL tener una prueba de contrato que MUST correr contra su fake y contra su implementación real sobre Postgres: `StockReservationsRepository`, `ReservationCommandsRepository`, `StockCommandProcessingPort` ampliado, `OrdersRepository`, `CartsRepository`, `CustomersRepository`, `OrderReservationsPort`, `CustomerDirectoryPort`, `CatalogPricingPort`, `SettleWaiterPort` y `ClockPort`.

#### Scenario: Contract suites run on both sides
- **WHEN** se corren las pruebas de contrato del change contra los fakes y contra Postgres
- **THEN** cada uno de esos 11 puertos tiene su suite, las dos variantes pasan y `pnpm check:full` termina sin errores
