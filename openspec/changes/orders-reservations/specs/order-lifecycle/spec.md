# Spec Delta

## Purpose

Llevar cada pedido de una clienta desde que se apartan sus pares hasta que el pago queda confirmado, se cancela, vence o no se pudo apartar, con transiciones explícitas que se pueden repetir sin efectos dobles.

## ADDED Requirements

### Requirement: An order is created with its lines and context
El sistema SHALL crear un pedido con la clienta (por su teléfono), sus líneas numeradas (variante, unidades y precio del servidor al crearlo), la modalidad (`DELIVERY` o `PICKUP`), su origen (`AGENT` o `STAFF`), un `ref` y el nombre de quien recibe opcionales, quién lo creó (nadie si fue el agente), un número creciente y legible, y su intento. Todo pedido nuevo MUST nacer en `RESERVING` con el intento 1. La petición MUST traer exactamente uno de código de carrito o líneas.

#### Scenario: Order from lines
- **WHEN** Atención crea un pedido con el teléfono de la clienta, 1 par de una variante y `PICKUP`
- **THEN** el pedido nace `RESERVING` con origen `STAFF`, intento 1, `createdBy` con el id de esa persona, un número mayor que el del pedido anterior, la clienta registrada y el precio actual de la variante en la línea

#### Scenario: Agent order has no creator
- **WHEN** se llama al caso de uso de crear pedido con origen `AGENT`
- **THEN** el pedido tiene `createdBy` nulo

#### Scenario: Invalid phone
- **WHEN** se crea un pedido con un teléfono que no está en formato E.164
- **THEN** el sistema responde 422 con el error en `customer.phone` y no crea pedido ni clienta

#### Scenario: Both cart code and lines
- **WHEN** se crea un pedido con un código de carrito y además con líneas
- **THEN** el sistema responde 422 con el error en `cartCode` y no crea nada

#### Scenario: Neither cart code nor lines
- **WHEN** se crea un pedido sin código de carrito y sin líneas
- **THEN** el sistema responde 422 con el error en `cartCode` y no crea nada

### Requirement: Order requests are validated by shape and by field
Una forma inválida del cuerpo (tipos que no corresponden) MUST responder 400. Una regla de negocio incumplida MUST responder 422 con el campo que la incumple. En los escenarios de esta capacidad, toda petición de crear lleva una clave de idempotencia nueva salvo que el escenario diga otra cosa.

#### Scenario: Body with the wrong shape
- **WHEN** se crea un pedido cuyo campo `lines` es un texto en lugar de una lista
- **THEN** el sistema responde 400 y no crea nada

#### Scenario: Customer kept when the order is refused by the cap
- **WHEN** se llama al caso de uso con origen `AGENT` para un teléfono nuevo y 3 pares, y se rechaza con `PAIR_LIMIT_EXCEEDED`
- **THEN** no existe el pedido, y la clienta queda registrada

#### Scenario: Customer kept when the order is refused by the cart code
- **WHEN** se crea un pedido para un teléfono nuevo con un código de carrito ya consumido
- **THEN** el sistema responde 409 `CART_CODE_CONSUMED`, no existe el pedido nuevo, y la clienta queda registrada

### Requirement: An order only takes available variants
Al crear un pedido, cada variante, venga en las líneas o en un carrito emitido antes, MUST existir, estar activa y estar publicada (la variante, su producto y su categoría activos). Si alguna no lo cumple, el sistema MUST responder 422 con el error en `lines[i].variantId` o, si viene de un carrito, en `cartLines[i].variantId`, donde `i` es el índice de la línea; no crear nada y no gastar el código del carrito.

#### Scenario: Unavailable variant in the lines
- **WHEN** Atención crea un pedido de 2 líneas y la segunda es una variante inactiva
- **THEN** el sistema responde 422 con el error en `lines[1].variantId` y no existe ningún pedido nuevo

#### Scenario: Variant unpublished after the cart was issued
- **WHEN** se crea un pedido con un código vigente de un carrito de 2 líneas cuya segunda variante pertenece a un producto que se desactivó después de emitirlo
- **THEN** el sistema responde 422 con el error en `cartLines[1].variantId`, no crea el pedido y leer el código devuelve sus líneas, sin el estado `CONSUMED`

### Requirement: Creating an order requires an idempotency key
El sistema MUST exigir una clave de idempotencia al crear un pedido (cabecera `Idempotency-Key` en la ruta, campo del comando en el caso de uso, también con origen `AGENT`), con formato `^[A-Za-z0-9._:-]{8,64}$`. Sin clave o con otro formato MUST responder 422 en `idempotencyKey` y no crear nada.

#### Scenario: Missing key
- **WHEN** Atención crea un pedido sin la cabecera `Idempotency-Key`
- **THEN** el sistema responde 422 con el error en `idempotencyKey` y no crea pedido

#### Scenario: Invalid key format
- **WHEN** se crea un pedido con la cabecera `Idempotency-Key` "corta"
- **THEN** el sistema responde 422 con el error en `idempotencyKey` y no crea nada

### Requirement: Repeating a key returns the same order
Con una clave ya usada y el mismo contenido, el sistema MUST devolver el pedido original, sin crear nada, sin contar para el límite y sin tocar el código: 200 si está estable, 202 si sigue en tránsito. Con otro contenido MUST responder 409 `ORDER_IDEMPOTENCY_CONFLICT`.

#### Scenario: Retry with the same key
- **WHEN** Atención crea un pedido con la clave "pedido-0001", recibe 202 y repite la misma petición con la misma clave cuando el pedido ya está `RESERVED`
- **THEN** recibe 200 con el mismo pedido `RESERVED`, y existe un solo pedido con una sola reserva por línea

#### Scenario: Retry while the order is still in transit
- **WHEN** con la cola detenida y `ORDER_SETTLE_WAIT_MS=0` (puesto con `startApp({ env })`), Atención crea un pedido con la clave "pedido-0004" y repite la misma petición
- **THEN** las dos respuestas traen el mismo pedido `RESERVING`: la primera con 202 y la segunda con 202, y existe un solo pedido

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
El pedido SHALL estar en `RESERVING`, `RESERVED`, `CONFIRMING`, `PAID`, `CANCELLED`, `EXPIRED` o `REJECTED`. `RESERVING` y `CONFIRMING` esperan la respuesta del stock; los demás son estables. `PAID`, `CANCELLED` y `REJECTED` MUST ser finales. Una acción sobre un estado que no la acepta MUST NOT cambiar nada, salvo confirmar el pago de un pedido `RESERVING`, que anota el pago sin cambiar el estado. Cada cambio de estado MUST fijar `statusSince`.

#### Scenario: Pairs reserved
- **WHEN** todas las reservas de un pedido `RESERVING` quedan `ACTIVE`
- **THEN** el pedido pasa a `RESERVED` y se publica `order.reserved`

#### Scenario: Sale applied
- **WHEN** todas las ventas de un pedido `CONFIRMING` quedan aplicadas
- **THEN** el pedido pasa a `PAID` sin motivo de atención y se publica `order.paid`

### Requirement: An order decides with the real state of its reservations
Un aviso de reserva SHALL ser solo la señal para conciliar: el pedido MUST decidir con el estado real de todas las reservas de su titular, leídas en una sola lectura, y no con el contenido del aviso. Una conciliación que no cambia el estado MUST NOT publicar eventos de estado ni mover `statusSince`. En los escenarios, «concilia con» describe las reservas que devuelve esa lectura (un fake en la prueba de aplicación), y «con pago» es que el pedido tiene el pago anotado.

#### Scenario: The notice content is not used
- **WHEN** el suscriptor de pedidos recibe un `reservation.activated` de la línea 1 de un pedido `RESERVED` sin pago, y la lectura de ese momento trae esa reserva ya `EXPIRED`
- **THEN** el pedido queda `EXPIRED` con `expireReason` `TTL`, como indica el estado leído y no el aviso

### Requirement: Order lines follow their reservations
Por cada línea, si alguna reserva del titular para esa línea está `SOLD`, la línea MUST quedar `SOLD` con esa reserva, sea o no la vigente; si no, MUST tomar el estado de su reserva vigente (`ACTIVE` o `FROZEN` cuentan como `ACTIVE`), y sin fila no cambia. El estado de una línea MUST solo avanzar y `SOLD` MUST NOT retroceder; solo un intento nuevo reinicia las líneas no vendidas.

#### Scenario: Line without a row does not change
- **WHEN** un pedido `RESERVING` de 2 líneas, con 30 s en ese estado, concilia con la línea 1 `ACTIVE` y la línea 2 sin fila
- **THEN** la línea 1 queda `ACTIVE` y la línea 2 sigue `REQUESTED`

#### Scenario: A sold line never goes back
- **WHEN** un pedido `CONFIRMING` con la línea 1 `SOLD` concilia con una lectura vieja en la que la reserva de la línea 1 estaba `FROZEN`
- **THEN** la línea 1 sigue `SOLD`

### Requirement: A reserving order is decided by its lines
Un pedido `RESERVING` MUST aplicar la primera regla que se cumpla: todas las líneas `SOLD`, `PAID`; alguna no vendida `REJECTED`, `REJECTED` con su motivo sin pago, o `EXPIRED` con pago (`LATE_PAYMENT_NO_STOCK` si el motivo es `INSUFFICIENT_STOCK`, si no `STOCK_PROCESSING_FAILED`); alguna `EXPIRED` o `RELEASED`, `EXPIRED` con `TTL`; todas las no vendidas `ACTIVE`, `RESERVED`; 120 s o más en `RESERVING` (configurable), `EXPIRED` con `RESERVING_TIMEOUT`.

#### Scenario: Reserving, all lines sold
- **WHEN** un pedido `RESERVING` de 2 líneas concilia con las dos reservas vigentes `SOLD`
- **THEN** el pedido queda `PAID` con `paidAt`, sin motivo de atención, y se publica `order.paid`

#### Scenario: Reserving, a line rejected without payment
- **WHEN** un pedido `RESERVING` sin pago concilia con la línea 1 `ACTIVE` y la línea 2 `REJECTED` con `INSUFFICIENT_STOCK`
- **THEN** el pedido queda `REJECTED` con `INSUFFICIENT_STOCK`, se publica `order.rejected` y su `release` lleva la reserva de la línea 1

#### Scenario: Reserving, a line rejected for stock with payment
- **WHEN** un pedido `RESERVING` con pago concilia con la línea 1 `REJECTED` con `INSUFFICIENT_STOCK`
- **THEN** el pedido queda `EXPIRED` con `LATE_PAYMENT_NO_STOCK`, conserva el pago anotado y se publican `order.expired` y `order.attention_required` con ese motivo

#### Scenario: Reserving, a line rejected by processing with payment
- **WHEN** un pedido `RESERVING` con pago concilia con la línea 1 `REJECTED` con `PROCESSING_FAILED`
- **THEN** el pedido queda `EXPIRED` con `STOCK_PROCESSING_FAILED` y se publica `order.attention_required`

#### Scenario: Reserving, line held by a live reservation of a previous attempt
- **WHEN** un pedido `RESERVING` con pago, en el intento 2, concilia con la reserva vigente de la línea 1 `REJECTED` con `LINE_ALREADY_HELD` y la reserva del intento 1 de esa línea todavía `ACTIVE` (su liberación falló)
- **THEN** la línea 1 queda `REJECTED`, el pedido queda `EXPIRED` con `STOCK_PROCESSING_FAILED`, y el `release` de `order.expired` lleva la reserva del intento 1

#### Scenario: Reserving, line held by a sold reservation of a previous attempt
- **WHEN** un pedido `RESERVING` con pago de 2 líneas, en el intento 2, concilia con la reserva vigente de la línea 1 `REJECTED` con `LINE_ALREADY_HELD`, la reserva del intento 1 de esa línea `SOLD`, y la reserva vigente de la línea 2 `ACTIVE`
- **THEN** la línea 1 queda `SOLD` con la reserva del intento 1, el pedido queda `RESERVED` con `PAYMENT_TO_CONFIRM` y no recibe `LATE_PAYMENT_NO_STOCK`

#### Scenario: Reserving, a reservation expired without payment
- **WHEN** un pedido `RESERVING` de 2 líneas sin pago concilia con la línea 1 `EXPIRED` y la línea 2 sin fila (su `RESERVE` sigue en cola)
- **THEN** el pedido queda `EXPIRED` con `expireReason` `TTL`, se publica `order.expired` con el motivo `TTL` y su `release` lleva la reserva de la línea 2

#### Scenario: Reserving, a reservation expired with payment
- **WHEN** un pedido `RESERVING` con pago concilia con la línea 1 `EXPIRED`
- **THEN** el pedido queda `EXPIRED` con `expireReason` `TTL` y `EXPIRED_WITH_PAYMENT`, y se publica `order.attention_required`

#### Scenario: Reserving, a reservation released
- **WHEN** un pedido `RESERVING` sin pago concilia con la línea 1 `RELEASED`
- **THEN** el pedido queda `EXPIRED` con `expireReason` `TTL`

#### Scenario: Reserving, all unsold lines active without payment
- **WHEN** un pedido `RESERVING` sin pago concilia con la línea 1 `ACTIVE` y la línea 2 `FROZEN`
- **THEN** las dos líneas quedan `ACTIVE`, el pedido queda `RESERVED`, se publica `order.reserved` y no se publica `order.attention_required`

#### Scenario: Reserving, all unsold lines active with payment
- **WHEN** un pedido `RESERVING` con pago concilia con todas sus reservas vigentes `ACTIVE`
- **THEN** el pedido queda `RESERVED` con `PAYMENT_TO_CONFIRM` y se publican `order.reserved` y `order.attention_required` con `PAYMENT_TO_CONFIRM`

#### Scenario: Reserving past its deadline
- **WHEN** un pedido lleva en `RESERVING` exactamente 120 s según un reloj inyectado y concilia con la línea 1 `ACTIVE` y la línea 2 sin fila
- **THEN** el pedido queda `EXPIRED` con `RESERVING_TIMEOUT`, se publican `order.expired` y `order.attention_required`, y el `release` lleva las reservas de las dos líneas

#### Scenario: Reserving, nothing decided yet
- **WHEN** un pedido lleva 119 s en `RESERVING` según un reloj inyectado y concilia con la línea 1 `ACTIVE` y la línea 2 sin fila
- **THEN** la línea 1 queda `ACTIVE`, el pedido sigue `RESERVING`, no se publica ningún evento y `statusSince` no cambia

### Requirement: A reserved or confirming order is decided by its lines
Un pedido `RESERVED` MUST pasar a `PAID` si todas sus líneas están `SOLD`, y a `EXPIRED` con `TTL` si alguna no vendida está `EXPIRED`, `RELEASED` o `REJECTED`. Un pedido `CONFIRMING` MUST pasar a `PAID` si todas están `SOLD`, y a `EXPIRED` con `SALE_NOT_APPLIED` si alguna no vendida está `EXPIRED`, `RELEASED` o `REJECTED`, o su venta falló. Todo paso a `PAID` MUST fijar `paidAt` y limpiar los motivos de atención y de vencimiento.

#### Scenario: Reserved, all lines sold
- **WHEN** en una prueba de dominio, con el estado construido (las rutas no llegan a él), un pedido `RESERVED` concilia con todas sus reservas `SOLD`
- **THEN** el pedido queda `PAID` y se publica `order.paid`

#### Scenario: Reserved, a reservation ended without payment
- **WHEN** un pedido `RESERVED` de 2 líneas sin pago concilia, en tres pruebas, con la línea 1 `EXPIRED`, `RELEASED` y `REJECTED`, y la línea 2 `ACTIVE`
- **THEN** en las tres el pedido queda `EXPIRED` con `expireReason` `TTL`, se publica `order.expired` y su `release` lleva la reserva de la línea 2

#### Scenario: Reserved, a reservation expired with payment
- **WHEN** un pedido `RESERVED` con pago y `PAYMENT_TO_CONFIRM` concilia con la línea 1 `EXPIRED`
- **THEN** el pedido queda `EXPIRED` con `expireReason` `TTL` y `EXPIRED_WITH_PAYMENT`, y se publica `order.attention_required`

#### Scenario: Reserved, reservations alive
- **WHEN** un pedido `RESERVED` concilia con sus reservas `ACTIVE` y `FROZEN`
- **THEN** el pedido no cambia, no se publica ningún evento y `statusSince` no cambia

#### Scenario: Confirming, all lines sold
- **WHEN** un pedido `CONFIRMING` de 2 líneas concilia con las dos reservas `SOLD`
- **THEN** el pedido queda `PAID` y se publica `order.paid`

#### Scenario: Confirming, a reservation ended
- **WHEN** un pedido `CONFIRMING` de 2 líneas concilia, en tres pruebas, con la línea 1 `SOLD` y la línea 2 `EXPIRED`, `RELEASED` y `REJECTED`
- **THEN** en las tres el pedido queda `EXPIRED` con `SALE_NOT_APPLIED`, la línea 1 queda `SOLD`, y se publican `order.expired` y `order.attention_required`

#### Scenario: Confirming, a sale failed
- **WHEN** un pedido `CONFIRMING` concilia con su reserva `FROZEN` marcada con la venta fallida
- **THEN** el pedido queda `EXPIRED` con `SALE_NOT_APPLIED`, se publica `order.attention_required`, y el `release` de `order.expired` lleva esa reserva

#### Scenario: Confirming, sales on their way
- **WHEN** un pedido `CONFIRMING` concilia con la línea 1 `SOLD` y la línea 2 `FROZEN` sin venta fallida
- **THEN** la línea 1 queda `SOLD`, el pedido sigue `CONFIRMING`, no se publica ningún evento de estado y `statusSince` no cambia

### Requirement: A closed or expired order records late sales
Un pedido `PAID` MUST NOT cambiar al conciliar. Un `CANCELLED` o `REJECTED` MUST NOT cambiar de estado, pero si una línea pasó a `SOLD` en esa conciliación MUST guardar `SALE_AFTER_CLOSE` y publicar `order.attention_required`. Un `EXPIRED` MUST pasar a `PAID` si todas sus líneas están `SOLD`; si no, y una línea pasó a `SOLD` ahora, guarda `SALE_AFTER_CLOSE` y publica el aviso.

#### Scenario: Paid does not change
- **WHEN** un pedido `PAID` concilia con sus reservas `SOLD`
- **THEN** el pedido no cambia y no se publica ningún evento

#### Scenario: Sale after a cancelled or rejected order
- **WHEN** un pedido `CANCELLED`, y en otra prueba uno `REJECTED`, concilia con la reserva de la línea 1 `SOLD` cuando la línea 1 no estaba `SOLD`
- **THEN** la línea 1 queda `SOLD`, el pedido sigue en su estado con `SALE_AFTER_CLOSE` y se publica un solo `order.attention_required`

#### Scenario: Other changes on a closed order
- **WHEN** un pedido `CANCELLED` concilia con la línea 1 `RELEASED`, y en otra prueba uno `REJECTED` con la línea 1 `EXPIRED`
- **THEN** cada línea toma ese estado, el pedido no cambia de estado y no se publica ningún evento

#### Scenario: Expired order with all lines sold
- **WHEN** un pedido `EXPIRED` de 2 líneas, con la línea 1 `SOLD`, concilia con la reserva de la línea 2 `SOLD`
- **THEN** el pedido queda `PAID` con `paidAt`, sin motivo de atención ni de vencimiento, y se publica `order.paid`

#### Scenario: Sale after an expired order
- **WHEN** un pedido `EXPIRED` con `SALE_NOT_APPLIED` de 2 líneas concilia con la línea 1 `SOLD` y la línea 2 `EXPIRED`
- **THEN** la línea 1 queda `SOLD`, el pedido sigue `EXPIRED` con `SALE_AFTER_CLOSE` y se publica `order.attention_required`

#### Scenario: Expired order without news
- **WHEN** un pedido `EXPIRED` concilia con las mismas reservas que ya tenía
- **THEN** el pedido no cambia y no se publica ningún evento

### Requirement: Stale, repeated or orphan notices are harmless
Una lectura vieja, un aviso repetido o un aviso de un intento anterior MUST dejar el pedido igual que una sola lectura actual. Un aviso que no corresponde a ningún pedido MUST registrarse y MUST NOT fallar la entrega.

#### Scenario: Stale read applied after a newer one
- **WHEN** un pedido `RESERVED` concilia primero con su reserva `EXPIRED` y después con una lectura anterior en la que la reserva estaba `ACTIVE`
- **THEN** el pedido queda `EXPIRED` tras la primera, la segunda no cambia la línea ni el pedido, y se publicó un solo `order.expired`

#### Scenario: Repeated notice
- **WHEN** el suscriptor de pedidos recibe dos entregas del mismo `reservation.activated` de la última línea de un pedido `RESERVING`
- **THEN** se publica un solo `order.reserved` y `statusSince` no cambia con la segunda entrega

#### Scenario: Notice of a previous attempt
- **WHEN** llega `reservation.expired` de la reserva del intento 1 de un pedido que está `RESERVED` en el intento 2 con su reserva vigente `ACTIVE`
- **THEN** el pedido sigue `RESERVED`, no se publica ningún evento y `statusSince` no cambia

#### Scenario: Notice without an order
- **WHEN** el suscriptor de pedidos recibe un `reservation.activated` cuyo `holderRef` y cuya reserva no corresponden a ningún pedido
- **THEN** la entrega queda ejecutada sin error, ningún pedido cambia y el registro de la API tiene un aviso con la reserva (capturado por un logger de prueba)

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
Atención o Gerente SHALL poder confirmar el pago de un pedido `RESERVED`: el sistema concilia, anota el pago, congela sus reservas no vendidas y el pedido pasa a `CONFIRMING` hasta que se aplique la venta. Confirmar uno `CONFIRMING` MUST esperar como la primera vez; uno `PAID`, devolverlo enseguida; uno `CANCELLED` o `REJECTED`, responder 409 `ORDER_TRANSITION_CONFLICT`. El pago MUST quedar anotado aunque el proceso caiga antes de `CONFIRMING`.

#### Scenario: Confirm twice
- **WHEN** Atención confirma dos veces seguidas el pago del mismo pedido `RESERVED` de 1 par
- **THEN** el pedido termina `PAID` con un solo `paidAt`, se publicaron un solo `order.payment_confirmed` y un solo `order.paid`, existe un solo comando `SELL` para su reserva y un solo movimiento `SALE`, y la existencia de la variante bajó una sola vez

#### Scenario: Confirm twice at the same time
- **WHEN** Atención y Gerente confirman a la vez el pago del mismo pedido `RESERVED` de 1 par
- **THEN** el pedido termina `PAID` con un solo `paidAt`, un solo `order.payment_confirmed`, un solo `SELL`, un solo `order.paid` y un solo movimiento `SALE`

#### Scenario: Confirm a confirming order
- **WHEN** se confirma otra vez un pedido que está `CONFIRMING` y su venta se aplica durante la espera
- **THEN** la segunda confirmación espera y devuelve el pedido `PAID`, sin otra venta

#### Scenario: Confirm a cancelled order
- **WHEN** se confirma el pago de un pedido `CANCELLED`
- **THEN** el sistema responde 409 `ORDER_TRANSITION_CONFLICT` y nada cambia

#### Scenario: Confirm a rejected order
- **WHEN** se confirma el pago de un pedido `REJECTED`
- **THEN** el sistema responde 409 `ORDER_TRANSITION_CONFLICT` y nada cambia

#### Scenario: Confirm an expired order whose lines are all sold
- **WHEN** se confirma el pago de un pedido `EXPIRED` de 1 línea cuya reserva ya está `SOLD`, aunque el pedido todavía no lo sabía porque su aviso `reservation.sold` se perdió (la entrega queda en «necesita revisión» porque un suscriptor de prueba que reemplaza al de pedidos falla en sus 5 intentos, con un reloj inyectado que salta las esperas)
- **THEN** la conciliación de la confirmación deja el pedido `PAID` sin motivo de atención y se publica `order.paid`, sin encolar ninguna reserva ni venta

#### Scenario: Confirm while still reserving
- **WHEN** se confirma el pago de un pedido `RESERVING` (con un fake de reservas que todavía no responde) y después su reserva queda `ACTIVE`
- **THEN** el pago queda anotado, el pedido sigue `RESERVING` hasta la conciliación y después pasa a `RESERVED` con el motivo de atención `PAYMENT_TO_CONFIRM` para que una persona confirme otra vez

#### Scenario: Confirm again after a crash between freezing and saving
- **WHEN** el proceso cae después de congelar las reservas de un pedido `RESERVED` y antes del segundo guardado (con un fake que falla al guardar por segunda vez), y Atención confirma otra vez
- **THEN** el pago quedó anotado con el primer guardado, la segunda confirmación encuentra las reservas congeladas, el pedido pasa a `CONFIRMING` y termina `PAID` sin tomar el camino del pago tardío

#### Scenario: Crash after claiming and nobody confirms again
- **WHEN** el proceso cae después de anotar el pago de un pedido `RESERVED` y antes de pasar a `CONFIRMING` (con un fake que falla al guardar por segunda vez), nadie confirma otra vez y su reserva vence
- **THEN** el pedido queda `EXPIRED` con `expireReason` `TTL` y `EXPIRED_WITH_PAYMENT`, y se publica `order.attention_required`

#### Scenario: Reserved order with an expired line is reconciled before paying late
- **WHEN** Atención confirma el pago de un pedido `RESERVED` sin pago anotado cuya reserva ya está `EXPIRED` y cuyo aviso `reservation.expired` se perdió (la entrega queda en «necesita revisión» porque un suscriptor de prueba que reemplaza al de pedidos falla en sus 5 intentos, con un reloj inyectado que salta las esperas), y el par sigue libre
- **THEN** el pedido no publica `EXPIRED_WITH_PAYMENT`: pasa a `EXPIRED` con `TTL`, anota el pago y empieza el intento 2, y termina `RESERVED` con `PAYMENT_TO_CONFIRM`

### Requirement: A late payment reserves again or opens a case
Si se confirma el pago de un pedido `EXPIRED`, o de uno `RESERVED` cuyas reservas ya no se pueden congelar, el sistema SHALL anotar el pago y apartar de nuevo sus líneas no vendidas en un intento nuevo, liberando antes las del anterior. Si se apartan, MUST volver a `RESERVED` con `PAYMENT_TO_CONFIRM`. Si no, MUST quedar `EXPIRED` con `LATE_PAYMENT_NO_STOCK`, o `STOCK_PROCESSING_FAILED` si la reserva agotó sus reintentos.

#### Scenario: Late payment with the pair free
- **WHEN** Atención confirma el pago de un pedido `EXPIRED` cuyo par sigue libre
- **THEN** el pedido aparta el par en el intento 2, queda `RESERVED` con el pago anotado y `PAYMENT_TO_CONFIRM`, se publican `order.reserved` y `order.attention_required` con `PAYMENT_TO_CONFIRM`, y al confirmar otra vez termina `PAID`

#### Scenario: Late payment without stock
- **WHEN** Atención confirma el pago de un pedido `EXPIRED` cuyo par ya se vendió a otra clienta
- **THEN** el pedido queda `EXPIRED` con `LATE_PAYMENT_NO_STOCK`, se publica `order.attention_required`, y el disponible de la variante, consultado después de vaciar la cola, es 0

#### Scenario: Reserved order whose reservation expired without being swept
- **WHEN** Atención confirma el pago de un pedido `RESERVED` cuya reserva ya pasó su vencimiento (con un reloj inyectado y el barrido apagado) y el par sigue libre
- **THEN** el congelamiento falla, el pedido toma el camino del pago tardío y queda `RESERVED` con una reserva nueva y `PAYMENT_TO_CONFIRM`

#### Scenario: Own reservation does not block the late payment
- **WHEN** el par de un pedido `RESERVED` es el último de su variante, su reserva no se puede congelar y Atención confirma el pago
- **THEN** la reserva vieja se libera antes de procesar la nueva, y el pedido queda `RESERVED` con `PAYMENT_TO_CONFIRM`

#### Scenario: Partial sale then late payment
- **WHEN** en un pedido de 2 líneas `CONFIRMING` la venta de la línea 1 se aplica y la de la línea 2 se rechaza, después Atención confirma un pago tardío y, con el pedido otra vez `RESERVED`, confirma de nuevo
- **THEN** el intento nuevo solo aparta la línea 2, la línea 1 sigue `SOLD` con una sola venta, y el pedido termina `PAID` con dos movimientos `SALE` en total

### Requirement: A sale is never lost from the order
Una venta aplicada SHALL marcar su línea como vendida en cualquier estado del pedido, sea o no la reserva vigente, también si su aviso se perdió, y una línea vendida MUST NOT volver a apartarse ni venderse. Un rechazo por línea ocupada MUST NOT cerrar el pedido como «sin stock» cuando la línea está ocupada por una reserva vendida.

#### Scenario: Line already held by a sold reservation
- **WHEN** en un pago tardío, con el pago anotado, el `RESERVE` nuevo de la línea 1 se rechaza con `LINE_ALREADY_HELD` porque la reserva anterior de esa línea se vendió y su aviso `reservation.sold` se perdió (la entrega queda en «necesita revisión» porque un suscriptor de prueba que reemplaza al de pedidos falla en sus 5 intentos, con un reloj inyectado que salta las esperas), y el `RESERVE` de la línea 2 queda `ACTIVE`
- **THEN** el pedido queda `RESERVED` con `PAYMENT_TO_CONFIRM`, la línea 1 `SOLD` con la reserva anterior y sin `LATE_PAYMENT_NO_STOCK`, y existe un solo movimiento `SALE` para la línea 1

#### Scenario: Sale that arrives after the sale rejection
- **WHEN** en un pedido de 2 líneas `CONFIRMING` llega primero el rechazo de la venta de la línea 2 y después la venta aplicada de la línea 1
- **THEN** el pedido queda `EXPIRED` con la línea 1 `SOLD`, el motivo `SALE_AFTER_CLOSE` y un `order.attention_required` publicado

### Requirement: Orders are reconciled periodically
El sistema SHALL recorrer, con el periodo del barrido y apagándose con él, los pedidos `RESERVING`, `RESERVED` y `CONFIRMING`, y los `EXPIRED` durante sus primeros 900 s (el plazo de congelamiento, configurable) desde que vencieron, de forma pareja por id y hasta 100 por pasada, y MUST conciliar cada uno con el estado real de sus reservas. Un error con un pedido MUST registrarse y MUST NOT detener a los demás.

#### Scenario: Sales applied but the notice was lost
- **WHEN** las ventas de un pedido `CONFIRMING` se aplicaron (reservas `SOLD`, stock descontado) y la entrega de `reservation.sold` quedó en «necesita revisión» (un suscriptor de prueba que reemplaza al de pedidos falla en sus 5 intentos, con un reloj inyectado que salta las esperas), y corre una pasada
- **THEN** la conciliación marca las líneas `SOLD` y el pedido queda `PAID` con `order.paid`

#### Scenario: Reservation command never answered
- **WHEN** la entrega de `order.placed` de un pedido quedó en «necesita revisión» (un suscriptor de prueba que reemplaza al de inventario falla en sus 5 intentos, con un reloj inyectado), el reloj marca 120 s desde que entró en `RESERVING` y corre una pasada
- **THEN** el pedido queda `EXPIRED` con `RESERVING_TIMEOUT`, deja de contar para el límite de pares, y su `release` lleva las reservas sin fila

#### Scenario: Confirming with live reservations waits
- **WHEN** un pedido lleva 300 s en `CONFIRMING`, sus reservas siguen `FROZEN` sin vencer y corre una pasada
- **THEN** el pedido sigue `CONFIRMING` y `statusSince` no cambia

#### Scenario: Sale never requested
- **WHEN** un pedido queda `CONFIRMING`, la entrega de `order.payment_confirmed` queda en «necesita revisión» (un suscriptor de prueba que reemplaza al de inventario falla en sus 5 intentos), el reloj inyectado avanza 15 minutos, corre el barrido, la cola vence la reserva y corre una pasada de conciliación
- **THEN** el pedido queda `EXPIRED` con `SALE_NOT_APPLIED` y se publica `order.attention_required`

#### Scenario: Expired orders are watched for a while
- **WHEN** hay un pedido `EXPIRED` hace 899 s y otro `EXPIRED` hace 900 s según un reloj inyectado, y corre una pasada
- **THEN** la pasada concilia el primero y no el segundo

#### Scenario: At most 100 per pass, evenly
- **WHEN** hay 150 pedidos `RESERVED` y corren dos pasadas
- **THEN** la primera concilia los 100 de menor id, la segunda los 50 restantes, y la tercera vuelve a empezar por el de menor id

#### Scenario: An error does not stop the pass
- **WHEN** en una pasada de 3 pedidos la lectura de reservas del segundo falla (con un fake de reservas que lanza para ese titular)
- **THEN** el primero y el tercero se concilian, y el registro de la API tiene un error con el id del segundo (capturado por un logger de prueba)

### Requirement: An order can be cancelled
Atención o Gerente SHALL poder cancelar un pedido `RESERVING`, `RESERVED` o `EXPIRED`, también con líneas vendidas: el sistema concilia el pedido antes de decidir, lo deja `CANCELLED` y libera sus reservas no vendidas. Cancelar uno `CANCELLED` MUST NOT cambiar nada. Cancelar uno `CONFIRMING`, `PAID` o `REJECTED` MUST responder 409 `ORDER_TRANSITION_CONFLICT`. Con el pago anotado MUST guardar `CANCELLED_WITH_PAYMENT` y publicar `order.attention_required`.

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

#### Scenario: Reservation activated after cancelling
- **WHEN** un pedido se cancela mientras su `RESERVE` todavía estaba en la cola y luego la cola procesa el `RESERVE` y el `RELEASE`
- **THEN** el pedido sigue `CANCELLED` y la reserva termina `RELEASED`, con las reservadas de la variante como antes de crear el pedido

### Requirement: An order expires with its reservation
Cuando vence una reserva vigente de un pedido `RESERVING` o `RESERVED`, el sistema SHALL dejar el pedido `EXPIRED` con el motivo de vencimiento `TTL` y liberar sus demás reservas; con el pago anotado MUST además guardar `EXPIRED_WITH_PAYMENT` y publicar `order.attention_required`. Si el pedido está `CONFIRMING`, MUST quedar `EXPIRED` con `SALE_NOT_APPLIED`, liberar sus reservas no vendidas y abrir un caso.

#### Scenario: Reservation expires
- **WHEN** vence una de las dos reservas de un pedido `RESERVED` (con `RESERVATION_TTL_SECONDS=1`, `RESERVATION_SWEEP_MS=100`, la cola y el despachador encendidos, puestos con `startApp({ env })`, y un plazo propio de la prueba de 10 s)
- **THEN** el pedido queda `EXPIRED` con `expireReason` `TTL`, `order.expired` lleva ese motivo y la otra reserva queda `RELEASED`

#### Scenario: Reservation expires with a claimed payment
- **WHEN** un pedido queda `RESERVED` con `PAYMENT_TO_CONFIRM` tras un pago tardío y nadie lo confirma antes de que venza su reserva (con `RESERVATION_TTL_SECONDS=1`, `RESERVATION_SWEEP_MS=100`, la cola y el despachador encendidos y un plazo propio de la prueba de 10 s)
- **THEN** el pedido queda `EXPIRED` con `EXPIRED_WITH_PAYMENT`, `order.expired` lleva el motivo `TTL` y se publica `order.attention_required`

### Requirement: Cases needing a person are flagged on the order
Cuando un pedido necesita a una persona, el sistema SHALL guardar el motivo y publicar `order.attention_required`: `PAYMENT_TO_CONFIRM`, `LATE_PAYMENT_NO_STOCK`, `SALE_NOT_APPLIED`, `STOCK_PROCESSING_FAILED`, `RESERVING_TIMEOUT`, `EXPIRED_WITH_PAYMENT`, `SALE_AFTER_CLOSE` o `CANCELLED_WITH_PAYMENT`. El pago anotado MUST NOT borrarse.

#### Scenario: Sale not applied
- **WHEN** la venta de un pedido `CONFIRMING` no se aplica porque su reserva ya había vencido
- **THEN** el pedido queda `EXPIRED` con `SALE_NOT_APPLIED` y se publica `order.attention_required`

#### Scenario: Stock processing failed with a claimed payment
- **WHEN** el `RESERVE` de un pago tardío agota sus reintentos (con un decisor de prueba que siempre falla)
- **THEN** el pedido queda `EXPIRED` con `STOCK_PROCESSING_FAILED` y conserva su pago anotado

### Requirement: Attention and expire reasons are cleared
El motivo de atención MUST limpiarse al confirmar, al llegar a `PAID` o al cancelar sin pago anotado; cancelar con pago anotado lo cambia a `CANCELLED_WITH_PAYMENT`. El motivo de vencimiento MUST limpiarse al salir de `EXPIRED` por un pago tardío y al llegar a `PAID`.

#### Scenario: Reason cleared by a confirmation
- **WHEN** Atención confirma el pago de un pedido `RESERVED` con `PAYMENT_TO_CONFIRM`
- **THEN** el pedido pasa a `CONFIRMING` sin motivo de atención y conserva la fecha del primer pago anotado

#### Scenario: Cancel with a claimed payment changes the reason
- **WHEN** Atención cancela un pedido `EXPIRED` con `LATE_PAYMENT_NO_STOCK`
- **THEN** el motivo pasa a `CANCELLED_WITH_PAYMENT`

#### Scenario: Expire reason cleared when paid
- **WHEN** un pedido `EXPIRED` con `expireReason` `SALE_NOT_APPLIED` llega a `PAID` porque todas sus líneas quedan `SOLD`
- **THEN** el pedido queda `PAID` sin `expireReason` y sin motivo de atención

### Requirement: Order events carry no personal data and release what they leave
Cada evento del pedido SHALL llevar su id, número, clienta por identificador, intento y estado resultante, y MUST NOT llevar teléfono ni nombres. `order.cancelled`, `order.rejected`, `order.expired` y el `order.placed` de un intento nuevo MUST llevar en `release` toda reserva del titular que esté `ACTIVE` o `FROZEN` y que el pedido deja, más las vigentes que todavía no tienen fila. `order.paid` MUST NOT llevar reservas a liberar. `order.expired` MUST llevar su motivo.

#### Scenario: No phone in any order event
- **WHEN** un pedido se crea, se aparta, se confirma, se paga y se publica cada uno de sus eventos
- **THEN** ningún evento lleva el teléfono ni el nombre de la clienta ni el nombre de quien recibe

#### Scenario: Shape of order.placed and order.payment_confirmed
- **WHEN** se crea un pedido de 2 líneas y después se confirma su pago
- **THEN** `order.placed` lleva en `lines` cada reserva con su `reservationId`, `lineNo`, `variantId` y `units`, y `release` vacío; y `order.payment_confirmed` lleva en `lines` las 2 reservas a vender con su `lineNo`, y `confirmedBy` con el id de quien confirmó

#### Scenario: Cancel releases the attempt
- **WHEN** se cancela un pedido de 2 líneas con una reserva `ACTIVE` y otra todavía sin fila
- **THEN** `order.cancelled` lleva las dos reservas a liberar

#### Scenario: Paid carries nothing to release
- **WHEN** un pedido llega a `PAID`
- **THEN** `order.paid` no lleva reservas a liberar

### Requirement: The caller learns the outcome in the same request
Crear un pedido y confirmar su pago SHALL esperar un tiempo acotado (5 s por defecto, configurable; un caso de uso MAY pedir una espera menor, al crear y al confirmar) a que el pedido salga de `RESERVING` y, al confirmar, de `CONFIRMING`. Al crear, MUST responder 201 si el pedido quedó en un estado estable, también si es `REJECTED`, y 202 con el pedido en tránsito si la espera se agota. Al confirmar, MUST responder 200 con el pedido estable, también si es `EXPIRED`, y 202 si la espera se agota.

#### Scenario: Pair reserved within the wait
- **WHEN** Atención crea un pedido de 1 par con stock, con la cola y el despachador encendidos
- **THEN** recibe 201 con el pedido `RESERVED` y el vencimiento de su reserva

#### Scenario: Wait runs out
- **WHEN** se crea un pedido con `ORDER_SETTLE_WAIT_MS=0` (puesto con `startApp({ env })`) y la cola detenida
- **THEN** recibe 202 con el pedido `RESERVING`, y `GET /orders/:id` devuelve ese pedido `RESERVING`

#### Scenario: Confirmation that runs out of wait
- **WHEN** se confirma el pago de un pedido `RESERVED` con `ORDER_SETTLE_WAIT_MS=0` y la cola detenida
- **THEN** recibe 202 con el pedido `CONFIRMING`

#### Scenario: Shorter wait per call on create
- **WHEN** se llama al caso de uso de crear pedido con una espera máxima de 0 ms y la cola detenida, con `ORDER_SETTLE_WAIT_MS=5000`
- **THEN** el caso de uso devuelve enseguida el pedido `RESERVING`

#### Scenario: Shorter wait per call on confirm
- **WHEN** se llama al caso de uso de confirmar el pago de un pedido `RESERVED` con una espera máxima de 0 ms y la cola detenida, con `ORDER_SETTLE_WAIT_MS=5000`
- **THEN** el caso de uso devuelve enseguida el pedido `CONFIRMING`

#### Scenario: Rejected order in the body
- **WHEN** se crea un pedido de un par sin stock
- **THEN** recibe 201 con el pedido `REJECTED` y el motivo `INSUFFICIENT_STOCK`

#### Scenario: Latency threshold
- **WHEN** se crean 20 pedidos seguidos por `POST /orders`, con stock y con la cola y el despachador encendidos, y un plazo propio de la prueba de 60 s
- **THEN** los 20 responden 201 y el p95 de la duración de la petición, calculado por rango más cercano (la 19.ª de las 20 duraciones ordenadas de menor a mayor), es de 2000 ms o menos; si no, la prueba falla

#### Scenario: Late payment answered in the body
- **WHEN** Atención confirma el pago de un pedido `EXPIRED` cuyo par sigue libre
- **THEN** recibe 200 con el pedido `RESERVED` y `PAYMENT_TO_CONFIRM`

#### Scenario: Frozen reservation on an active line
- **WHEN** se consulta un pedido `CONFIRMING` por `GET /orders/:id`
- **THEN** la línea figura `ACTIVE` y su reserva figura `FROZEN` con su fin de congelamiento

### Requirement: Order routes are restricted by role
Crear, confirmar el pago y cancelar un pedido SHALL estar permitidos a Atención y Gerente. Consultar un pedido SHALL estar permitido a Atención y Gerente, y a Despacho solo si está `PAID`, con el contacto para coordinar la entrega. Sin sesión MUST responder 401; con otro rol, 403. Un id inexistente, o un pedido no `PAID` pedido por Despacho, MUST responder 404 `ORDER_NOT_FOUND`.

#### Scenario: Roles per route
- **WHEN** se llama a cada ruta de pedidos sin sesión y con la sesión de Despacho
- **THEN** las respuestas son estas, y ninguna llamada rechazada cambia nada:
  - `POST /orders`: 401 sin sesión; 403 con Despacho.
  - `GET /orders/:id` de un pedido `PAID`: 401 sin sesión; 200 con Despacho.
  - `GET /orders/:id` de un pedido `RESERVED`: 401 sin sesión; 404 `ORDER_NOT_FOUND` con Despacho.
  - `POST /orders/:id/confirm-payment`: 401 sin sesión; 403 con Despacho.
  - `POST /orders/:id/cancel`: 401 sin sesión; 403 con Despacho.

#### Scenario: Dispatch reads a paid order
- **WHEN** Despacho consulta un pedido `PAID` por su id
- **THEN** recibe el pedido con sus líneas, estado, número y el contacto (teléfono y nombre de la clienta y nombre de quien recibe)

#### Scenario: Dispatch reads an unpaid order
- **WHEN** Despacho consulta un pedido `RESERVED` por su id
- **THEN** recibe 404 `ORDER_NOT_FOUND`, igual que con un id inexistente

#### Scenario: Unknown order id
- **WHEN** Atención consulta, confirma el pago y cancela un id de pedido que no existe
- **THEN** las tres peticiones reciben 404 `ORDER_NOT_FOUND`

### Requirement: The link ref is kept on the order
El pedido SHALL guardar el `ref` del enlace que trajo a la clienta: el del carrito si se crea con un código, o el recibido directamente si se crea sin carrito. Si llegan los dos, MUST mandar el del carrito. Un `ref` que no cumple `^[a-z0-9_-]{1,32}$` MUST rechazarse con 422 en el campo `ref`.

#### Scenario: Ref from the cart
- **WHEN** se crean 10 pedidos desde carritos emitidos con un `ref`
- **THEN** el 100 % de esos pedidos conserva el `ref` de su carrito

#### Scenario: Direct ref without a cart
- **WHEN** se crea un pedido con líneas y el `ref` "live-dic"
- **THEN** el pedido guarda "live-dic"

#### Scenario: Invalid ref on create
- **WHEN** se crea un pedido con el `ref` "Live Dic!"
- **THEN** el sistema responde 422 con el error en `ref` y no crea nada

#### Scenario: Both refs
- **WHEN** se crea un pedido con un código de carrito emitido con `ref` "live-nov" y además el `ref` "otro"
- **THEN** el pedido guarda "live-nov"

### Requirement: Order settings are bounded
Cada variable de configuración del pedido MUST estar dentro de sus límites para que la API arranque: `ORDER_MAX_PAIRS_PER_CUSTOMER` de 1 a 20, `ORDER_SETTLE_WAIT_MS` de 0 a 15000 y `ORDER_RESERVING_TIMEOUT_SECONDS` de 5 a 3600. Un valor fuera de rango MUST impedir el arranque con un error que nombra la variable.

#### Scenario: Out-of-range order settings stop the start
- **WHEN** la API arranca, una vez por cada valor, con `ORDER_MAX_PAIRS_PER_CUSTOMER` en 0 y en 21, `ORDER_SETTLE_WAIT_MS` en -1 y en 15001, y `ORDER_RESERVING_TIMEOUT_SECONDS` en 4 y en 3601
- **THEN** en cada caso la API no arranca y el error nombra esa variable

### Requirement: Every new port has a contract test
Cada puerto nuevo de este change SHALL tener una prueba de contrato que MUST correr contra su fake y contra su implementación real sobre Postgres: `StockReservationsRepository`, `ReservationCommandsRepository`, `StockCommandProcessingPort` ampliado, `OrdersRepository`, `CartsRepository`, `CustomersRepository`, `OrderReservationsPort`, `CustomerDirectoryPort`, `CatalogPricingPort`, `SettleWaiterPort` y `ClockPort`.

#### Scenario: Contract suites run on both sides
- **WHEN** se corren las pruebas de contrato del change contra los fakes y contra Postgres
- **THEN** cada uno de esos 11 puertos tiene su suite, las dos variantes pasan y `pnpm check:full` termina sin errores
