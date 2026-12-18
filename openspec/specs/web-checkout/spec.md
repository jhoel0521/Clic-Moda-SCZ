# web-checkout Specification

## Purpose

Dejar que la tienda cree el pedido de la clienta sin sesión, con sus pares apartados al instante, y que la clienta siga su pedido por un enlace secreto sin que se muestren sus datos personales.

## Requirements

### Requirement: The shop places an order without a session
El sistema SHALL aceptar sin sesión `POST /public/orders` con la cabecera `Idempotency-Key` y el cuerpo `customer { phone, name }`, `lines [{ sku, units }]`, `deliveryMode` y `ref` opcional. MUST crear un pedido de origen `WEB`, sin creador, con las mismas reglas que un pedido del personal: aparta todo o nada, la misma clave y su huella, y responde 201 estable, 200 al repetir la clave y 202 en tránsito.

#### Scenario: Web order reserved
- **WHEN** con la cola de stock y el despachador de eventos encendidos, la tienda manda un pedido con un teléfono nuevo, el nombre «Ana», 1 par de un SKU publicado con stock y `PICKUP`
- **THEN** recibe 201 con el pedido `RESERVED`, su `code`, la línea descrita y su vencimiento, y en la base el pedido tiene origen `WEB`, `createdBy` nulo y una reserva `ACTIVE`

#### Scenario: Web order still in transit
- **WHEN** la tienda manda un pedido válido y la espera se agota con el pedido en `RESERVING`
- **THEN** recibe 202 con el pedido `RESERVING` y su `code`, y puede seguirlo por la vista pública

#### Scenario: Web order without stock
- **WHEN** con la cola de stock y el despachador de eventos encendidos, la tienda manda un pedido de un SKU publicado sin stock
- **THEN** recibe 201 con el pedido `REJECTED`, y ninguna reserva queda retenida

#### Scenario: Missing idempotency key
- **WHEN** la tienda manda un pedido sin la cabecera `Idempotency-Key`
- **THEN** recibe 422 en `idempotencyKey` y no se crea nada

#### Scenario: Body with the wrong shape
- **WHEN** la tienda manda un cuerpo cuyo `lines` no es una lista
- **THEN** recibe 400 y no se crea nada

### Requirement: A web order requires a name and a WhatsApp number
Un pedido `WEB` MUST traer `customer.phone` en E.164 y `customer.name` de 1 a 80 caracteres. Antes de medirlo, el nombre MUST limpiarse: sin caracteres de control ni de dirección del texto, con los saltos de línea y los espacios seguidos juntados en un espacio, y recortado. Si falta o no cumple, MUST responder 422 en ese campo sin crear nada. El nombre SHALL registrar a la clienta, que conserva el nombre ya conocido, y SHALL ser el nombre de quien recibe.

#### Scenario: Missing name
- **WHEN** la tienda manda un pedido sin `customer.name` o con un nombre de solo espacios
- **THEN** recibe 422 en `customer.name` y no se crea pedido ni clienta

#### Scenario: Name with line breaks and control characters
- **WHEN** la tienda manda el nombre «Ana», un salto de línea, «María», un carácter de control y un carácter que invierte la escritura
- **THEN** el pedido tiene «Ana María» como nombre de quien recibe

#### Scenario: Phone not in E.164
- **WHEN** la tienda manda `customer.phone` `71234567`
- **THEN** recibe 422 en `customer.phone` y no se crea nada

#### Scenario: Known customer with another name
- **WHEN** la clienta del teléfono `+59171234567` ya está registrada como «Ana Pérez» y la tienda manda un pedido de ese teléfono con el nombre «Anita»
- **THEN** la clienta sigue registrada como «Ana Pérez» y el pedido tiene «Anita» como nombre de quien recibe

### Requirement: Web order lines are given by SKU
Cada línea de un pedido `WEB` SHALL nombrar su variante por SKU, sin distinguir mayúsculas. Un SKU repetido en otra línea o que no existe MUST responder 422 en `lines[i].sku` antes de registrar a la clienta. Un SKU de una variante inactiva o no publicada MUST responder 422 en `lines[i].sku`. Los errores de unidades van en `lines[i].units`. En todos los casos no se crea pedido.

#### Scenario: Unknown SKU
- **WHEN** la tienda manda la segunda línea con el SKU `NO-EXISTE`
- **THEN** recibe 422 con el campo `lines[1].sku`, no se crea pedido y la clienta no queda registrada

#### Scenario: SKU no longer published
- **WHEN** la tienda manda una línea con el SKU de una variante cuyo producto se desactivó
- **THEN** recibe 422 en `lines[0].sku` y no se crea pedido

#### Scenario: Same SKU twice in different case
- **WHEN** la tienda manda las líneas `SAN-37-BEI` y `san-37-bei`
- **THEN** recibe 422 en `lines[1].sku` con «Ese producto está repetido», la clienta no queda registrada y no se crea nada

#### Scenario: Zero units
- **WHEN** la tienda manda una línea con 0 unidades
- **THEN** recibe 422 en `lines[0].units` y no se crea nada

### Requirement: Repeating a web order key returns the same order
Con una clave ya usada y el mismo contenido, `POST /public/orders` MUST devolver el pedido original, sin crear nada ni contar para los topes, aunque alguno de sus SKU haya dejado de estar publicado después: 200 si está estable, 202 si sigue en tránsito. Con la misma clave y otro contenido MUST responder 409 `ORDER_IDEMPOTENCY_CONFLICT`.

#### Scenario: Double submit
- **WHEN** la tienda manda dos veces el mismo pedido con la misma clave
- **THEN** la segunda respuesta es 200 con el mismo `id` y el mismo `code`, y existe un solo pedido

#### Scenario: Retry after the product was unpublished
- **WHEN** la tienda crea un pedido, el Gerente desactiva su producto y la tienda repite la petición con la misma clave
- **THEN** recibe 200 con el pedido original, no 422

#### Scenario: Same key, other content
- **WHEN** la tienda repite una clave ya usada con otras unidades
- **THEN** recibe 409 `ORDER_IDEMPOTENCY_CONFLICT` y no se crea nada

### Requirement: Web orders respect a global hold limit
Los pares de los pedidos `WEB` en `RESERVING` o `RESERVED`, más los del pedido nuevo, MUST NOT superar `WEB_HOLD_PAIRS_LIMIT` (200 por defecto). Si lo superan, `POST /public/orders` MUST responder 409 `WEB_HOLD_LIMIT_REACHED` sin crear nada. La cuenta se hace después de buscar la clave, así que un reintento devuelve su pedido. Los pedidos de otro origen no cuentan.

#### Scenario: Global limit reached
- **WHEN** con `WEB_HOLD_PAIRS_LIMIT` en 4 hay pedidos `WEB` `RESERVED` con 4 pares en total, y la tienda manda un pedido de 1 par de otro teléfono
- **THEN** recibe 409 `WEB_HOLD_LIMIT_REACHED` y no se crea pedido ni reserva

#### Scenario: Other orders do not count
- **WHEN** con `WEB_HOLD_PAIRS_LIMIT` en 4 hay un pedido `WEB` `PAID` de 2 pares, uno `STAFF` `RESERVED` de 2 pares y uno `WEB` `RESERVED` de 2 pares, y la tienda manda un pedido de 2 pares de otro teléfono
- **THEN** el pedido se crea

#### Scenario: Retry while the limit is full
- **WHEN** la tienda repite con la misma clave un pedido ya creado mientras el tope está lleno
- **THEN** recibe 200 con el pedido original

### Requirement: The public order view carries no personal data
La respuesta pública de un pedido SHALL llevar solo `id`, `code`, `linkCode`, `status`, `deliveryMode`, `deliveryStatus`, `totalCents`, `expiresAt`, `createdAt` y las líneas con `lineNo`, `productName`, `slug`, `size`, `color`, `sku`, `units`, `priceCents`, `status` y `photo`, y `refunds` sin las `VOID`, con `status`, `cents` y `at`. MUST NOT llevar teléfono, nombres, dirección, `customerId`, `number`, `ref`, creador, datos del pago ni motivos de atención o de vencimiento.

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

#### Scenario: Refund in the public view
- **WHEN** un pedido tiene una devolución `DUE` de 20000, una `DONE` de 28000 registrada por 25000 por `QR` con nota, y una `VOID`
- **THEN** `refunds` trae dos: la `DUE` con `cents` y `at` null, y la `DONE` con `cents` 25000 y `at` la hora del registro, sin `kind`, `method`, notas ni personas

#### Scenario: New order
- **WHEN** se crea un pedido con `POST /public/orders`
- **THEN** la respuesta trae `refunds` vacía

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

### Requirement: The public expiry is the earliest active hold
`expiresAt` de la vista pública SHALL ser el menor vencimiento de las reservas `ACTIVE` de las líneas no vendidas del pedido, o null si no tiene ninguna.

#### Scenario: Reserved order with two lines
- **WHEN** un pedido `RESERVED` tiene dos reservas `ACTIVE` que vencen a las 15:40 y a las 15:42
- **THEN** `expiresAt` es las 15:40

#### Scenario: Paid order
- **WHEN** el pedido está `PAID`
- **THEN** `expiresAt` es null

### Requirement: Checkout rules are public
`GET /public/checkout-rules` SHALL responder sin sesión `{ maxPairs, maxLines, holdSeconds }` con los valores de la configuración: el tope de pares por clienta, el máximo de líneas de un pedido y la duración de una reserva en segundos, con la misma caché pública de 15 s que el catálogo.

#### Scenario: Default rules
- **WHEN** la tienda pide las reglas con la configuración por defecto
- **THEN** recibe `{ "maxPairs": 2, "maxLines": 10, "holdSeconds": 1800 }`

#### Scenario: Configured rules
- **WHEN** la API arranca con `ORDER_MAX_PAIRS_PER_CUSTOMER=3` y `RESERVATION_TTL_SECONDS=900`
- **THEN** las reglas traen `maxPairs` 3 y `holdSeconds` 900

### Requirement: Web orders have their own limit per IP
`POST /public/orders` SHALL admitir por IP de la clienta como máximo `WEB_ORDER_LIMIT` peticiones (20 por defecto) en `WEB_ORDER_WINDOW_SECONDS` (600 por defecto); las que pasan el límite MUST responder 429 sin crear nada. La IP SHALL salir de `X-Forwarded-For` solo si llega de un origen de confianza (`TRUST_PROXY`). Este cupo MUST NOT compartirse con el de inicio de sesión ni con el de carritos, y MUST NOT contar los pedidos con sesión de clienta.

#### Scenario: Seventh order in the window
- **WHEN** con `WEB_ORDER_LIMIT` en 6, la tienda reenvía con la misma IP de la clienta 7 pedidos válidos de teléfonos distintos dentro de la ventana
- **THEN** los 6 primeros se procesan y el séptimo recibe 429 sin crear pedido

#### Scenario: Different IPs
- **WHEN** con `WEB_ORDER_LIMIT` en 6, la tienda, de confianza, reenvía 6 pedidos con `X-Forwarded-For` de una clienta y 1 con la IP de otra
- **THEN** el pedido de la segunda clienta no recibe 429

#### Scenario: Separate quotas
- **WHEN** una IP agotó su cupo de pedidos web
- **THEN** esa IP todavía puede emitir un código de carrito y el personal puede iniciar sesión

#### Scenario: Signed-in order on an exhausted IP
- **WHEN** una IP agotó su cupo y una clienta con sesión manda un pedido desde esa IP
- **THEN** el pedido se procesa

### Requirement: Web orders without the customer IP have their own quota
Un `POST /public/orders` sin `X-Forwarded-For` y sin sesión de clienta SHALL aceptarse y contarse en un cupo propio de «sin IP», de 200 peticiones en `WEB_ORDER_WINDOW_SECONDS`, y no en el cupo de ninguna IP. Cada uno MUST dejar en el registro de la API un aviso sin datos de la clienta. Un pedido con sesión sin `X-Forwarded-For` MUST contar solo en el cupo de su cuenta.

#### Scenario: Order without the customer IP
- **WHEN** con `WEB_ORDER_LIMIT` en 6, la tienda manda 7 pedidos válidos de teléfonos distintos sin `X-Forwarded-For`
- **THEN** ninguno recibe 429 y el registro de la API tiene 7 avisos de pedido sin IP

#### Scenario: Signed-in order without the customer IP
- **WHEN** una clienta con sesión manda un pedido sin `X-Forwarded-For`
- **THEN** el pedido se procesa, cuenta en el cupo de su cuenta y no deja aviso de pedido sin IP

### Requirement: Web order settings are bounded
`WEB_ORDER_LIMIT` MUST ser un entero de 1 a 1000, `WEB_ORDER_WINDOW_SECONDS` uno de 1 a 86400 y `WEB_HOLD_PAIRS_LIMIT` uno de 1 a 10000 para que la API arranque. Un valor fuera de rango o que no es un entero MUST impedir el arranque con un error que nombra la variable.

#### Scenario: Out-of-range web order settings stop the start
- **WHEN** la API arranca con `WEB_ORDER_LIMIT` en `0`, `1001` o `seis`, con `WEB_ORDER_WINDOW_SECONDS` en `0` o `86401`, o con `WEB_HOLD_PAIRS_LIMIT` en `0` o `10001`
- **THEN** no arranca y el error nombra la variable

### Requirement: Signed-in web orders have a limit per account
`POST /public/orders` con sesión de clienta SHALL admitir por cuenta como máximo `WEB_ORDER_LIMIT` peticiones en `WEB_ORDER_WINDOW_SECONDS`, con o sin IP de la clienta; las que pasan el límite MUST responder 429 sin crear nada. Otra cuenta en la misma IP MUST NOT verse afectada.

#### Scenario: Seventh order of one account
- **WHEN** con `WEB_ORDER_LIMIT` en 6, una cuenta manda 7 pedidos dentro de la ventana
- **THEN** el séptimo recibe 429 sin crear pedido

#### Scenario: Another account on the same IP
- **WHEN** una cuenta agotó su cupo y otra cuenta pide desde la misma IP
- **THEN** el pedido de la otra cuenta se procesa

### Requirement: An account holds a limited number of pairs
Los pares de los pedidos de una cuenta en `RESERVING`, `RESERVED` o `CONFIRMING`, más los del pedido nuevo, MUST NOT superar `ORDER_MAX_PAIRS_PER_CUSTOMER` (2 por defecto); si los superan, `POST /public/orders` MUST responder 409 `ACCOUNT_PAIR_LIMIT_EXCEEDED` sin crear nada. La cuenta se hace después de buscar la clave, así que un reintento devuelve su pedido. El tope global de la web vale también para estos pedidos.

#### Scenario: Third pair of one account
- **WHEN** una cuenta tiene 2 pares apartados con un teléfono y pide 1 par más con otro teléfono
- **THEN** recibe 409 `ACCOUNT_PAIR_LIMIT_EXCEEDED` y no se crea pedido ni reserva

#### Scenario: Retry while the account is full
- **WHEN** la tienda repite con la misma clave el pedido que llenó el tope de la cuenta
- **THEN** recibe 200 con el pedido original

### Requirement: A signed-in web order belongs to the account
`POST /public/orders` SHALL aceptar una sesión de clienta opcional. Con sesión, el pedido nuevo MUST nacer enlazado a esa cuenta. Repetir una clave MUST devolver el pedido original sin cambiar su cuenta. Sin sesión, con una cookie desconocida o con un token del personal, el pedido nuevo MUST nacer sin cuenta y sin 401. La respuesta MUST tener la misma forma con o sin sesión.

#### Scenario: Order with a session
- **WHEN** una clienta con sesión hace un pedido
- **THEN** el pedido queda enlazado a su cuenta y sale en `GET /customer/orders`

#### Scenario: Order without a session
- **WHEN** la tienda manda un pedido sin cookie de sesión
- **THEN** el pedido queda sin cuenta, como antes

#### Scenario: Replay by another account
- **WHEN** otra cuenta repite la misma `Idempotency-Key` y el mismo contenido de un pedido que ya es de una cuenta
- **THEN** recibe el pedido original y el pedido sigue en la primera cuenta

#### Scenario: Staff token on a web order
- **WHEN** la tienda manda un pedido con el token del Gerente y sin cookie de clienta
- **THEN** el pedido se crea sin cuenta

#### Scenario: Unknown cookie on a web order
- **WHEN** la tienda manda un pedido con una cookie de sesión inventada
- **THEN** el pedido se crea sin cuenta y no recibe 401

#### Scenario: Same response shape
- **WHEN** se comparan las claves de la respuesta de un pedido con sesión y de uno sin sesión
- **THEN** son las mismas
