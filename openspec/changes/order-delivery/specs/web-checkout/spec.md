# Spec Delta

## MODIFIED Requirements

### Requirement: The public order view carries no personal data
La respuesta pública de un pedido SHALL llevar solo `id`, `code`, `status`, `deliveryMode`, `deliveryStatus`, `totalCents`, `expiresAt`, `createdAt` y las líneas con `lineNo`, `productName`, `slug`, `size`, `color`, `sku`, `units`, `priceCents`, `status` y `photo`. MUST NOT llevar teléfono, nombres, dirección, `customerId`, `number`, `ref`, creador, datos del pago ni motivos de atención o de vencimiento.

#### Scenario: Allowed keys only
- **WHEN** se recorre una respuesta de `POST /public/orders` y otra de `GET /public/orders/:id` de un pedido a domicilio con dirección, también sus objetos anidados
- **THEN** solo aparecen las claves permitidas y no aparece ninguna de `phone`, `name`, `customerId`, `number`, `ref`, `recipientName`, `deliveryAddress`, `preparedAt`, `preparedBy`, `deliveredAt`, `deliveredBy` ni `attentionReason`

#### Scenario: Line photo
- **WHEN** la línea es de un producto con foto principal publicada
- **THEN** `photo` trae `thumb` y `card` con las URL `/m/<id>/thumb-<revisión>.webp` y `/m/<id>/card-<revisión>.webp` y su `alt`; sin foto, `photo` es null

#### Scenario: Delivery step in the public view
- **WHEN** se lee por `GET /public/orders/:id` un pedido `PAID` marcado «preparado»
- **THEN** la respuesta trae `deliveryStatus` `PREPARED`
