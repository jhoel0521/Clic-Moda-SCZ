# Spec Delta

## Purpose

Que la clienta con cuenta vea los pedidos que hizo con la sesión abierta y el último pedido de su navegador, sin traer pedidos ajenos por un número que nadie verificó.

## ADDED Requirements

### Requirement: An order belongs to an account only through its account link
Un pedido SHALL pertenecer a una cuenta solo si tiene esa cuenta enlazada. El sistema MUST NOT enlazar pedidos por el teléfono de la cuenta ni por el de la clienta del pedido, porque el número no está verificado.

#### Scenario: Same number, no link
- **WHEN** una cuenta tiene el WhatsApp `+59171234567` y existe un pedido sin cuenta de ese número
- **THEN** ese pedido no aparece en el historial de la cuenta

### Requirement: The last order of the browser is claimed on sign-in
`POST /customer/orders/claim` con un `orderId` SHALL enlazar a la cuenta con sesión un pedido `WEB` sin cuenta. Si el pedido ya es de esa cuenta MUST responder 200 igual. Si no existe, no es `WEB` o es de otra cuenta, MUST responder 404 `ORDER_NOT_FOUND` sin cambiar nada.

#### Scenario: Claim the order just placed
- **WHEN** la clienta hizo un pedido sin sesión, crea su cuenta y la tienda reclama ese pedido
- **THEN** el pedido queda en su cuenta y aparece en su historial

#### Scenario: Order of another account
- **WHEN** una cuenta reclama un pedido que ya es de otra cuenta
- **THEN** recibe 404 `ORDER_NOT_FOUND` y el pedido sigue en la otra cuenta

#### Scenario: Two claims at once
- **WHEN** dos cuentas reclaman a la vez el mismo pedido sin cuenta
- **THEN** una lo recibe y la otra recibe 404

### Requirement: The account lists its orders without personal data
`GET /customer/orders?page=` SHALL devolver los pedidos de la cuenta con sesión, del más nuevo al más viejo, 20 por página, con `total`, y cada pedido con las mismas claves de la vista pública del pedido (código, estado, líneas descritas, total, modalidad y vencimiento). MUST NOT incluir teléfono ni nombres, y MUST leer la página sin una consulta por pedido.

#### Scenario: Two orders
- **WHEN** la cuenta tiene un pedido `PAID` de ayer y uno `RESERVED` de hoy
- **THEN** la primera página trae primero el `RESERVED` y después el `PAID`, con `total` 2

#### Scenario: Second page
- **WHEN** la cuenta tiene 25 pedidos y pide la página 2
- **THEN** recibe 5 pedidos y `total` 25

#### Scenario: Without a session
- **WHEN** se pide `GET /customer/orders` sin sesión
- **THEN** responde 401
