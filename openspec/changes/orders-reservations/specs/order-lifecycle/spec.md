# Spec Delta

## Purpose

Llevar cada pedido de una clienta desde que se apartan sus pares hasta que el pago queda confirmado, se cancela, vence o no se pudo apartar, con transiciones explícitas que se pueden repetir sin efectos dobles.

## ADDED Requirements

### Requirement: An order is created with its lines and context
El sistema SHALL crear un pedido con la clienta (por su teléfono), sus líneas numeradas (variante, unidades y precio del servidor al crearlo), la modalidad (`DELIVERY` o `PICKUP`), su origen (`AGENT` o `STAFF`), un `ref` y el nombre de quien recibe opcionales, un número creciente y legible, y su intento. Todo pedido nuevo MUST nacer en `RESERVING`. La petición MUST traer exactamente uno de código de carrito o líneas.

#### Scenario: Order from lines
- **WHEN** Atención crea un pedido con el teléfono de la clienta, 1 par de una variante y `PICKUP`
- **THEN** el pedido nace `RESERVING` con origen `STAFF`, un número mayor que el del pedido anterior, la clienta registrada y el precio actual de la variante en la línea

#### Scenario: Invalid phone
- **WHEN** se crea un pedido con un teléfono que no está en formato E.164
- **THEN** el sistema responde 422 con el error en el campo del teléfono y no crea pedido ni clienta

#### Scenario: Both cart code and lines
- **WHEN** se crea un pedido con un código de carrito y además con líneas
- **THEN** el sistema responde 422 y no crea nada

#### Scenario: Customer kept when the order is refused
- **WHEN** se intenta crear un pedido para un teléfono nuevo y el pedido se rechaza por el límite de pares o por el código del carrito
- **THEN** no existe el pedido, y la clienta queda registrada

### Requirement: Creating an order is idempotent with a key
El sistema SHALL aceptar al crear un pedido una clave de idempotencia opcional (cabecera `Idempotency-Key`, con el formato `^[A-Za-z0-9._:-]{8,64}$`). Con una clave ya usada y el mismo contenido MUST devolver el pedido original en su estado actual, sin crear nada, sin contar para el límite de pares y sin tocar el código del carrito. Con una clave ya usada y otro contenido MUST responder 409 `ORDER_IDEMPOTENCY_CONFLICT`.

#### Scenario: Retry with the same key
- **WHEN** Atención crea un pedido con la clave "pedido-0001", recibe 202 y repite la misma petición con la misma clave
- **THEN** recibe el mismo pedido en su estado actual y existe un solo pedido con un solo conjunto de reservas

#### Scenario: Retry does not count twice for the cap
- **WHEN** se llama al caso de uso de crear pedido con origen `AGENT`, 2 pares y la clave "agente-0001", y se repite la llamada con la misma clave y el mismo contenido
- **THEN** la repetición devuelve el pedido original y no se rechaza con `PAIR_LIMIT_EXCEEDED`

#### Scenario: Same key at the same time with the same cart code
- **WHEN** llegan a la vez dos peticiones de crear pedido con la clave "pedido-0002", el mismo contenido y el mismo código de carrito
- **THEN** existe un solo pedido, las dos peticiones reciben ese pedido y ninguna recibe `CART_CODE_CONSUMED`

#### Scenario: Same key, different content
- **WHEN** se repite la clave "pedido-0001" con otra variante en las líneas
- **THEN** el sistema responde 409 `ORDER_IDEMPOTENCY_CONFLICT` y no crea nada

### Requirement: Use case results carry no personal data
Los resultados de crear, confirmar el pago, cancelar y consultar un pedido en la capa de aplicación SHALL llevar la clienta solo por su identificador y MUST NOT llevar su teléfono ni su nombre. Las rutas del personal MAY agregar el contacto en un paso aparte.

#### Scenario: Whitelist of result keys
- **WHEN** se crea, se confirma, se cancela y se consulta un pedido llamando a los casos de uso
- **THEN** las claves de cada resultado están todas en una lista blanca que incluye el identificador de la clienta y no incluye teléfono ni nombre

#### Scenario: Staff route shows the contact
- **WHEN** Atención consulta un pedido por `GET /orders/:id`
- **THEN** la respuesta incluye el teléfono y el nombre de la clienta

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
- **THEN** el pedido pasa a `PAID` y se publica `order.paid`

### Requirement: A cart is reserved whole or not at all
Si alguna línea de un pedido no se puede apartar, el sistema SHALL dejar el pedido `REJECTED` con el motivo de la reserva y MUST liberar las líneas que sí se apartaron, de modo que al terminar ninguna quede retenida.

#### Scenario: Multi-variant cart with one sold out
- **WHEN** se crea un pedido de 3 variantes, una de ellas sin disponible, y la cola y los eventos terminan de procesarse
- **THEN** el pedido queda `REJECTED` con `INSUFFICIENT_STOCK` y ninguna de las 3 variantes tiene unidades reservadas por ese pedido

#### Scenario: Reservation processing failed without payment
- **WHEN** el `RESERVE` de una línea de un pedido `RESERVING` sin pago anotado agota sus reintentos
- **THEN** el pedido queda `REJECTED` con el motivo `PROCESSING_FAILED` y se liberan sus demás reservas

#### Scenario: Multi-variant cart with stock
- **WHEN** se crea un pedido de 3 variantes con disponible en todas
- **THEN** el pedido queda `RESERVED` con las 3 reservas `ACTIVE`

### Requirement: Each customer has a cap of reserved pairs on agent orders
Para pedidos de origen `AGENT`, el sistema MUST rechazar con 409 `PAIR_LIMIT_EXCEEDED`, sin crear nada, un pedido si las unidades de la clienta en pedidos `RESERVING`, `RESERVED` o `CONFIRMING` más las del nuevo superan el límite (2 por defecto, configurable). Las acciones de una persona del equipo (un pedido de origen `STAFF` o un pago tardío) MUST NOT revisar el límite.

#### Scenario: Third simultaneous pair from the same phone
- **WHEN** se llama a la vez tres veces al caso de uso de crear pedido con origen `AGENT`, 1 par cada vez y el mismo teléfono, contra Postgres
- **THEN** exactamente dos pedidos se crean y el tercero se rechaza con `PAIR_LIMIT_EXCEEDED`, sin crear pedido ni reserva

#### Scenario: Cart over the limit by itself
- **WHEN** se llama al caso de uso de crear pedido con origen `AGENT` y 3 pares para una clienta sin pedidos activos
- **THEN** se rechaza con `PAIR_LIMIT_EXCEEDED` y no se crea nada

#### Scenario: Staff order is not capped
- **WHEN** Atención crea un pedido de 3 pares para una clienta
- **THEN** el pedido se crea y aparta normalmente

#### Scenario: Late payment is not capped
- **WHEN** una clienta tiene 2 pares en pedidos `RESERVED` y Atención confirma el pago tardío de otro pedido suyo `EXPIRED`
- **THEN** el pedido vencido vuelve a apartar sin revisar el límite

### Requirement: Confirming payment is idempotent
Atención o Gerente SHALL poder confirmar el pago de un pedido `RESERVED`: sus reservas no vendidas se congelan todas y el pedido pasa a `CONFIRMING` hasta que el stock confirme la venta. Confirmar un pedido `CONFIRMING` o `PAID` MUST devolverlo sin cambios. Confirmar uno `CANCELLED` o `REJECTED` MUST responder 409 `ORDER_TRANSITION_CONFLICT`.

#### Scenario: Confirm twice
- **WHEN** Atención confirma dos veces el pago del mismo pedido `RESERVED` de 1 par
- **THEN** el pedido termina `PAID`, con un solo `paymentClaimedAt`, un solo movimiento `SALE` y la existencia de la variante bajó una sola vez

#### Scenario: Confirm a cancelled order
- **WHEN** se confirma el pago de un pedido `CANCELLED`
- **THEN** el sistema responde 409 `ORDER_TRANSITION_CONFLICT` y nada cambia

#### Scenario: Confirm a rejected order
- **WHEN** se confirma el pago de un pedido `REJECTED`
- **THEN** el sistema responde 409 `ORDER_TRANSITION_CONFLICT` y nada cambia

#### Scenario: Confirm an order whose lines are all sold
- **WHEN** se confirma el pago de un pedido `EXPIRED` cuyas líneas ya están todas `SOLD`
- **THEN** el pedido queda `PAID` y se publica `order.paid`, sin encolar ninguna reserva ni venta

#### Scenario: Confirm while still reserving
- **WHEN** se confirma el pago de un pedido `RESERVING` (con un fake de reservas que todavía no responde) y después su reserva queda `ACTIVE`
- **THEN** el pago queda anotado, y el pedido pasa a `RESERVED` con el motivo de atención `PAYMENT_TO_CONFIRM` para que una persona confirme otra vez

### Requirement: A late payment reserves again or opens a case
Si se confirma el pago de un pedido `EXPIRED`, o de uno `RESERVED` cuyas reservas ya no se pueden congelar, el sistema SHALL anotar el pago y apartar de nuevo sus líneas no vendidas en un intento nuevo, liberando antes las reservas del intento anterior. Si se apartan, el pedido MUST volver a `RESERVED` con `PAYMENT_TO_CONFIRM`. Si no, MUST quedar `EXPIRED` con `LATE_PAYMENT_NO_STOCK`. Los dos casos publican `order.attention_required`.

#### Scenario: Late payment with the pair free
- **WHEN** Atención confirma el pago de un pedido `EXPIRED` cuyo par sigue libre
- **THEN** el pedido vuelve a apartar el par en el intento 2, queda `RESERVED` con el pago anotado y `PAYMENT_TO_CONFIRM`, y al confirmar otra vez termina `PAID`

#### Scenario: Late payment without stock
- **WHEN** Atención confirma el pago de un pedido `EXPIRED` cuyo par ya se vendió a otra clienta
- **THEN** el pedido queda `EXPIRED` con `LATE_PAYMENT_NO_STOCK`, se publica `order.attention_required` y el disponible nunca baja de 0

#### Scenario: Reserved order whose reservation expired without being swept
- **WHEN** Atención confirma el pago de un pedido `RESERVED` cuya reserva ya pasó su vencimiento pero el barrido todavía no la procesó, y el par sigue libre
- **THEN** el congelamiento falla, el pedido toma el camino del pago tardío y queda `RESERVED` con una reserva nueva y `PAYMENT_TO_CONFIRM`

#### Scenario: Own reservation does not block the late payment
- **WHEN** el par de un pedido `RESERVED` es el último de su variante, su reserva no se puede congelar y Atención confirma el pago
- **THEN** la reserva vieja se libera antes de procesar la nueva, y el pedido no queda `EXPIRED` con `LATE_PAYMENT_NO_STOCK`

#### Scenario: Partial sale then late payment
- **WHEN** en un pedido de 2 líneas `CONFIRMING` la venta de la línea 1 se aplica y la de la línea 2 se rechaza, y después Atención confirma un pago tardío
- **THEN** el intento nuevo solo aparta la línea 2 y la línea 1 sigue `SOLD` con una sola venta

### Requirement: A sale is never lost from the order
Una venta aplicada SHALL marcar su línea como vendida en cualquier estado del pedido, sea o no la reserva vigente de esa línea, y una línea vendida MUST NOT volver a apartarse ni venderse. Si el pedido ya está `CANCELLED`, `EXPIRED` o `REJECTED`, MUST además guardar el motivo `SALE_AFTER_CLOSE` y publicar `order.attention_required`.

#### Scenario: Line already held does not close the order
- **WHEN** en un pago tardío el `RESERVE` nuevo de la línea 1 se rechaza con `LINE_ALREADY_HELD` porque la reserva anterior de esa línea se vendió y su `reservation.sold` todavía no llegó
- **THEN** el pedido sigue `RESERVING` sin `LATE_PAYMENT_NO_STOCK`, y cuando llega el `reservation.sold` la línea 1 queda `SOLD` y el pedido vuelve a evaluar su apartado

#### Scenario: Sale that arrives at a cancelled order
- **WHEN** llega `reservation.sold` de una línea de un pedido `CANCELLED`
- **THEN** la línea queda `SOLD`, el pedido sigue `CANCELLED` con `SALE_AFTER_CLOSE` y se publica `order.attention_required`

#### Scenario: Sale that arrives after the sale rejection
- **WHEN** en un pedido de 2 líneas `CONFIRMING` llega primero el rechazo de la venta de la línea 2 y después la venta aplicada de la línea 1
- **THEN** el pedido queda `EXPIRED` con la línea 1 `SOLD`, el motivo `SALE_AFTER_CLOSE` y un `order.attention_required` publicado

### Requirement: An order can be cancelled
Atención o Gerente SHALL poder cancelar un pedido `RESERVING`, `RESERVED` o `EXPIRED`, también con líneas vendidas: queda `CANCELLED` y sus reservas no vendidas se liberan. Cancelar uno `CANCELLED` MUST NOT cambiar nada. Cancelar uno `CONFIRMING`, `PAID` o `REJECTED` MUST responder 409 `ORDER_TRANSITION_CONFLICT`. Con el pago anotado MUST guardar `CANCELLED_WITH_PAYMENT` y publicar `order.attention_required`.

#### Scenario: Cancel a reserved order
- **WHEN** Atención cancela un pedido `RESERVED` de 1 par
- **THEN** el pedido queda `CANCELLED` y el par vuelve al disponible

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
Cuando vence una reserva vigente de un pedido `RESERVING` o `RESERVED`, el sistema SHALL dejar el pedido `EXPIRED` con el motivo `TTL` y liberar sus demás reservas; con el pago anotado MUST además guardar `EXPIRED_WITH_PAYMENT` y publicar `order.attention_required`. Si el pedido está `CONFIRMING`, MUST quedar `EXPIRED` con `SALE_NOT_APPLIED`, liberar sus reservas no vendidas y publicar `order.attention_required`.

#### Scenario: Reservation expires
- **WHEN** vence una de las dos reservas de un pedido `RESERVED`
- **THEN** el pedido queda `EXPIRED`, `order.expired` lleva el motivo `TTL` y la otra reserva se libera

#### Scenario: Reservation expires while the order is still reserving
- **WHEN** en un pedido `RESERVING` de 2 líneas vence la reserva ya `ACTIVE` de la línea 1 mientras la línea 2 sigue esperando
- **THEN** el pedido queda `EXPIRED` con el motivo `TTL` y la reserva de la línea 2 se libera

#### Scenario: Reservation expires with a claimed payment
- **WHEN** un pedido queda `RESERVED` con `PAYMENT_TO_CONFIRM` tras un pago tardío y nadie lo confirma antes de que venza su reserva
- **THEN** el pedido queda `EXPIRED` con `EXPIRED_WITH_PAYMENT`, `order.expired` lleva el motivo `TTL` y se publica `order.attention_required`

#### Scenario: Sale never requested
- **WHEN** un pedido queda `CONFIRMING`, la entrega que pide la venta queda en «necesita revisión» y vence el congelamiento de su reserva (con un reloj inyectado)
- **THEN** el pedido queda `EXPIRED` con `SALE_NOT_APPLIED` y se publica `order.attention_required`

### Requirement: An order stuck reserving expires
El sistema SHALL revisar con el periodo del barrido los pedidos `RESERVING` y MUST dejar `EXPIRED`, con el motivo `RESERVING_TIMEOUT`, liberando sus reservas y publicando `order.attention_required`, los que llevan en ese estado más de 120 s (por defecto, configurable) desde que empezó su intento.

#### Scenario: Reservation command never answered
- **WHEN** la entrega de `order.placed` de un pedido queda en «necesita revisión» y pasan 120 s desde que empezó su intento (con un reloj inyectado)
- **THEN** el pedido queda `EXPIRED` con `RESERVING_TIMEOUT` y deja de contar para el límite de pares

### Requirement: Stale or repeated stock facts do not move an order
El pedido SHALL reaccionar solo a los hechos de las reservas vigentes de sus líneas. Un hecho repetido o de un intento anterior MUST NOT cambiar el pedido, salvo una venta aplicada. Una reserva que queda activa para un pedido que ya no la espera MUST liberarse.

#### Scenario: Reservation activated after cancelling
- **WHEN** un pedido se cancela mientras su `RESERVE` todavía estaba en la cola y luego la reserva queda `ACTIVE`
- **THEN** el pedido sigue `CANCELLED` y la reserva queda `RELEASED`

#### Scenario: Repeated fact
- **WHEN** el mismo `reservation.activated` llega dos veces
- **THEN** el pedido cambia una sola vez

#### Scenario: Fact from a previous attempt
- **WHEN** llega `reservation.expired` de la reserva del intento 1 de un pedido que ya está en el intento 2
- **THEN** el pedido no cambia

### Requirement: Cases needing a person are flagged on the order
Cuando un pedido necesita a una persona, el sistema SHALL guardar el motivo en el pedido y publicar `order.attention_required` con el pedido y el motivo: `PAYMENT_TO_CONFIRM`, `LATE_PAYMENT_NO_STOCK`, `SALE_NOT_APPLIED`, `STOCK_PROCESSING_FAILED`, `RESERVING_TIMEOUT`, `EXPIRED_WITH_PAYMENT`, `SALE_AFTER_CLOSE` o `CANCELLED_WITH_PAYMENT`. El motivo MUST limpiarse solo cuando una persona confirma o cancela con éxito, y el pago anotado MUST NOT borrarse.

#### Scenario: Sale not applied
- **WHEN** la venta de un pedido `CONFIRMING` no se aplica porque su reserva ya había vencido
- **THEN** el pedido queda `EXPIRED` con `SALE_NOT_APPLIED` y se publica `order.attention_required`

#### Scenario: Stock processing failed with a claimed payment
- **WHEN** el `RESERVE` de un pago tardío agota sus reintentos
- **THEN** el pedido queda `EXPIRED` con `STOCK_PROCESSING_FAILED` y conserva su pago anotado

#### Scenario: Reason cleared by a confirmation
- **WHEN** Atención confirma el pago de un pedido `RESERVED` con `PAYMENT_TO_CONFIRM`
- **THEN** el pedido pasa a `CONFIRMING` sin motivo de atención y conserva la fecha del primer pago anotado

### Requirement: Order events carry no personal data and release what they leave
Cada evento del pedido SHALL llevar su id, número, clienta por identificador, intento y estado resultante, y MUST NOT llevar teléfono ni nombre. Todo evento que deja al pedido en un estado final, en `EXPIRED` o en un intento nuevo MUST llevar todas las reservas del intento que no están vendidas, liberadas, vencidas ni rechazadas. `order.expired` MUST llevar su motivo.

#### Scenario: No phone in any order event
- **WHEN** un pedido se crea, se aparta, se confirma, se paga y se publica cada uno de sus eventos
- **THEN** ningún evento lleva el teléfono ni el nombre de la clienta

#### Scenario: Cancel releases the attempt
- **WHEN** se cancela un pedido de 2 líneas con una reserva `ACTIVE` y otra todavía pedida
- **THEN** `order.cancelled` lleva las dos reservas a liberar

### Requirement: The caller learns the outcome in the same request
Crear un pedido y confirmar su pago SHALL esperar un tiempo acotado (5 s por defecto, configurable) a que el pedido salga de `RESERVING` y, al confirmar, también de `CONFIRMING`. Si llega a un estado estable, MUST responder 201 al crear o 200 al confirmar, también si es `REJECTED` o `EXPIRED`. Si la espera se agota, MUST responder 202 con el pedido en tránsito.

#### Scenario: Pair reserved within the wait
- **WHEN** Atención crea un pedido de 1 par con stock y la cola y los eventos funcionan
- **THEN** recibe 201 con el pedido `RESERVED` y el vencimiento de su reserva

#### Scenario: Wait runs out
- **WHEN** se crea un pedido con `ORDER_SETTLE_WAIT_MS=0` y la cola detenida
- **THEN** recibe 202 con el pedido `RESERVING` y luego puede consultarlo por su id

#### Scenario: Rejected order in the body
- **WHEN** se crea un pedido de un par sin stock
- **THEN** recibe 201 con el pedido `REJECTED` y el motivo `INSUFFICIENT_STOCK`

#### Scenario: Latency threshold
- **WHEN** se crean 20 pedidos seguidos por `POST /orders`, con stock y con la cola y el despachador encendidos
- **THEN** los 20 responden 201 y el p95 de la duración de la petición es de 2000 ms o menos; si no, la prueba falla

#### Scenario: Late payment answered in the body
- **WHEN** Atención confirma el pago de un pedido `EXPIRED` cuyo par sigue libre
- **THEN** recibe 200 con el pedido `RESERVED` y `PAYMENT_TO_CONFIRM`

### Requirement: Order routes are restricted by role
Crear, confirmar el pago y cancelar un pedido SHALL estar permitidos a Atención y Gerente. Consultar un pedido SHALL estar permitido a Atención y Gerente, y a Despacho solo si el pedido está `PAID`. Sin sesión MUST responder 401; con otro rol, 403. Despacho que consulta un pedido que no está `PAID` MUST recibir 404 `ORDER_NOT_FOUND`.

#### Scenario: Dispatch reads a paid order
- **WHEN** Despacho consulta un pedido `PAID` por su id
- **THEN** recibe el pedido con sus líneas, estado y número

#### Scenario: Dispatch reads an unpaid order
- **WHEN** Despacho consulta un pedido `RESERVED` por su id
- **THEN** recibe 404 `ORDER_NOT_FOUND`, igual que con un id inexistente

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

#### Scenario: Both refs
- **WHEN** se crea un pedido con un código de carrito emitido con `ref` "live-nov" y además el `ref` "otro"
- **THEN** el pedido guarda "live-nov"

### Requirement: Every new port has a contract test
Cada puerto nuevo de reservas, pedidos, carritos y clientas, y el reloj del servidor compartido, SHALL tener una prueba de contrato que MUST correr contra su fake y contra su implementación real sobre Postgres. El conjunto de verificaciones del repositorio MUST pasar con estas pruebas incluidas.

#### Scenario: Contract suites run on both sides
- **WHEN** se corren las pruebas de contrato del change contra los fakes y contra Postgres
- **THEN** cada puerto nuevo tiene su suite, las dos variantes pasan y `pnpm check:full` termina sin errores
