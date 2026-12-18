# order-lifecycle Specification

## Purpose

Llevar cada pedido de una clienta desde que se apartan sus pares hasta que el pago queda confirmado, se cancela, vence o no se pudo apartar, con transiciones explícitas que se pueden repetir sin efectos dobles.

## Requirements

### Requirement: An order is created with its lines and context
El sistema SHALL crear un pedido con la clienta (por su teléfono), sus líneas numeradas (variante, unidades y precio del servidor al crearlo), su total, la modalidad (`DELIVERY` o `PICKUP`), su origen (`AGENT`, `STAFF` o `WEB`), un `ref` y el nombre de quien recibe opcionales, quién lo creó (solo con origen `STAFF`), un número creciente y legible, y su intento. Todo pedido nuevo MUST nacer en `RESERVING` con el intento 1. La petición MUST traer exactamente uno de código de carrito o líneas.

#### Scenario: Order from lines
- **WHEN** Atención crea un pedido con el teléfono de la clienta, 2 pares de una variante de 350 Bs y `PICKUP`
- **THEN** el pedido nace `RESERVING` con origen `STAFF`, intento 1, `createdBy` con el id de esa persona, un número mayor que el del pedido anterior, la clienta registrada, el precio actual de la variante en la línea y un total de 700 Bs

#### Scenario: Agent order has no creator
- **WHEN** se llama al caso de uso de crear pedido con origen `AGENT`
- **THEN** el pedido tiene `createdBy` nulo

#### Scenario: Web order has no creator
- **WHEN** la tienda crea un pedido por `POST /public/orders`
- **THEN** el pedido tiene origen `WEB` y `createdBy` nulo

#### Scenario: The database accepts the web origin
- **WHEN** se inserta en la base un pedido con origen `WEB` y otro con origen `SHOP`
- **THEN** el primero se guarda y el segundo falla por la restricción del origen

### Requirement: Order requests are validated by shape and by field
Una forma inválida del cuerpo (tipos que no corresponden) MUST responder 400. Una regla de negocio incumplida MUST responder 422 con su campo: `customer.phone` (no es E.164), `customer.name` (vacío o de más de 80 caracteres), `cartCode` (llegan código y líneas, o ninguno), `lines` (vacía, o por encima del máximo de líneas o del máximo de unidades en total), `lines[i].units` (menos de 1), `deliveryMode` (ni `DELIVERY` ni `PICKUP`) y `ref`. En los dos casos no se crea nada.

#### Scenario: Body with the wrong shape
- **WHEN** se crea un pedido cuyo campo `lines` es un texto en lugar de una lista
- **THEN** el sistema responde 400 y no crea nada

#### Scenario: Field errors
- **WHEN** se crea un pedido, una vez por caso, con el teléfono "70000001", con el nombre de la clienta de 81 caracteres, con el nombre "   ", con código y líneas a la vez, sin código ni líneas, con `lines` vacía, con 11 líneas, con 11 unidades en total, con una línea de 0 unidades y con `deliveryMode` "MOTO"
- **THEN** cada petición responde 422 con el error en `customer.phone`, `customer.name`, `customer.name`, `cartCode`, `cartCode`, `lines`, `lines`, `lines`, `lines[0].units` y `deliveryMode` respectivamente, y no existe ningún pedido ni clienta nuevos

### Requirement: A refused cart code does not register the customer
Un código de carrito que no existe, venció o ya está consumido MUST rechazarse antes de registrar a la clienta, que en ese caso no queda registrada. Si el pedido se rechaza después de registrarla (por una variante no disponible, por el límite de pares, o porque otro pedido consumió el código entre la lectura y la creación), la clienta SHALL quedar registrada.

#### Scenario: Customer kept when the order is refused by the cap
- **WHEN** se llama al caso de uso con origen `AGENT` para un teléfono nuevo y 3 pares, y se rechaza con `PAIR_LIMIT_EXCEEDED`
- **THEN** no existe el pedido, y la clienta queda registrada

#### Scenario: Customer not registered when the cart code is refused
- **WHEN** se crea un pedido para un teléfono nuevo con un código de carrito ya consumido
- **THEN** el sistema responde 409 `CART_CODE_CONSUMED`, no existe el pedido nuevo y no existe ninguna clienta con ese teléfono

### Requirement: An order only takes available variants
Al crear un pedido, cada variante, venga en las líneas o en un carrito emitido antes, MUST existir, estar activa y estar publicada (la variante, su producto y su categoría activos). Si alguna no lo cumple, el sistema MUST responder 422 con el error en `lines[i].variantId` o, si viene de un carrito, en `cartLines[i].variantId`, donde `i` es el índice de la línea; no crear nada y no gastar el código del carrito.

#### Scenario: Unavailable variant in the lines
- **WHEN** Atención crea un pedido de 2 líneas y la segunda es una variante inactiva
- **THEN** el sistema responde 422 con el error en `lines[1].variantId` y no existe ningún pedido nuevo

#### Scenario: Unknown variant in the lines
- **WHEN** Atención crea un pedido cuya única línea es un id de variante que no existe
- **THEN** el sistema responde 422 con el error en `lines[0].variantId` y no existe ningún pedido nuevo

#### Scenario: Variant unpublished after the cart was issued
- **WHEN** se crea un pedido con un código vigente de un carrito de 2 líneas cuya segunda variante pertenece a un producto que se desactivó después de emitirlo
- **THEN** el sistema responde 422 con el error en `cartLines[1].variantId`, no crea el pedido y leer el código devuelve sus líneas, sin el estado `CONSUMED`

### Requirement: Creating an order requires an idempotency key
El sistema MUST exigir una clave de idempotencia al crear un pedido (cabecera `Idempotency-Key` en la ruta, campo del comando en el caso de uso, también con origen `AGENT`), con formato `^[A-Za-z0-9._:-]{8,64}$`. Sin clave o con otro formato MUST responder 422 en `idempotencyKey` y no crear nada. En los escenarios de esta capacidad, toda petición de crear lleva una clave nueva salvo que el escenario diga otra cosa.

#### Scenario: Missing key
- **WHEN** Atención crea un pedido sin la cabecera `Idempotency-Key`
- **THEN** el sistema responde 422 con el error en `idempotencyKey` y no crea pedido

#### Scenario: Invalid key format
- **WHEN** se crea un pedido con la cabecera `Idempotency-Key` "corta"
- **THEN** el sistema responde 422 con el error en `idempotencyKey` y no crea nada

### Requirement: An order lists each variant once
Una variante MUST aparecer una sola vez en `lines`: repetida, responde 422 en `lines[i].variantId` de la segunda aparición y no crea nada. Para la huella de idempotencia, las líneas MUST ordenarse por variante.

#### Scenario: Repeated variant in the lines
- **WHEN** se crea un pedido cuyas líneas 0 y 1 son de la misma variante
- **THEN** el sistema responde 422 con el error en `lines[1].variantId` y no crea nada

#### Scenario: Same lines in another order
- **WHEN** se repite la clave "pedido-0005" con las mismas dos líneas en orden inverso
- **THEN** recibe el pedido original y no `ORDER_IDEMPOTENCY_CONFLICT`

### Requirement: Repeating a key returns the same order
Con una clave ya usada y el mismo contenido (origen, teléfono, código o líneas, modalidad, `ref` y nombre de quien recibe), el sistema MUST devolver el pedido original, sin crear nada, sin contar para el límite y sin tocar el código: 200 si está estable, 202 si sigue en tránsito. Con la misma clave y cualquier diferencia en ese contenido MUST responder 409 `ORDER_IDEMPOTENCY_CONFLICT`. Vale también si el código del carrito ya lo consumió ese mismo pedido y si las dos peticiones llegan a la vez.

#### Scenario: Retry with the same key
- **WHEN** con la cola detenida y `ORDER_SETTLE_WAIT_MS=0` (puesto con `startApp({ env })`), Atención crea un pedido con la clave "pedido-0001" y recibe 202; después la prueba procesa la cola y las entregas hasta vaciarlas, el pedido queda `RESERVED`, y Atención repite la misma petición con la misma clave
- **THEN** la repetición recibe 200 con el mismo pedido `RESERVED`, y existe un solo pedido con una sola reserva por línea

#### Scenario: Retry while the order is still in transit
- **WHEN** con la cola detenida y `ORDER_SETTLE_WAIT_MS=0`, Atención crea un pedido con la clave "pedido-0004" y repite la misma petición
- **THEN** las dos respuestas son 202 con el mismo pedido `RESERVING`, y existe un solo pedido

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
- **WHEN** existe un pedido creado con la clave "pedido-0006", 1 par de una variante, `PICKUP`, sin `ref` y sin nombre de quien recibe, y se repite esa clave, una vez por caso, con otra variante en las líneas, otro teléfono, otra modalidad, el `ref` "otro" y un nombre de quien recibe
- **THEN** cada repetición responde 409 `ORDER_IDEMPOTENCY_CONFLICT` y no crea nada

### Requirement: Use case results carry no personal data
Los resultados de crear, confirmar el pago, cancelar y consultar un pedido en la capa de aplicación SHALL llevar la clienta solo por su identificador y MUST NOT llevar su teléfono, su nombre ni el nombre de quien recibe. Las rutas del personal SHALL agregar ese contacto en un paso aparte.

#### Scenario: No personal keys in results
- **WHEN** se crea, se confirma, se cancela y se consulta un pedido llamando a los casos de uso, y se recorre cada resultado, también sus objetos anidados
- **THEN** no aparece ninguna de las claves `phone`, `name`, `customerName`, `customerPhone` ni `recipientName`, y sí aparece `customerId`

#### Scenario: Staff route shows the contact
- **WHEN** Atención consulta por `GET /orders/:id` un pedido con nombre de quien recibe
- **THEN** la respuesta incluye el teléfono y el nombre de la clienta, el nombre de quien recibe y el total

### Requirement: An order follows an explicit state machine
El pedido SHALL estar en `RESERVING`, `RESERVED`, `CONFIRMING`, `PAID`, `CANCELLED`, `EXPIRED` o `REJECTED`. `RESERVING` y `CONFIRMING` esperan la respuesta del stock; los demás son estables. `PAID`, `CANCELLED` y `REJECTED` MUST ser finales. Una acción sobre un estado que no la acepta MUST NOT cambiar el estado, y lo que cambió la conciliación previa a la acción se conserva; anotar el pago sí ocurre donde lo dicen sus requisitos. Cada cambio de estado MUST fijar `statusSince`.

#### Scenario: Pairs reserved
- **WHEN** todas las reservas de un pedido `RESERVING` quedan `ACTIVE`
- **THEN** el pedido pasa a `RESERVED` y se publica `order.reserved`

#### Scenario: Sale applied
- **WHEN** todas las ventas de un pedido `CONFIRMING` quedan aplicadas
- **THEN** el pedido pasa a `PAID` sin motivo de atención y se publica `order.paid`

#### Scenario: Each change sets statusSince
- **WHEN** con un reloj inyectado, un pedido pasa a `RESERVED` a las 10:00:01, a `CONFIRMING` a las 10:05:00 y a `PAID` a las 10:05:02
- **THEN** después de cada cambio `statusSince` vale exactamente esa hora

### Requirement: An order decides with the real state of its reservations
Un aviso de reserva SHALL ser solo la señal para conciliar: el pedido MUST decidir con el estado real de todas las reservas de su titular, leídas de una vez, no con el aviso. Un aviso sin titular MUST buscar el pedido por la reserva. Una conciliación que no cambia el estado MUST NOT publicar eventos de estado (los del pedido salvo `order.attention_required`) ni mover `statusSince`. En los escenarios, «concilia con» da lo que trae esa lectura, y «con pago», que el pedido tiene el pago anotado.

#### Scenario: The notice content is not used
- **WHEN** el suscriptor de pedidos recibe un `reservation.activated` de la línea 1 de un pedido `RESERVED` sin pago, y la lectura de ese momento trae esa reserva ya `EXPIRED`
- **THEN** el pedido queda `EXPIRED` con `expireReason` `TTL`, como indica el estado leído y no el aviso

#### Scenario: Notice without a holder
- **WHEN** el suscriptor de pedidos recibe un `reservation.activated` sin `holderRef` de la reserva vigente de la única línea de un pedido `RESERVING`, y la lectura la trae `ACTIVE`
- **THEN** el pedido se encuentra por esa reserva y queda `RESERVED`

### Requirement: Order lines follow their reservations
Por cada línea, si alguna reserva del titular para esa línea está `SOLD`, la línea MUST quedar `SOLD` con esa reserva, sea o no la vigente; si no, MUST tomar el estado de su reserva vigente (`ACTIVE` o `FROZEN` cuentan como `ACTIVE`), y sin fila no cambia. El estado de una línea MUST solo avanzar: una línea `RELEASED`, `EXPIRED` o `REJECTED` solo puede pasar a `SOLD`, y `SOLD` MUST NOT retroceder; solo un intento nuevo reinicia las líneas no vendidas.

#### Scenario: Line without a row does not change
- **WHEN** un pedido `RESERVING` de 2 líneas, con 30 s en ese estado, concilia con la línea 1 `ACTIVE` y la línea 2 sin fila
- **THEN** la línea 1 queda `ACTIVE` y la línea 2 sigue `REQUESTED`

#### Scenario: A sold line never goes back
- **WHEN** un pedido `CONFIRMING` con la línea 1 `SOLD` concilia con una lectura vieja en la que la reserva de la línea 1 estaba `FROZEN`
- **THEN** la línea 1 sigue `SOLD`

### Requirement: A reserving order is paid or rejected by its lines
Un pedido `RESERVING` MUST aplicar la primera regla que se cumpla. Regla 1: todas las líneas `SOLD` dan `PAID` y `order.paid`. Regla 2: alguna no vendida `REJECTED` sin pago da `REJECTED` con el motivo de la primera línea rechazada (la de menor número) y `order.rejected`. Regla 3: alguna no vendida `REJECTED` con pago da `EXPIRED` con `LATE_PAYMENT_NO_STOCK` si ese motivo es `INSUFFICIENT_STOCK` o `STOCK_PROCESSING_FAILED` con cualquier otro, y `order.expired` y `order.attention_required`.

#### Scenario: Reserving, all lines sold
- **WHEN** en una prueba de dominio, con el estado construido (por las rutas un intento nuevo nunca tiene todas sus líneas vendidas: empieza desde `EXPIRED` con alguna línea terminada sin vender, o desde `RESERVED` sin ninguna venta encolada), un pedido `RESERVING` de 2 líneas concilia con las dos reservas vigentes `SOLD`
- **THEN** el pedido queda `PAID` con `paidAt`, sin motivo de atención, y se publica `order.paid`

#### Scenario: Reserving, a line rejected without payment
- **WHEN** un pedido `RESERVING` sin pago concilia con la línea 1 `ACTIVE` y la línea 2 `REJECTED` con `INSUFFICIENT_STOCK`
- **THEN** el pedido queda `REJECTED` con `INSUFFICIENT_STOCK`, se publica `order.rejected` y su `release` lleva la reserva de la línea 1

#### Scenario: Reserving, two lines rejected for different reasons
- **WHEN** un pedido `RESERVING` sin pago concilia con la línea 1 `REJECTED` con `PROCESSING_FAILED` y la línea 2 `REJECTED` con `INSUFFICIENT_STOCK`
- **THEN** el pedido queda `REJECTED` con `PROCESSING_FAILED`, el motivo de la línea 1

#### Scenario: Reserving, a rejection wins over an expiry
- **WHEN** un pedido `RESERVING` sin pago concilia con la línea 1 `EXPIRED` y la línea 2 `REJECTED` con `INSUFFICIENT_STOCK`
- **THEN** el pedido queda `REJECTED` con `INSUFFICIENT_STOCK` y no `EXPIRED`

#### Scenario: Reserving, a line rejected for stock with payment
- **WHEN** un pedido `RESERVING` con pago concilia con la línea 1 `REJECTED` con `INSUFFICIENT_STOCK`
- **THEN** el pedido queda `EXPIRED` con `LATE_PAYMENT_NO_STOCK`, conserva el pago anotado y se publican `order.expired` y `order.attention_required` con ese motivo

#### Scenario: Reserving, a line rejected for another reason with payment
- **WHEN** un pedido `RESERVING` con pago concilia, en dos pruebas, con la línea 1 `REJECTED` con `PROCESSING_FAILED` y con `LINE_ALREADY_HELD`
- **THEN** en las dos el pedido queda `EXPIRED` con `STOCK_PROCESSING_FAILED` y se publica `order.attention_required`

#### Scenario: Reserving, line held by a live reservation of a previous attempt
- **WHEN** un pedido `RESERVING` con pago, en el intento 2, concilia con la reserva vigente de la línea 1 `REJECTED` con `LINE_ALREADY_HELD` y la reserva del intento 1 de esa línea todavía `ACTIVE` (su liberación agotó sus reintentos con un decisor de prueba que siempre falla)
- **THEN** la línea 1 queda `REJECTED`, el pedido queda `EXPIRED` con `STOCK_PROCESSING_FAILED`, el `release` de `order.expired` lleva la reserva del intento 1 sin crear otro `RELEASE` (su clave ya existe), y esa reserva queda `ACTIVE` hasta que la vence el barrido

#### Scenario: Reserving, line held by a sold reservation of a previous attempt
- **WHEN** un pedido `RESERVING` con pago de 2 líneas, en el intento 2, concilia con la reserva vigente de la línea 1 `REJECTED` con `LINE_ALREADY_HELD`, la reserva del intento 1 de esa línea `SOLD`, y la reserva vigente de la línea 2 `ACTIVE`
- **THEN** la línea 1 queda `SOLD` con la reserva del intento 1, el pedido queda `RESERVED` con `PAYMENT_TO_CONFIRM` y no recibe `LATE_PAYMENT_NO_STOCK`

### Requirement: A reserving order expires or is reserved by its lines
Si las tres primeras no se cumplen, un pedido `RESERVING` MUST seguir en este orden. Regla 4: alguna no vendida `EXPIRED` o `RELEASED` da `EXPIRED` con `TTL` y `order.expired`; con pago, además `EXPIRED_WITH_PAYMENT` y `order.attention_required`. Regla 5: todas las no vendidas `ACTIVE` dan `RESERVED` y `order.reserved`; con pago, además `PAYMENT_TO_CONFIRM` y `order.attention_required`.

#### Scenario: Reserving, a reservation expired without payment
- **WHEN** un pedido `RESERVING` de 2 líneas sin pago concilia con la línea 1 `EXPIRED` y la línea 2 sin fila (su `RESERVE` sigue en cola)
- **THEN** el pedido queda `EXPIRED` con `expireReason` `TTL`, se publica `order.expired` con el motivo `TTL` y su `release` lleva la reserva de la línea 2

#### Scenario: Reserving, a reservation expired with payment
- **WHEN** un pedido `RESERVING` con pago concilia con la línea 1 `EXPIRED`
- **THEN** el pedido queda `EXPIRED` con `expireReason` `TTL` y `EXPIRED_WITH_PAYMENT`, y se publica `order.attention_required`

#### Scenario: Reserving, a reservation released
- **WHEN** en una prueba de dominio, con el estado construido (las rutas no liberan la reserva vigente de un pedido `RESERVING`), un pedido `RESERVING` sin pago concilia con la línea 1 `RELEASED`
- **THEN** el pedido queda `EXPIRED` con `expireReason` `TTL`

#### Scenario: Reserving, all unsold lines active without payment
- **WHEN** un pedido `RESERVING` sin pago concilia con la línea 1 `ACTIVE` y la línea 2 `FROZEN`
- **THEN** las dos líneas quedan `ACTIVE`, el pedido queda `RESERVED`, se publica `order.reserved` y no se publica `order.attention_required`

#### Scenario: Reserving, all unsold lines active with payment
- **WHEN** un pedido `RESERVING` con pago concilia con todas sus reservas vigentes `ACTIVE`
- **THEN** el pedido queda `RESERVED` con `PAYMENT_TO_CONFIRM` y se publican `order.reserved` y `order.attention_required` con `PAYMENT_TO_CONFIRM`

#### Scenario: Reserving, all active after the deadline
- **WHEN** un pedido lleva 300 s en `RESERVING` según un reloj inyectado y concilia con todas sus reservas vigentes `ACTIVE`
- **THEN** el pedido queda `RESERVED`, no `EXPIRED`: la regla 5 va antes que el plazo

### Requirement: A reserving order times out
Regla 6: si ninguna de las cinco primeras se cumple y el pedido llevaba 120 s o más en `RESERVING` (configurable) a la hora de la lectura de reservas, no a la de aplicarla, MUST pasar a `EXPIRED` con `RESERVING_TIMEOUT` y publicar `order.expired` y `order.attention_required`. Si no, el pedido no cambia.

#### Scenario: Reserving past its deadline
- **WHEN** un pedido lleva en `RESERVING` exactamente 120 s según un reloj inyectado y concilia con la línea 1 `ACTIVE` y la línea 2 sin fila
- **THEN** el pedido queda `EXPIRED` con `RESERVING_TIMEOUT`, se publican `order.expired` y `order.attention_required`, y el `release` lleva las reservas de las dos líneas

#### Scenario: Reserving, nothing decided yet
- **WHEN** un pedido lleva 119 s en `RESERVING` según un reloj inyectado y concilia con la línea 1 `ACTIVE` y la línea 2 sin fila
- **THEN** la línea 1 queda `ACTIVE`, el pedido sigue `RESERVING`, no se publica ningún evento y `statusSince` no cambia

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

### Requirement: A closed or expired order records late sales
Un pedido `PAID` MUST NOT cambiar al conciliar. Un `CANCELLED` o `REJECTED` MUST NOT cambiar de estado, pero si una línea pasó a `SOLD` en esa conciliación MUST guardar `SALE_AFTER_CLOSE` y publicar `order.attention_required`. Un `EXPIRED` MUST pasar a `PAID` si todas sus líneas están `SOLD`; si no, y una línea pasó a `SOLD` en esa conciliación, MUST guardar `SALE_AFTER_CLOSE` y publicar `order.attention_required`.

#### Scenario: Paid does not change
- **WHEN** un pedido `PAID` concilia con sus reservas `SOLD`
- **THEN** el pedido no cambia y no se publica ningún evento

#### Scenario: Sale after a cancelled or rejected order
- **WHEN** un pedido `CANCELLED`, y en otra prueba de dominio con el estado construido uno `REJECTED` (las rutas no lo alcanzan: un `REJECTED` es un intento 1 sin pago, que nunca encoló una venta), concilia con la reserva de la línea 1 `SOLD` cuando la línea 1 no estaba `SOLD`
- **THEN** la línea 1 queda `SOLD`, el pedido sigue en su estado con `SALE_AFTER_CLOSE` y se publica un solo `order.attention_required`

#### Scenario: Other changes on a closed order
- **WHEN** un pedido `CANCELLED` concilia con la línea 1 `RELEASED`, y en otra prueba uno `REJECTED` con la línea 1 `EXPIRED`
- **THEN** cada línea toma ese estado, el pedido no cambia de estado y no se publica ningún evento

#### Scenario: Expired order with all lines sold
- **WHEN** en una prueba de dominio, con el estado construido (las rutas no dejan vendidas todas las líneas de un pedido vencido), un pedido `EXPIRED` con `SALE_NOT_APPLIED` de 2 líneas, con la línea 1 `SOLD`, concilia con la reserva de la línea 2 `SOLD`
- **THEN** el pedido queda `PAID` con `paidAt`, sin motivo de atención ni de vencimiento, y se publica `order.paid`

#### Scenario: Sale after an expired order
- **WHEN** un pedido `EXPIRED` con `SALE_NOT_APPLIED` de 2 líneas concilia con la línea 1 `SOLD` y la línea 2 `EXPIRED`
- **THEN** la línea 1 queda `SOLD`, el pedido sigue `EXPIRED` con `SALE_AFTER_CLOSE` y se publica `order.attention_required`

#### Scenario: Expired order without news
- **WHEN** un pedido `EXPIRED` concilia con las mismas reservas que ya tenía
- **THEN** el pedido no cambia y no se publica ningún evento

### Requirement: Order transitions record their outcome
Todo paso a `PAID` MUST fijar `paidAt` y limpiar los motivos de atención y de vencimiento. Todo paso a `EXPIRED` MUST guardar su motivo de vencimiento, y todo paso a `REJECTED`, su motivo de rechazo. Todo paso a `EXPIRED`, `REJECTED` o `CANCELLED` MUST liberar las reservas vivas que el pedido deja.

#### Scenario: Expired order keeps its reason and releases
- **WHEN** un pedido `RESERVED` de 2 líneas sin pago concilia con la línea 1 `EXPIRED` y la línea 2 `ACTIVE`
- **THEN** el pedido guarda `expireReason` `TTL`, y la reserva de la línea 2 queda `RELEASED` después de vaciar la cola

### Requirement: Stale, repeated or orphan notices are harmless
Un aviso repetido o de un intento anterior MUST dejar el pedido igual que un solo aviso actual. Una lectura vieja MUST NOT hacer retroceder una línea ni el pedido, y el plazo de `RESERVING` se mide con su hora de lectura. Un aviso que no corresponde a ningún pedido MUST registrarse y MUST NOT fallar la entrega.

#### Scenario: Stale read applied after a newer one
- **WHEN** un pedido `RESERVED` concilia primero con su reserva `EXPIRED` y después con una lectura anterior en la que la reserva estaba `ACTIVE`
- **THEN** el pedido queda `EXPIRED` tras la primera, la segunda no cambia la línea ni el pedido, y se publicó un solo `order.expired`

#### Scenario: Stale read past the reserving deadline
- **WHEN** un pedido `RESERVING` concilia, a los 121 s según un reloj inyectado, con una lectura hecha a los 119 s que trae la línea 1 `ACTIVE` y la línea 2 sin fila
- **THEN** el pedido sigue `RESERVING`: el plazo se mide con la hora de la lectura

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
Si alguna línea de un pedido no se puede apartar, el sistema MUST liberar las líneas que sí se apartaron, de modo que al terminar ninguna quede retenida. Sin pago anotado, el pedido SHALL quedar `REJECTED` con el motivo de la reserva. Con pago anotado, SHALL quedar `EXPIRED` con `LATE_PAYMENT_NO_STOCK` si el motivo es `INSUFFICIENT_STOCK`, o con `STOCK_PROCESSING_FAILED` con cualquier otro motivo.

#### Scenario: Multi-variant cart with one sold out
- **WHEN** se crea un pedido de 3 variantes, una de ellas sin disponible, y se vacían la cola y las entregas
- **THEN** el pedido queda `REJECTED` con `INSUFFICIENT_STOCK` y ninguna reserva del pedido queda `ACTIVE` ni `FROZEN`

#### Scenario: Reservation processing failed without payment
- **WHEN** el `RESERVE` de una línea de un pedido `RESERVING` sin pago anotado agota sus reintentos (con un decisor de prueba que siempre falla para esa reserva)
- **THEN** el pedido queda `REJECTED` con el motivo `PROCESSING_FAILED` y ninguna otra reserva del pedido queda `ACTIVE`

#### Scenario: Multi-variant cart with stock
- **WHEN** se crea un pedido de 3 variantes con disponible en todas
- **THEN** el pedido queda `RESERVED` con las 3 reservas `ACTIVE`

### Requirement: Each customer has a cap of reserved pairs on agent and web orders
Para pedidos de origen `AGENT` o `WEB`, el sistema MUST rechazar con `PAIR_LIMIT_EXCEEDED`, sin crear nada, un pedido si las unidades de la clienta en pedidos `RESERVING`, `RESERVED` o `CONFIRMING` de cualquier origen, más las del nuevo, superan el límite (2 por defecto, configurable). Los pedidos `PAID`, `EXPIRED`, `CANCELLED` y `REJECTED` no cuentan. Un pedido de origen `STAFF` y un pago tardío MUST NOT revisar el límite.

#### Scenario: Third simultaneous pair from the same phone
- **WHEN** se llama a la vez tres veces al caso de uso de crear pedido con origen `AGENT`, 1 par cada vez y el mismo teléfono, contra Postgres
- **THEN** exactamente dos pedidos se crean y el tercero se rechaza con `PAIR_LIMIT_EXCEEDED`, sin crear pedido ni reserva

#### Scenario: Third simultaneous pair from the same phone at the shop
- **WHEN** la tienda manda a la vez tres pedidos por `POST /public/orders`, 1 par cada uno, con el mismo teléfono y claves distintas, contra Postgres
- **THEN** exactamente dos pedidos se crean y el tercero recibe 409 `PAIR_LIMIT_EXCEEDED`, sin crear pedido ni reserva

#### Scenario: Cart over the limit by itself
- **WHEN** se llama al caso de uso de crear pedido con origen `AGENT` y 3 pares para una clienta sin pedidos activos
- **THEN** se rechaza con `PAIR_LIMIT_EXCEEDED` y no se crea nada

#### Scenario: Staff orders count for the cap
- **WHEN** una clienta tiene un pedido `STAFF` `RESERVED` de 2 pares y se llama al caso de uso con origen `AGENT` y 1 par
- **THEN** se rechaza con `PAIR_LIMIT_EXCEEDED`

#### Scenario: Web orders count for the agent cap
- **WHEN** una clienta tiene un pedido `WEB` `RESERVED` de 2 pares y se llama al caso de uso con origen `AGENT` y 1 par
- **THEN** se rechaza con `PAIR_LIMIT_EXCEEDED`

#### Scenario: Closed orders do not count
- **WHEN** una clienta tiene un pedido `PAID` de 2 pares, uno `EXPIRED` de 2 y uno `CANCELLED` de 2, y se llama al caso de uso con origen `AGENT` y 2 pares
- **THEN** el pedido se crea

#### Scenario: Staff order is not capped
- **WHEN** Atención crea un pedido de 3 pares para una clienta
- **THEN** recibe 201 con el pedido `RESERVED`, origen `STAFF` y 3 reservas `ACTIVE`

#### Scenario: Late payment is not capped
- **WHEN** una clienta tiene 2 pares en pedidos `RESERVED` y Atención confirma el pago tardío de otro pedido suyo `EXPIRED` cuyo par sigue libre
- **THEN** ese pedido queda `RESERVED` con una reserva `ACTIVE` nueva y la clienta tiene 3 pares apartados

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

### Requirement: A confirmation does not sell reservations it did not freeze
Al terminar de congelar, la confirmación MUST decidir en este orden: si el pedido ya no está `RESERVED`, aplica lo que corresponde a confirmar en ese estado; si no se pudo congelar, empieza el pago tardío solo si las reservas vigentes son las que intentó congelar; si se congeló y las vigentes son las congeladas, pasa a `CONFIRMING`. En otro caso MUST devolver el pedido sin cambiar su estado y sin publicar `order.payment_confirmed`.

#### Scenario: Other reservations after freezing
- **WHEN** en la prueba de aplicación, entre el congelamiento y el segundo guardado de una confirmación (con un fake de reservas que, al congelar, cambia el pedido a un intento nuevo ya `RESERVED`), la confirmación llega al paso final
- **THEN** el pedido sigue `RESERVED` con sus reservas nuevas, no se publica `order.payment_confirmed` y se devuelve el pedido

#### Scenario: Freezing fails because another confirmation finished
- **WHEN** en la prueba de aplicación, una confirmación llega al congelamiento cuando otra confirmación del mismo pedido ya lo pasó a `CONFIRMING` y su venta ya dejó la reserva `SOLD` (con un fake de reservas), así que el congelamiento falla
- **THEN** la confirmación devuelve el pedido `CONFIRMING` o `PAID`, no empieza un intento nuevo y no se publica otro `order.placed`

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

### Requirement: A failed reservation read leaves the action undone
Si al confirmar el pago o al cancelar falla la lectura de las reservas del pedido, la acción MUST responder un error sin cambiar nada: no anota el pago, no cambia el estado ni publica eventos. La persona repite la acción.

#### Scenario: Confirm and cancel when the reservation read fails
- **WHEN** Atención confirma el pago de un pedido `RESERVED` y, en otra prueba, lo cancela, con un fake de reservas que lanza al leer ese titular
- **THEN** en las dos la respuesta es un error 500, el pedido sigue `RESERVED` sin pago anotado y no se publica ningún evento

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

### Requirement: Periodic reconciliation survives read errors
Si la lectura de reservas de un pedido falla, la conciliación MUST aplicarle solo la regla del plazo de `RESERVING` con sus propias líneas, liberando sus reservas vigentes no vendidas si vence, y registrar el error. Una fila leída cuya línea no existe en el pedido MUST ignorarse y registrarse.

#### Scenario: Read error on an overdue reserving order
- **WHEN** un pedido lleva 120 s en `RESERVING` según un reloj inyectado, la lectura de sus reservas falla (con un fake de reservas que lanza para ese titular) y corre una pasada
- **THEN** el pedido queda `EXPIRED` con `RESERVING_TIMEOUT`, su `release` lleva sus reservas vigentes, y el registro de la API tiene el error con el id del pedido

#### Scenario: Row of an unknown line
- **WHEN** un pedido de 1 línea concilia con una lectura que trae su reserva `ACTIVE` y otra fila del mismo titular con la línea 7
- **THEN** la línea 1 queda `ACTIVE`, la fila de la línea 7 no cambia nada y el registro de la API tiene un aviso con esa reserva (capturado por un logger de prueba)

#### Scenario: An error does not stop the pass
- **WHEN** en una pasada de 3 pedidos `RESERVED` cuyas reservas ya vencieron, la lectura de reservas del segundo falla (con un fake de reservas que lanza para ese titular)
- **THEN** el primero y el tercero quedan `EXPIRED`, el segundo sigue `RESERVED`, y el registro de la API tiene un error con el id del segundo (capturado por un logger de prueba)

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

### Requirement: Order events carry no personal data
Cada evento del pedido SHALL llevar `orderId`, `number`, `customerId`, `attempt` y el estado resultante, y MUST NOT llevar teléfono ni nombres. `order.expired` y `order.attention_required` MUST llevar su motivo.

#### Scenario: Common fields of every order event
- **WHEN** en pruebas de dominio un pedido con nombre de quien recibe publica, en distintos recorridos, `order.placed`, `order.reserved`, `order.payment_confirmed`, `order.paid`, `order.cancelled`, `order.rejected`, `order.expired` y `order.attention_required`
- **THEN** cada evento lleva `orderId`, `number`, `customerId`, `attempt` y el estado resultante, y ninguno lleva el teléfono ni el nombre de la clienta ni el nombre de quien recibe

### Requirement: Order events carry what inventory needs
`order.placed` MUST llevar en `lines` cada reserva nueva con `reservationId`, `lineNo`, `variantId` y `units`, y en `release` lo que el pedido deja al empezar un intento nuevo (vacío en el intento 1). `order.payment_confirmed` MUST llevar en `lines` las reservas a vender, con los mismos campos, y en `confirmedBy` quién confirmó.

#### Scenario: Shape of order.placed and order.payment_confirmed
- **WHEN** se crea un pedido de 2 líneas y después se confirma su pago
- **THEN** `order.placed` lleva en `lines` cada reserva con su `reservationId`, `lineNo`, `variantId` y `units`, y `release` vacío; y `order.payment_confirmed` lleva en `lines` las 2 reservas a vender con su `lineNo`, y `confirmedBy` con el id de quien confirmó

#### Scenario: Release of a new attempt
- **WHEN** Atención confirma el pago tardío de un pedido `EXPIRED` de 2 líneas, con la línea 1 `SOLD`, la reserva de la línea 2 `EXPIRED` y otra reserva `ACTIVE` del mismo titular en la línea 2 (sembrada en la prueba: por las rutas no ocurre, porque una línea no puede tener dos reservas vivas a la vez)
- **THEN** el `order.placed` del intento 2 lleva en `lines` solo la línea 2, y en `release` solo la reserva `ACTIVE` sembrada

### Requirement: Order events release what the order leaves
`order.cancelled`, `order.rejected`, `order.expired` y el `order.placed` de un intento nuevo MUST llevar en `release` toda reserva del titular `ACTIVE` o `FROZEN` que el pedido deja, más las vigentes sin fila. `order.paid` MUST NOT llevar `release`.

#### Scenario: Cancel releases the attempt
- **WHEN** se cancela un pedido de 2 líneas con una reserva `ACTIVE` y otra todavía sin fila
- **THEN** `order.cancelled` lleva las dos reservas a liberar

#### Scenario: Paid carries nothing to release
- **WHEN** un pedido llega a `PAID`
- **THEN** `order.paid` no lleva reservas a liberar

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

### Requirement: Order errors keep the existing error format
Los errores de las rutas de pedidos y carritos SHALL usar el formato de error existente: `{ statusCode, error, message }`, con el código en `error` (por ejemplo `ORDER_NOT_FOUND` en un 404 u `ORDER_TRANSITION_CONFLICT` en un 409). Un 422 MUST llevar `error` `FIELD_VALIDATION` y la lista `issues`, con el campo de cada error en `field`.

#### Scenario: Error bodies
- **WHEN** Atención consulta un id de pedido que no existe, cancela un pedido `PAID` y crea un pedido con 0 unidades en su primera línea
- **THEN** las respuestas son 404 con `error` `ORDER_NOT_FOUND`, 409 con `error` `ORDER_TRANSITION_CONFLICT`, y 422 con `error` `FIELD_VALIDATION` e `issues` con un elemento cuyo `field` es `lines[0].units`

### Requirement: Order creation meets a latency threshold
Con stock y con la cola y el despachador encendidos, 20 pedidos creados seguidos por `POST /orders` MUST responder 201, y el p95 de la duración de la petición, calculado por rango más cercano, MUST ser de 2000 ms o menos.

#### Scenario: Latency threshold
- **WHEN** se crean 20 pedidos seguidos por `POST /orders`, con stock y con la cola y el despachador encendidos, y un plazo propio de la prueba de 60 s
- **THEN** los 20 responden 201 y la 19.ª de las 20 duraciones, ordenadas de menor a mayor, es de 2000 ms o menos; si no, la prueba falla (es una prueba de tiempo real)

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
Cada variable de configuración del pedido MUST ser un entero dentro de sus límites para que la API arranque: `ORDER_MAX_PAIRS_PER_CUSTOMER` de 1 a 20, `ORDER_SETTLE_WAIT_MS` de 0 a 15000 y `ORDER_RESERVING_TIMEOUT_SECONDS` de 5 a 3600 y menor que `RESERVATION_TTL_SECONDS`. Un valor fuera de rango o que no es un entero MUST impedir el arranque con un error que nombra la variable.

#### Scenario: Out-of-range order settings stop the start
- **WHEN** la API arranca, una vez por cada valor, con `ORDER_MAX_PAIRS_PER_CUSTOMER` en 0, en 21 y en "dos", `ORDER_SETTLE_WAIT_MS` en -1 y en 15001, y `ORDER_RESERVING_TIMEOUT_SECONDS` en 4 y en 3601, y con `ORDER_RESERVING_TIMEOUT_SECONDS=120` y `RESERVATION_TTL_SECONDS=120`
- **THEN** en cada caso la API no arranca y el error nombra esa variable (en el último, las dos)

### Requirement: Every new port has a contract test
Cada puerto nuevo, ampliado o movido por este change SHALL tener una prueba de contrato que MUST correr contra su fake y contra su implementación real sobre Postgres: `StockReservationsRepository`, `ReservationCommandsRepository`, `StockCommandProcessingPort` ampliado, `OrdersRepository`, `CartsRepository`, `CustomersRepository`, `OrderReservationsPort`, `CustomerDirectoryPort`, `CatalogPricingPort`, `SettleWaiterPort` y `ClockPort`.

#### Scenario: Contract suites run on both sides
- **WHEN** se corren las pruebas de contrato del change contra los fakes y contra Postgres
- **THEN** cada uno de esos 11 puertos tiene su suite, las dos variantes pasan y `pnpm check:full` termina sin errores

### Requirement: Staff order responses carry the code and described lines
Las respuestas del personal de un pedido (crear, consultar, confirmar el pago y cancelar) SHALL llevar además `code` y, en cada línea, `productName`, `slug`, `size`, `color` y `photo` (el id y la revisión de la foto publicada del color pedido, o null). Esa descripción MUST NOT traer datos de la clienta.

#### Scenario: Read a described order
- **WHEN** Atención consulta por `GET /orders/:id` el pedido 12, de 1 par de «Sandalia Mia», talla 37, beige
- **THEN** la respuesta trae `code` `A-0012` y la línea con `productName` «Sandalia Mia», su `slug`, `size` 37, `color` beige y `photo` con `id` y `revision`

#### Scenario: Confirming returns the described order
- **WHEN** Atención confirma el pago de ese pedido
- **THEN** la respuesta trae el mismo `code` y las mismas líneas descritas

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

### Requirement: Confirming a payment can require the status that was read
«Confirmar pago» SHALL aceptar un estado esperado opcional. Si el pedido, ya conciliado, no está en ese estado, MUST responder 409 `ORDER_STATUS_CHANGED` con el estado actual, sin anotar el pago, sin abrir un caso y sin tocar otro pedido. Sin estado esperado, confirmar sigue igual.

#### Scenario: Expected status matches
- **WHEN** Atención confirma `A-0012` `RESERVED` con el estado esperado `RESERVED`
- **THEN** el pedido pasa a `CONFIRMING` como siempre

#### Scenario: Expected status no longer holds
- **WHEN** Atención confirma con el estado esperado `RESERVED` un pedido que ya venció
- **THEN** recibe 409 `ORDER_STATUS_CHANGED` con `EXPIRED` y el pedido no tiene pago anotado

#### Scenario: Without expected status
- **WHEN** Atención confirma desde «Pedidos» un pedido vencido, sin estado esperado
- **THEN** se registra el pago tardío como hasta ahora
