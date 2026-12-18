# Spec Delta

## MODIFIED Requirements

### Requirement: Staff list orders by group
`GET /orders` SHALL responder `{ items, total, page, pageSize, webHold }` con los pedidos del `group` pedido: `awaiting` (`RESERVING`, `RESERVED` y `CONFIRMING`), `attention` (con motivo de atención), `refund` (con una devolución `DUE`), `paid` y `all`. Sin `group` y sin `q`, el grupo es `awaiting`. MUST ordenar del más nuevo al más viejo (`refund`, al revés) y dar 20 por `page` (desde 1). Un `group` desconocido o una `page` que no es un entero de 1 o más MUST responder 422 en ese campo.

#### Scenario: Default group
- **WHEN** Atención pide `GET /orders` sin parámetros y existen pedidos `RESERVED`, `CONFIRMING`, `PAID` y `EXPIRED`
- **THEN** recibe solo los `RESERVED` y `CONFIRMING`, el más nuevo primero, con `page` 1, `pageSize` 20 y su `total`

#### Scenario: Attention group
- **WHEN** Atención pide `group=attention`
- **THEN** recibe solo los pedidos con motivo de atención, en cualquier estado

#### Scenario: Second page
- **WHEN** existen 25 pedidos `PAID` y Gerente pide `group=paid&page=2`
- **THEN** recibe los 5 más viejos y `total` 25

#### Scenario: Unknown group
- **WHEN** Atención pide `group=todos`
- **THEN** recibe 422 en `group`

#### Scenario: Refund group
- **WHEN** Atención pide `group=refund` y hay un pedido `RETURNED` con una devolución `DUE` de ayer, uno `CANCELLED` con una de hace 3 días, uno `DELIVERED` con una `DONE` y uno con una `VOID`
- **THEN** recibe primero el `CANCELLED`, cuya devolución `DUE` es la más antigua, y después el `RETURNED`, y `total` 2

## ADDED Requirements

### Requirement: The list says how many orders owe money
Para Atención y Gerente, toda respuesta de `GET /orders` SHALL llevar en `refundsDue` cuántos pedidos tienen al menos una devolución `DUE`, sin importar el grupo, el filtro ni la búsqueda. Para Despacho MUST ser null. Para los tres roles MUST llevar además `serverNow`, la hora del servidor.

#### Scenario: Two refunds in one order
- **WHEN** hay un pedido con dos devoluciones `DUE` y otro con una, y Atención pide `group=awaiting`
- **THEN** `refundsDue` es 2

#### Scenario: Dispatch
- **WHEN** Despacho pide la lista
- **THEN** `refundsDue` es null

#### Scenario: Server time
- **WHEN** cualquiera de los tres roles pide la lista
- **THEN** `serverNow` trae la hora del servidor, con `Z`

### Requirement: Each listed order says what it owes
Cada ítem de `items` SHALL llevar `refundDue`: `cents`, la suma de sus devoluciones `DUE`, y `since`, la hora en que se abrió la más antigua; o null si no tiene ninguna, o si lee Despacho.

#### Scenario: Row with money due
- **WHEN** un pedido tiene dos devoluciones `DUE` de 20000 y 3000, abiertas a las 10:00 y a las 12:00
- **THEN** `refundDue` es 23000 desde las 10:00

#### Scenario: Row without money due
- **WHEN** la única devolución del pedido está `DONE`
- **THEN** `refundDue` es null

#### Scenario: Row read by Dispatch
- **WHEN** Despacho lista un pedido pagado con una devolución `DUE`
- **THEN** `refundDue` es null
