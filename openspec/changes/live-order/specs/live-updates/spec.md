# Spec Delta

## Purpose

Avisar en segundos a una página abierta que algo cambió, sin recargar y sin mandar datos en el aviso, con límites claros y sin perder cambios cuando se corta la conexión. Hoy lo usa el pedido de la tienda.

## ADDED Requirements

### Requirement: A visible change is announced without its data
Cuando cambia lo que la clienta ve de su pedido (el estado, el paso de entrega o la modalidad), el sistema SHALL avisar en 2 segundos o menos a cada página que lo está mirando. El aviso MUST decir solo que hubo un cambio: sin código, estado, montos ni datos de personas. Un cambio que no se guardó o que la clienta no ve MUST NOT avisarse.

#### Scenario: Order marked prepared
- **WHEN** una página mira un pedido `PAID` y Despacho lo marca «preparado»
- **THEN** la página recibe un aviso `changed` en 2 segundos o menos

#### Scenario: Content of the notice
- **WHEN** se lee todo lo que llega por la conexión mientras un pedido pasa de `RESERVED` a `PAID` y a entregado
- **THEN** no aparece su código, su id, su estado, su total, un nombre ni un teléfono

#### Scenario: Change that was not saved
- **WHEN** marcar «entregado» falla y el pedido queda como estaba
- **THEN** la página no recibe ningún aviso

#### Scenario: Reconciliation without changes
- **WHEN** la revisión periódica lee un pedido apartado y no cambia nada
- **THEN** la página no recibe ningún aviso

#### Scenario: Change of another order
- **WHEN** una página mira un pedido y cambia otro
- **THEN** no recibe ningún aviso

### Requirement: Only an existing web order can be watched
`GET /public/orders/:id/live` SHALL abrir sin sesión los avisos de un pedido `WEB`, por su id o por su código de enlace. Un pedido de otro origen, que no existe o un texto que no es ninguno de los dos MUST responder 404 `ORDER_NOT_FOUND`, igual en los tres casos y sin dejar una conexión abierta.

#### Scenario: Watch by link code
- **WHEN** se abre la ruta con el código de enlace de un pedido `WEB`
- **THEN** responde 200 con los avisos y sin caché

#### Scenario: Order that cannot be watched
- **WHEN** se abre la ruta con el id de un pedido `STAFF`, con un uuid que no existe y con `abc`
- **THEN** las tres respuestas son 404 `ORDER_NOT_FOUND`

### Requirement: The connection tells that it is alive
Al abrirse, la conexión SHALL mandar una señal `ready` solo cuando ya puede recibir cambios, y después una señal de vida cada 25 segundos o menos, para que la página distinga «no hubo cambios» de «se cortó».

#### Scenario: Change right after opening
- **WHEN** un pedido cambia justo después de que la página recibe `ready`
- **THEN** la página recibe el aviso de ese cambio

#### Scenario: Quiet order
- **WHEN** pasan 60 segundos sin cambios
- **THEN** la página recibió al menos dos señales de vida y ningún aviso de cambio

### Requirement: Changes missed during a cut are recovered
Si el servidor pierde la fuente de los avisos, SHALL volver a conectarse solo y, al lograrlo, MUST avisar un cambio a todas las páginas abiertas, porque pudo perderse alguno. Mientras no pueda recibir cambios, una conexión nueva MUST responder 503 y no quedar abierta sin avisos.

#### Scenario: Source lost and recovered
- **WHEN** se corta la conexión de avisos con la base, un pedido cambia y la conexión vuelve
- **THEN** la página que lo miraba recibe un aviso sin volver a abrirse

#### Scenario: Source unavailable on opening
- **WHEN** se abre la ruta y la base no acepta la conexión de avisos
- **THEN** la respuesta es 503

### Requirement: Open connections are limited
El sistema SHALL admitir como máximo 10 conexiones abiertas por pedido y 500 en total; las que pasan MUST responder 503 sin afectar a las abiertas. Abrir una conexión MUST contar en el límite de lecturas por IP de la clienta, y cerrar la página MUST liberar su lugar.

#### Scenario: Too many pages of one order
- **WHEN** hay 10 conexiones abiertas de un pedido y se abre otra
- **THEN** la nueva recibe 503, las 10 siguen recibiendo avisos y otro pedido se puede mirar

#### Scenario: Page closed
- **WHEN** hay 10 conexiones de un pedido, una se cierra y se abre otra
- **THEN** la nueva se acepta

### Requirement: Open pages do not delay an orderly close
Cuando la API se cierra de forma ordenada, SHALL cerrar antes las conexiones de avisos, y las páginas abiertas MUST NOT alargar ese cierre más de 2 segundos. Cada página MUST poder volver a conectarse sola cuando la API vuelve.

#### Scenario: Close with open pages
- **WHEN** se cierra la API de forma ordenada con 3 páginas mirando pedidos
- **THEN** las 3 conexiones se cierran y el cierre termina en 2 segundos o menos

#### Scenario: API back after a restart
- **WHEN** la API se reinicia con la página de un pedido abierta y el pedido cambia después
- **THEN** la página muestra el cambio sin que la clienta recargue
