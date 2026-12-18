# Spec Delta

## MODIFIED Requirements

### Requirement: The public order view carries no personal data
La respuesta pública de un pedido SHALL llevar solo `id`, `code`, `linkCode`, `status`, `deliveryMode`, `deliveryStatus`, `totalCents`, `expiresAt`, `createdAt` y las líneas con `lineNo`, `productName`, `slug`, `size`, `color`, `sku`, `units`, `priceCents`, `status` y `photo`. MUST NOT llevar teléfono, nombres, dirección, `customerId`, `number`, `ref`, creador, datos del pago ni motivos de atención o de vencimiento.

#### Scenario: Allowed keys only
- **WHEN** se recorre una respuesta de `POST /public/orders` y otra de `GET /public/orders/:id` de un pedido a domicilio con dirección, también sus objetos anidados
- **THEN** solo aparecen las claves permitidas y no aparece ninguna de `phone`, `name`, `customerId`, `number`, `ref`, `recipientName`, `deliveryAddress`, `preparedAt`, `preparedBy`, `deliveredAt`, `deliveredBy` ni `attentionReason`

#### Scenario: Line photo
- **WHEN** la línea es de un producto con una foto publicada de su color
- **THEN** `photo` trae `thumb` y `card` con las URL `/m/<id>/thumb-<revisión>.webp` y `/m/<id>/card-<revisión>.webp` y su `alt`, de la foto de ese color; sin fotos publicadas, `photo` es null

#### Scenario: Delivery step in the public view
- **WHEN** se lee por `GET /public/orders/:id` un pedido `PAID` marcado «preparado»
- **THEN** la respuesta trae `deliveryStatus` `PREPARED`

#### Scenario: Link code in the public view
- **WHEN** se crea un pedido por `POST /public/orders` y se lee por `GET /public/orders/:id`
- **THEN** las dos respuestas traen el mismo `linkCode` de 10 caracteres

### Requirement: Anyone with the link can follow a web order
`GET /public/orders/:id` SHALL responder sin sesión la vista pública de un pedido de origen `WEB`, por su id o por su código de enlace, con `Cache-Control: no-store`. Un pedido de otro origen, que no existe o un texto que no es uuid ni código de enlace MUST responder 404 `ORDER_NOT_FOUND`, igual en los tres casos y sin leer sus reservas. La lectura MUST NOT cambiar el pedido.

#### Scenario: Follow a web order
- **WHEN** alguien abre sin sesión la vista pública de un pedido `WEB` apartado
- **THEN** recibe 200 con el pedido `RESERVED`, su código, sus líneas y la cabecera `Cache-Control: no-store`

#### Scenario: Staff order is not public
- **WHEN** alguien pide la vista pública con el id de un pedido de origen `STAFF`
- **THEN** recibe 404 `ORDER_NOT_FOUND`, igual que con un id que no existe y con `abc`, y no se leyeron reservas

#### Scenario: Follow by link code
- **WHEN** alguien pide la vista pública con el código de enlace de un pedido `WEB`
- **THEN** recibe la misma respuesta que con su id

#### Scenario: Staff order by link code
- **WHEN** alguien pide la vista pública con el código de enlace de un pedido `STAFF`
- **THEN** recibe 404 `ORDER_NOT_FOUND`

### Requirement: Reading a web order has its own limit per IP
`GET /public/orders/:id` SHALL admitir como máximo 120 lecturas por IP de la clienta en 60 s; las que pasan el límite MUST responder 429. Una lectura sin IP de la clienta MUST NOT contarse. Este cupo MUST NOT compartirse con el de crear pedidos ni con el de abrir los avisos en vivo. Las direcciones IPv6 de una misma subred /64 MUST contarse como una sola IP.

#### Scenario: Too many reads from one IP
- **WHEN** una misma IP pide 121 veces la vista pública dentro de 60 s
- **THEN** la lectura 121 recibe 429

#### Scenario: IPv6 addresses of one network
- **WHEN** se pide 121 veces la vista pública dentro de 60 s desde dos direcciones IPv6 de la misma subred /64
- **THEN** la lectura 121 recibe 429
