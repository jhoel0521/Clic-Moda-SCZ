# order-desk Specification

## Purpose

Dar al personal una lista de pedidos por grupos y una búsqueda que encuentra un pedido por su código, por el teléfono, por el nombre o por lo que se pidió, para atender a la clienta aunque no recuerde su código.

## Requirements

### Requirement: Staff list orders by group
`GET /orders` SHALL responder `{ items, total, page, pageSize, webHold }` con los pedidos del `group` pedido: `awaiting` (`RESERVING`, `RESERVED` y `CONFIRMING`), `attention` (con motivo de atención), `paid` y `all`. Sin `group` y sin `q`, el grupo es `awaiting`. MUST ordenar del más nuevo al más viejo y dar 20 por `page` (desde 1). Un `group` desconocido o una `page` que no es un entero de 1 o más MUST responder 422 en ese campo.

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

### Requirement: Dispatch only lists paid orders
Atención y Gerente SHALL ver todos los grupos. Despacho MUST recibir solo pedidos `PAID`: para Despacho el grupo pedido se ignora y el único filtro de estado es `PAID`, también al buscar. Sin sesión la lista MUST responder 401.

#### Scenario: Dispatch asks for awaiting orders
- **WHEN** Despacho pide `group=awaiting` y existen pedidos `RESERVED` y `PAID`
- **THEN** recibe solo los `PAID`

#### Scenario: Dispatch asks for the attention group
- **WHEN** Despacho pide `group=attention` y existen un pedido `PAID` sin motivo de atención y uno `EXPIRED` con motivo
- **THEN** recibe solo el `PAID`

#### Scenario: Dispatch searches
- **WHEN** Despacho busca el código de un pedido `RESERVED`
- **THEN** recibe una lista vacía con `total` 0

#### Scenario: Without session
- **WHEN** alguien pide `GET /orders` sin sesión
- **THEN** recibe 401

### Requirement: Search by code
Con `q` de 1 a 60 caracteres tras recortar, la lista SHALL buscar. Si `q` es un código, MUST traer ese pedido. Un número de 1 a 4 dígitos no es un código: MUST buscarse como texto. Un `q` vacío tras recortar o de más de 60 caracteres MUST responder 422 en `q`.

#### Scenario: Code written loosely
- **WHEN** Atención busca `a12`
- **THEN** recibe el pedido `A-0012` y ningún otro

#### Scenario: Short number is text
- **WHEN** existe el pedido `A-0038` de un producto sin «38» en el nombre ni en el SKU, y otro con una línea de SKU `BOT-38`, y Atención busca `38`
- **THEN** recibe solo el pedido con la línea `BOT-38`

#### Scenario: Query too long
- **WHEN** Atención busca un texto de 61 caracteres
- **THEN** recibe 422 en `q`

### Requirement: Search by phone digits
Si `q`, sin espacios, guiones ni `+`, son solo dígitos y son 5 o más, la búsqueda SHALL traer los pedidos cuyo teléfono de la clienta contiene esos dígitos.

#### Scenario: Last digits of the phone
- **WHEN** la clienta tiene el teléfono `+59171234567` y Atención busca `34567`
- **THEN** recibe los pedidos de esa clienta

#### Scenario: Phone with country code and spaces
- **WHEN** Atención busca `+591 7123 4567`
- **THEN** recibe los pedidos de esa clienta

### Requirement: Search by names, product or SKU
Si `q` no es un código ni 5 o más dígitos, la búsqueda SHALL traer los pedidos en los que el texto aparece, sin distinguir mayúsculas, en el nombre de la clienta, el nombre de quien recibe, el nombre del producto de alguna línea o su SKU. `%` y `_` MUST buscarse como texto, no como comodines.

#### Scenario: The customer only remembers the product
- **WHEN** una clienta dice «hice un pedido de una sandalia» y Atención busca `SANDALIA`
- **THEN** recibe los pedidos con alguna línea de un producto cuyo nombre contiene «sandalia»

#### Scenario: By name
- **WHEN** Atención busca `anita`
- **THEN** recibe los pedidos cuya clienta o quien recibe se llama «Anita»

#### Scenario: A SKU is not a code
- **WHEN** Atención busca `BOT-38`
- **THEN** recibe los pedidos con una línea de SKU que contiene `BOT-38`

#### Scenario: Wildcards are literal
- **WHEN** Atención busca `50%`
- **THEN** solo recibe pedidos en los que aparece el texto `50%`

### Requirement: A search spans every group unless one is given
Con `q` y sin `group`, la búsqueda SHALL recorrer todos los pedidos que el rol puede ver. Con `q` y `group`, MUST buscar solo dentro de ese grupo.

#### Scenario: Paid order found from the default screen
- **WHEN** Atención busca el código de un pedido `PAID` sin mandar `group`
- **THEN** recibe ese pedido

#### Scenario: Search inside a group
- **WHEN** Atención busca ese mismo código con `group=awaiting`
- **THEN** recibe una lista vacía

### Requirement: Each listed order shows what a person needs
Cada ítem de `items` SHALL llevar `id`, `number`, `code`, `status`, `source`, `totalCents`, `deliveryMode`, `createdAt`, `expiresAt` (el menor vencimiento de sus reservas `ACTIVE`, o null), `attentionReason`, `paymentClaimedAt`, `paidAt`, `deliveryStatus`, `contact` (`phone` y `name` de la clienta, `recipientName` y `deliveryAddress`) y sus líneas descritas con unidades y precio.

#### Scenario: Row of a reserved web order
- **WHEN** Atención lista un pedido `WEB` `RESERVED` de 1 par de «Sandalia Mia», talla 37, beige, de 280 Bs, de la clienta «Ana»
- **THEN** el ítem trae su `number`, su `code`, `RESERVED`, `WEB`, `totalCents` 28000, `contact` con el teléfono, «Ana» y `deliveryAddress` null, `deliveryStatus` `PENDING`, el vencimiento de su reserva y una línea con «Sandalia Mia», 37, beige, 1 unidad y su foto

#### Scenario: Row of a paid home delivery
- **WHEN** Despacho lista un pedido `PAID` a domicilio con la dirección «Calle Sucre 123»
- **THEN** el ítem trae `paidAt`, `deliveryStatus` `PENDING`, `deliveryMode` `DELIVERY` y `contact.deliveryAddress` «Calle Sucre 123»

### Requirement: The list carries the web hold for staff who operate
Para Atención y Gerente, `webHold` SHALL ser `{ pairs, orders, limit }`: los pares y los pedidos `WEB` en `RESERVING` o `RESERVED`, y el tope global de la web. Para Despacho MUST ser null.

#### Scenario: Web hold in the list
- **WHEN** hay dos pedidos `WEB` `RESERVED` de 1 y 2 pares, uno `WEB` `PAID` de 1 par y uno `STAFF` `RESERVED` de 2 pares, con el tope en 200, y Atención pide la lista
- **THEN** `webHold` es `{ "pairs": 3, "orders": 2, "limit": 200 }`

#### Scenario: Dispatch does not get the web hold
- **WHEN** Despacho pide la lista
- **THEN** `webHold` es null

### Requirement: Order lines are described
La descripción de una línea SHALL traer, por su variante, el nombre del producto, su `slug`, la talla, el color y la foto principal: la de menor posición cuya imagen existe y está publicada, con su id y su revisión, o null. MUST describir también variantes y productos inactivos, porque un pedido viejo sigue mostrándose.

#### Scenario: First photo was deleted
- **WHEN** el producto tiene fotos en las posiciones 0 y 1 y la imagen de la posición 0 se borró
- **THEN** la foto de la línea es la de la posición 1

#### Scenario: Product without photos
- **WHEN** el producto no tiene fotos publicadas
- **THEN** la foto de la línea es null y el resto de la descripción está completa

#### Scenario: Inactive product
- **WHEN** el pedido es de un producto que el Gerente desactivó después
- **THEN** la línea sigue descrita con su nombre, talla y color

### Requirement: Listing does not grow its queries with the page
La lista y la descripción de sus líneas MUST leerse con una cantidad fija de consultas por petición, sin importar cuántos pedidos o líneas tenga la página.

#### Scenario: Twenty orders cost the same as two
- **WHEN** se cuentan las consultas a la base de una lista de 2 pedidos y de una de 20 pedidos de 2 líneas
- **THEN** las dos hacen la misma cantidad de consultas

### Requirement: Every new or extended port has a contract test
Cada puerto nuevo o ampliado por este change SHALL tener una prueba de contrato que MUST correr contra su fake y contra su implementación sobre Postgres: la lectura de la lista y la búsqueda, la descripción de las líneas, la lectura de precios ampliada con la resolución de SKU y el repositorio de pedidos ampliado con el tope global de la web.

#### Scenario: Contract suites run on both sides
- **WHEN** se corren las pruebas unitarias y las e2e de la API
- **THEN** cada una de esas cuatro suites pasa contra el fake y contra Postgres

### Requirement: Paid orders are listed by delivery step
`GET /orders?delivery=pending|prepared|delivered` SHALL traer solo los pedidos `PAID` en ese paso, para los tres roles, e ignorar `group`. `pending` y `prepared` MUST ir del pago más antiguo al más nuevo; `delivered`, de la entrega más nueva a la más antigua. Combina con `q` y la paginación. Otro valor MUST responder 422 en `delivery`.

#### Scenario: Orders to prepare, oldest first
- **WHEN** Despacho pide `delivery=pending` y hay tres pedidos `PAID` por preparar pagados a las 9:00, 10:00 y 11:00, uno `PREPARED` y uno `RESERVED`
- **THEN** recibe los tres por preparar en el orden 9:00, 10:00, 11:00 y `total` 3

#### Scenario: Delivered, newest first
- **WHEN** Atención pide `delivery=delivered` y hay dos pedidos entregados a las 12:00 y a las 16:00
- **THEN** recibe primero el de las 16:00

#### Scenario: Group is ignored
- **WHEN** Atención pide `group=awaiting&delivery=prepared`
- **THEN** recibe solo pedidos `PAID` `PREPARED`

#### Scenario: Step and search together
- **WHEN** Atención pide `delivery=pending&q=Ana` y hay un pedido por preparar y uno preparado de «Ana»
- **THEN** recibe solo el pedido por preparar de «Ana»

#### Scenario: Unknown step
- **WHEN** Atención pide `delivery=sent`
- **THEN** recibe 422 en `delivery`
