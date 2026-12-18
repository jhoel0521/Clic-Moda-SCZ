# Spec Delta

## MODIFIED Requirements

### Requirement: Order routes are restricted by role
Crear, confirmar el pago, cancelar y cerrar con devolución un pedido SHALL estar permitidos a Atención y Gerente. Consultar y listar pedidos, leer el historial y toda acción de la entrega SHALL estar permitidos a los tres roles, y a Despacho solo sobre pedidos `PAID`, con el contacto para coordinar la entrega. Sin sesión MUST responder 401; con otro rol, 403. Un id inexistente, o un pedido no `PAID` pedido por Despacho, MUST responder 404 `ORDER_NOT_FOUND`.

#### Scenario: Roles per route
- **WHEN** se llama a cada ruta de pedidos sin sesión y con la sesión de Despacho
- **THEN** las respuestas son estas, y ninguna llamada rechazada cambia nada:
  - `POST /orders`: 401 sin sesión; 403 con Despacho.
  - `GET /orders`: 401 sin sesión; 200 con Despacho, solo con pedidos `PAID`.
  - `GET /orders/:id` de un pedido `PAID`: 401 sin sesión; 200 con Despacho.
  - `GET /orders/:id` de un pedido `RESERVED`: 401 sin sesión; 404 `ORDER_NOT_FOUND` con Despacho.
  - `POST /orders/:id/confirm-payment`: 401 sin sesión; 403 con Despacho.
  - `POST /orders/:id/cancel`: 401 sin sesión; 403 con Despacho.
  - `POST /orders/:id/return`: 401 sin sesión; 403 con Despacho.
  - `GET /orders/dispatch`: 401 sin sesión; 200 con Despacho.
  - `GET /orders/:id/history`, `PUT /orders/:id/delivery`, `PUT /orders/:id/note`, `PUT /orders/:id/tracking` y `POST /orders/:id/` con `prepared`, `sent`, `delivered`, `step-back`, `problem` y `problem/solved`, cada una de un pedido `PAID` en un paso que la admite: 401 sin sesión; 200 con Despacho.
  - Las mismas diez rutas de un pedido `RESERVED`: 401 sin sesión; 404 `ORDER_NOT_FOUND` con Despacho.

#### Scenario: Dispatch reads a paid order
- **WHEN** Despacho consulta un pedido `PAID` por su id
- **THEN** recibe el pedido con sus líneas, estado, número, su paso de entrega y el contacto (teléfono y nombre de la clienta, nombre de quien recibe y dirección de entrega)

#### Scenario: Dispatch reads an unpaid order
- **WHEN** Despacho consulta un pedido `RESERVED` por su id
- **THEN** recibe 404 `ORDER_NOT_FOUND`, igual que con un id inexistente

#### Scenario: Unknown order id
- **WHEN** Atención llama, con un id de pedido que no existe, a la consulta, al historial y a cada ruta que cambia un pedido
- **THEN** todas reciben 404 `ORDER_NOT_FOUND`

#### Scenario: Order id that is not a uuid
- **WHEN** Atención llama a las mismas rutas con un id que no tiene forma de uuid (por ejemplo, `abc`)
- **THEN** todas reciben 404 `ORDER_NOT_FOUND`, sin leer reservas ni cambiar nada

#### Scenario: Staff can act on a web order
- **WHEN** Atención confirma el pago de un pedido `WEB` `RESERVED`
- **THEN** el pedido pasa por `CONFIRMING` a `PAID` igual que uno del personal
