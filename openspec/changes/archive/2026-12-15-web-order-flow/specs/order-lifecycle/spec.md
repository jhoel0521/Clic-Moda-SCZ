# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: Each customer has a cap of reserved pairs on agent orders`
- TO: `### Requirement: Each customer has a cap of reserved pairs on agent and web orders`

## MODIFIED Requirements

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

### Requirement: Order routes are restricted by role
Crear, confirmar el pago y cancelar un pedido SHALL estar permitidos a Atención y Gerente. Consultar y listar pedidos SHALL estar permitido a Atención y Gerente, y a Despacho solo para pedidos `PAID`, con el contacto para coordinar la entrega. Sin sesión MUST responder 401; con otro rol, 403. Un id inexistente, o un pedido no `PAID` pedido por Despacho, MUST responder 404 `ORDER_NOT_FOUND`.

#### Scenario: Roles per route
- **WHEN** se llama a cada ruta de pedidos sin sesión y con la sesión de Despacho
- **THEN** las respuestas son estas, y ninguna llamada rechazada cambia nada:
  - `POST /orders`: 401 sin sesión; 403 con Despacho.
  - `GET /orders`: 401 sin sesión; 200 con Despacho, solo con pedidos `PAID`.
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

#### Scenario: Order id that is not a uuid
- **WHEN** Atención consulta, confirma el pago y cancela con un id que no tiene forma de uuid (por ejemplo, `abc`)
- **THEN** las tres peticiones reciben 404 `ORDER_NOT_FOUND`, sin leer reservas ni cambiar nada

#### Scenario: Staff can act on a web order
- **WHEN** Atención confirma el pago de un pedido `WEB` `RESERVED`
- **THEN** el pedido pasa por `CONFIRMING` a `PAID` igual que uno del personal

## ADDED Requirements

### Requirement: Staff order responses carry the code and described lines
Las respuestas del personal de un pedido (crear, consultar, confirmar el pago y cancelar) SHALL llevar además `code` y, en cada línea, `productName`, `slug`, `size`, `color` y `photo` (el id y la revisión de la foto principal publicada, o null). Esa descripción MUST NOT traer datos de la clienta.

#### Scenario: Read a described order
- **WHEN** Atención consulta por `GET /orders/:id` el pedido 12, de 1 par de «Sandalia Mia», talla 37, beige
- **THEN** la respuesta trae `code` `A-0012` y la línea con `productName` «Sandalia Mia», su `slug`, `size` 37, `color` beige y `photo` con `id` y `revision`

#### Scenario: Confirming returns the described order
- **WHEN** Atención confirma el pago de ese pedido
- **THEN** la respuesta trae el mismo `code` y las mismas líneas descritas
