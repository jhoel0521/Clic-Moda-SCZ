# order-delivery Specification

## Purpose

El paso de entrega de un pedido pagado (por preparar, preparado y entregado), quién lo marca y la modalidad y la dirección de entrega de cada pedido.

## Requirements

### Requirement: A paid order has a delivery step
Todo pedido SHALL tener un paso de entrega: `PENDING` («por preparar»), `PREPARED` o `DELIVERED`. Empieza en `PENDING` y MUST seguir en `PENDING` mientras el pedido no esté `PAID`. Pasa solo de `PENDING` a `PREPARED` y de `PREPARED` a `DELIVERED`, guardando la hora y la persona de cada paso. `DELIVERED` significa que la clienta, o quien recibe por ella, ya tiene el pedido, también a domicilio. El estado del pedido sigue `PAID`.

#### Scenario: New order
- **WHEN** se crea un pedido `WEB`
- **THEN** su paso de entrega es `PENDING`, sin horas ni personas de entrega

#### Scenario: Prepared then delivered
- **WHEN** Despacho marca «preparado» y después «entregado» un pedido `PAID`, con un reloj inyectado en 10:00 y 15:00
- **THEN** el pedido sigue `PAID` con el paso `DELIVERED`, `preparedAt` 10:00, `deliveredAt` 15:00 y el id de Despacho en `preparedBy` y `deliveredBy`

#### Scenario: The database keeps the rule
- **WHEN** se intenta guardar con SQL, cada vez por separado: un pedido `RESERVED` con el paso `PREPARED`; un `PAID` `PREPARED` sin `prepared_at`; un `PAID` `DELIVERED` sin `delivered_by`; un `PAID` a domicilio `PREPARED` sin dirección; un pedido de recojo con dirección
- **THEN** la base rechaza los cinco

### Requirement: A paid order is marked prepared
`POST /orders/:id/prepared` SHALL pasar un pedido `PAID` de `PENDING` a `PREPARED` y responder 200 con el pedido. Sobre uno ya `PREPARED` o `DELIVERED` MUST responder 200 sin cambiar nada. Con otro estado MUST responder 409 `ORDER_TRANSITION_CONFLICT`, o 404 `ORDER_NOT_FOUND` si quien llama es Despacho. Un pedido a domicilio sin dirección MUST responder 409 `DELIVERY_ADDRESS_MISSING` sin cambiar nada.

#### Scenario: Pickup order prepared
- **WHEN** Despacho marca «preparado» un pedido `PAID` de recojo
- **THEN** recibe 200 con el paso `PREPARED`

#### Scenario: Prepared twice
- **WHEN** Despacho y Atención marcan «preparado» el mismo pedido, uno después del otro
- **THEN** los dos reciben 200, el paso es `PREPARED` y `preparedBy` es la primera persona

#### Scenario: Prepared after delivered
- **WHEN** Atención marca «preparado» un pedido `PAID` ya `DELIVERED`
- **THEN** recibe 200, el paso sigue `DELIVERED` y `preparedAt`, `preparedBy`, `deliveredAt` y `deliveredBy` no cambian

#### Scenario: Home delivery without address
- **WHEN** Despacho marca «preparado» un pedido `PAID` a domicilio sin dirección
- **THEN** recibe 409 `DELIVERY_ADDRESS_MISSING` y el paso sigue `PENDING`

#### Scenario: Unpaid order
- **WHEN** Atención marca «preparado» un pedido `CONFIRMING`
- **THEN** recibe 409 `ORDER_TRANSITION_CONFLICT` y nada cambia

#### Scenario: Dispatch on an unpaid order
- **WHEN** Despacho marca «preparado» o «entregado», o cambia la entrega, de un pedido `RESERVED`
- **THEN** las tres peticiones reciben 404 `ORDER_NOT_FOUND` y nada cambia

### Requirement: A prepared order is marked delivered
`POST /orders/:id/delivered` SHALL pasar un pedido `PAID` de `PREPARED` a `DELIVERED` y responder 200 con el pedido. Sobre uno ya `DELIVERED` MUST responder 200 sin cambiar nada. Sobre uno `PENDING`, o que no está `PAID`, MUST responder 409 `ORDER_TRANSITION_CONFLICT` sin cambiar nada (404 para Despacho si no está `PAID`).

#### Scenario: Delivered
- **WHEN** Despacho marca «entregado» un pedido `PREPARED`
- **THEN** recibe 200 con el paso `DELIVERED`

#### Scenario: Delivered twice at the same time
- **WHEN** dos personas marcan «entregado» el mismo pedido `PREPARED` a la vez
- **THEN** las dos reciben 200, el paso es `DELIVERED` y `deliveredAt` y `deliveredBy` son de una sola de ellas

#### Scenario: Skipping a step
- **WHEN** Despacho marca «entregado» un pedido `PAID` `PENDING`
- **THEN** recibe 409 `ORDER_TRANSITION_CONFLICT` y el paso sigue `PENDING`

### Requirement: The delivery mode and address are set by staff
`PUT /orders/:id/delivery` SHALL guardar `deliveryMode` y, a domicilio, `address` limpia (sin espacios de más ni caracteres de control) de 5 a 300 caracteres, o 422 en `address`. Otro modo MUST dar 422 en `deliveryMode`. De recojo MUST guardar la dirección nula aunque llegue una. Vale antes del pago. MUST responder 409 `ORDER_TRANSITION_CONFLICT` con el pedido `CANCELLED`, `REJECTED` o `DELIVERED`.

#### Scenario: Address of a home delivery
- **WHEN** Atención guarda `DELIVERY` con «  Calle Sucre 123,   Equipetrol » en un pedido `PAID`
- **THEN** recibe 200 y el pedido queda a domicilio con la dirección «Calle Sucre 123, Equipetrol»

#### Scenario: Delivery set before payment
- **WHEN** Atención guarda `DELIVERY` con «Calle Sucre 123» en un pedido `RESERVED` de recojo
- **THEN** recibe 200, el pedido queda a domicilio con esa dirección, el paso sigue `PENDING` y cada línea trae su `reservationStatus` y su `expiresAt`

#### Scenario: Switch to pickup
- **WHEN** Despacho guarda `PICKUP` en un pedido `PAID` a domicilio con dirección
- **THEN** el pedido queda de recojo y sin dirección

#### Scenario: Pickup ignores the address
- **WHEN** Atención guarda `PICKUP` con `address` «Calle Sucre 123»
- **THEN** recibe 200 y el pedido queda de recojo con la dirección nula

#### Scenario: Address too short or missing
- **WHEN** Atención guarda `DELIVERY` con «abc» y, en otra petición, sin `address`
- **THEN** las dos reciben 422 en `address` y nada cambia

#### Scenario: Delivered order
- **WHEN** Atención cambia la modalidad de un pedido `DELIVERED`
- **THEN** recibe 409 `ORDER_TRANSITION_CONFLICT` y nada cambia

#### Scenario: Unknown mode
- **WHEN** Atención guarda `deliveryMode` `MOTO`
- **THEN** recibe 422 en `deliveryMode` y nada cambia

### Requirement: Staff responses carry the delivery
Las respuestas del personal de un pedido SHALL llevar `deliveryStatus`, `preparedAt`, `preparedBy`, `deliveredAt` y `deliveredBy`, y su `contact` SHALL llevar `deliveryAddress`. La dirección es un dato personal: MUST NOT aparecer en ninguna respuesta pública ni de «Mis pedidos», ni en un evento.

#### Scenario: Staff reads a delivered order
- **WHEN** Despacho consulta un pedido entregado a domicilio
- **THEN** recibe `deliveryStatus` `DELIVERED`, sus horas y personas, y `contact.deliveryAddress` con la dirección

#### Scenario: The address never leaves staff routes
- **WHEN** se recorren las respuestas de `GET /public/orders/:id`, de `GET /customer/orders` y los eventos publicados de un pedido con dirección
- **THEN** no aparece la clave `deliveryAddress` ni el texto de la dirección
