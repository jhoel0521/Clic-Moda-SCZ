# Spec Delta

## MODIFIED Requirements

### Requirement: Web orders have their own limit per IP
`POST /public/orders` sin sesión de clienta SHALL admitir por IP como máximo `WEB_ORDER_LIMIT` peticiones (20 por defecto) en `WEB_ORDER_WINDOW_SECONDS` (600 por defecto); las que pasan el límite MUST responder 429 sin crear nada. La IP SHALL salir de `X-Forwarded-For` solo si llega de un origen de confianza (`TRUST_PROXY`). Este cupo MUST NOT compartirse con el de inicio de sesión ni con el de carritos, y MUST NOT contar los pedidos con sesión.

#### Scenario: Seventh order in the window
- **WHEN** con `WEB_ORDER_LIMIT` en 6, una misma IP manda 7 pedidos válidos dentro de la ventana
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

## ADDED Requirements

### Requirement: Signed-in web orders have a limit per account
`POST /public/orders` con sesión de clienta SHALL admitir por cuenta como máximo `WEB_ORDER_ACCOUNT_LIMIT` peticiones (10 por defecto, de 1 a 1000) en `WEB_ORDER_WINDOW_SECONDS`; las que pasan el límite MUST responder 429 sin crear nada. Otra cuenta en la misma IP MUST NOT verse afectada.

#### Scenario: Eleventh order of one account
- **WHEN** con los valores por defecto una cuenta manda 11 pedidos válidos dentro de la ventana
- **THEN** el undécimo recibe 429 sin crear pedido

#### Scenario: Another account on the same IP
- **WHEN** una cuenta agotó su cupo y otra cuenta pide desde la misma IP
- **THEN** el pedido de la otra cuenta se procesa

### Requirement: A signed-in web order belongs to the account
`POST /public/orders` SHALL aceptar una sesión de clienta opcional. Con sesión, el pedido creado o repetido MUST quedar enlazado a esa cuenta si no tenía cuenta; un pedido de otra cuenta MUST NOT cambiar de cuenta. Sin sesión, o con una credencial del personal, el pedido MUST quedar sin cuenta. La respuesta MUST NOT cambiar de forma.

#### Scenario: Order with a session
- **WHEN** una clienta con sesión hace un pedido
- **THEN** el pedido queda enlazado a su cuenta y sale en `GET /customer/orders`

#### Scenario: Order without a session
- **WHEN** la tienda manda un pedido sin cookie de sesión
- **THEN** el pedido queda sin cuenta, como antes

#### Scenario: Replay by another account
- **WHEN** otra cuenta repite la misma `Idempotency-Key` y el mismo contenido de un pedido que ya es de una cuenta
- **THEN** recibe el pedido original y el pedido sigue en la primera cuenta
