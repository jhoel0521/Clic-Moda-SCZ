# customer-order-history Specification

## Purpose

Que la clienta con cuenta vea los pedidos que hizo con la sesión abierta, el último pedido de su navegador y, cuando el equipo valida su WhatsApp, los pedidos hechos antes con ese número, sin traer pedidos ajenos por un número que nadie validó.

## Requirements

### Requirement: An order belongs to an account only through its account link
Un pedido SHALL pertenecer a una cuenta solo si tiene esa cuenta enlazada. El sistema MUST NOT enlazar pedidos por el WhatsApp de una cuenta mientras ese número no esté validado.

#### Scenario: Same number, not validated
- **WHEN** una cuenta tiene el WhatsApp `+59171234567` sin validar y existe un pedido sin cuenta de ese número
- **THEN** ese pedido no aparece en el historial de la cuenta

### Requirement: Validating a WhatsApp brings its web orders
Al validar el WhatsApp de una cuenta, el sistema SHALL enlazarle los pedidos `WEB` sin cuenta hechos con ese número que existen en ese momento, y responder cuántos enlazó. MUST NOT mover pedidos de otra cuenta ni pedidos `STAFF`. Si el enlace falla, validar otra vez MUST terminarlo. Los pedidos posteriores sin sesión MUST NOT enlazarse solos.

#### Scenario: Orders of the validated number
- **WHEN** hay dos pedidos `WEB` sin cuenta de `+59171234567` y Atención valida ese número en una cuenta
- **THEN** la respuesta dice 2 y los dos pedidos aparecen en el historial de la cuenta

#### Scenario: Orders of another account stay
- **WHEN** hay un pedido de `+59171234567` que ya es de otra cuenta y uno `STAFF` de ese número
- **THEN** validar el número no los mueve

### Requirement: A web order without an account is claimed by a session
`POST /customer/orders/claim` con un `orderId` SHALL enlazar a la cuenta con sesión un pedido `WEB` sin cuenta y responder 200 `{ orderId }`. Si el pedido ya es de esa cuenta MUST responder 200 igual. Si no existe, no es `WEB`, es de otra cuenta o el id no es un uuid, MUST responder 404 `ORDER_NOT_FOUND` sin cambiar nada.

#### Scenario: Claim the order just placed
- **WHEN** la clienta hizo un pedido sin sesión, crea su cuenta y la tienda reclama ese pedido
- **THEN** el pedido queda en su cuenta y aparece en su historial

#### Scenario: Claim an order already mine
- **WHEN** la cuenta reclama un pedido que ya es suyo
- **THEN** recibe 200 y nada cambia

#### Scenario: Order of another account
- **WHEN** una cuenta reclama un pedido que ya es de otra cuenta
- **THEN** recibe 404 `ORDER_NOT_FOUND` y el pedido sigue en la otra cuenta

#### Scenario: Claim a staff or unknown order
- **WHEN** la cuenta reclama un pedido `STAFF`, un uuid que no existe y `abc`
- **THEN** las tres respuestas son 404 `ORDER_NOT_FOUND`

#### Scenario: Two claims at once
- **WHEN** dos cuentas reclaman a la vez el mismo pedido sin cuenta
- **THEN** una lo recibe y la otra recibe 404

### Requirement: The account lists its orders without personal data
`GET /customer/orders?page=` SHALL devolver los pedidos de la cuenta con sesión, del más nuevo al más viejo, 20 por página, con `total` y `page`, y cada pedido con las claves de la vista pública (`id`, `code`, `linkCode`, `status`, `deliveryMode`, `deliveryStatus`, `totalCents`, `expiresAt`, `createdAt` y sus líneas). `page` MUST ser un entero de 1 a 1000 (422 si no) y una página pasada del final viene vacía. MUST NOT incluir teléfono, nombres ni dirección.

#### Scenario: Two orders
- **WHEN** la cuenta tiene un pedido `PAID` de ayer, entregado a domicilio, y uno `RESERVED` de hoy
- **THEN** la primera página trae primero el `RESERVED` y después el `PAID` con `deliveryStatus` `DELIVERED`, con `total` 2, sin teléfono, nombres ni dirección

#### Scenario: Second page
- **WHEN** la cuenta tiene 25 pedidos y pide la página 2
- **THEN** recibe 5 pedidos y `total` 25

#### Scenario: Page out of range
- **WHEN** la cuenta pide `page=0` y, otra vez, `page=9` con 25 pedidos
- **THEN** la primera respuesta es 422 en `page` y la segunda trae una lista vacía con `total` 25

#### Scenario: Without a session
- **WHEN** se pide `GET /customer/orders` sin sesión
- **THEN** responde 401

### Requirement: The account knows whether an order can be added
`GET /customer/orders/:id/account-link` SHALL responder con sesión `{ link }`: `MINE` si el pedido ya es de esa cuenta, `AVAILABLE` si es `WEB` y no tiene cuenta, y `NONE` en cualquier otro caso, también si no existe o el id no es un uuid. MUST NOT decir de quién es ni cambiar nada. Sin sesión MUST responder 401.

#### Scenario: Order without an account
- **WHEN** la cuenta pregunta por un pedido `WEB` sin cuenta
- **THEN** recibe `AVAILABLE` y el pedido sigue sin cuenta

#### Scenario: Order already mine
- **WHEN** la cuenta pregunta por un pedido suyo
- **THEN** recibe `MINE`

#### Scenario: Order that cannot be added
- **WHEN** la cuenta pregunta por un pedido de otra cuenta, por uno `STAFF`, por un uuid que no existe y por `abc`
- **THEN** las cuatro respuestas son 200 con `NONE`, iguales entre sí

#### Scenario: Question without a session
- **WHEN** se pregunta sin sesión
- **THEN** responde 401
