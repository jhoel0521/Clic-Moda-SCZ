# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
