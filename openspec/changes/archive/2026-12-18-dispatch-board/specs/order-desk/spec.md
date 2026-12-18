# Spec Delta

## MODIFIED Requirements

### Requirement: Each listed order shows what a person needs
Cada ítem de `items` SHALL llevar `id`, `number`, `code`, `status`, `source`, `totalCents`, `deliveryMode`, `createdAt`, `expiresAt` (el menor vencimiento de sus reservas `ACTIVE`, o null), `attentionReason`, `paymentClaimedAt`, `paidAt`, `deliveryStatus`, la hora de cada paso, `pickupAt`, `contact` (`phone` y `name` de la clienta, `recipientName`, `deliveryAddress` y `city`; sin el teléfono de quien recibe) y sus líneas descritas con unidades y precio.

#### Scenario: Row of a reserved web order
- **WHEN** Atención lista un pedido `WEB` `RESERVED` de 1 par de «Sandalia Mia», talla 37, beige, de 280 Bs, de la clienta «Ana»
- **THEN** el ítem trae su `number`, su `code`, `RESERVED`, `WEB`, `totalCents` 28000, `contact` con el teléfono, «Ana» y `deliveryAddress` null, `deliveryStatus` `PENDING`, el vencimiento de su reserva y una línea con «Sandalia Mia», 37, beige, 1 unidad y su foto

#### Scenario: Row of a paid home delivery
- **WHEN** Despacho lista un pedido `PAID` a domicilio con la dirección «Calle Sucre 123»
- **THEN** el ítem trae `paidAt`, `deliveryStatus` `PENDING`, `deliveryMode` `DELIVERY` y `contact.deliveryAddress` «Calle Sucre 123»

#### Scenario: Row of a delivered order
- **WHEN** Atención lista un pedido de terminal a «Cochabamba» entregado a las 15:00
- **THEN** el ítem trae `preparedAt`, `sentAt`, `deliveredAt` de las 15:00, `returnedAt` null y `contact.city` «Cochabamba»

### Requirement: Paid orders are listed by delivery step
`GET /orders?delivery=` SHALL aceptar `pending`, `prepared`, `delivered`, `open` (`PENDING`, `PREPARED` y `SENT`) y `closed` (`DELIVERED` y `RETURNED`), traer solo pedidos `PAID` en esos pasos, para los tres roles, e ignorar `group`. `pending`, `prepared` y `open` MUST ir del pago más antiguo al más nuevo; `delivered` y `closed`, del cierre más nuevo al más antiguo. Combina con `q` y la paginación. Otro valor MUST responder 422 en `delivery`.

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

#### Scenario: Open orders
- **WHEN** Atención pide `delivery=open` y hay un pedido `PAID` en cada uno de los cinco pasos
- **THEN** recibe los tres que faltan entregar, el pagado hace más tiempo primero

#### Scenario: Closed orders
- **WHEN** Atención pide `delivery=closed` y hay uno entregado a las 12:00 y uno cerrado con devolución a las 13:00
- **THEN** recibe primero el de las 13:00
