# live-updates Specification

## Purpose

Avisar en segundos a una página abierta que algo cambió, sin recargar y sin mandar datos en el aviso, con límites claros y sin perder cambios cuando se corta la conexión. Hoy lo usa el pedido de la tienda.

## Requirements

### Requirement: A visible change is announced without its data
Cuando cambia el estado, el paso de entrega o la modalidad de un pedido, la API SHALL avisar en 2 segundos o menos a cada página que lo está mirando. El aviso MUST decir solo que hubo un cambio: sin código del pedido, código de enlace, id, estado, montos ni datos de personas. Un cambio que no se guardó, o que no toca ninguno de esos tres datos, MUST NOT avisarse.

#### Scenario: Order marked prepared
- **WHEN** una página mira un pedido `PAID` y Despacho lo marca «preparado»
- **THEN** la página recibe un aviso `changed` en 2 segundos o menos

#### Scenario: Content of the notice
- **WHEN** se lee todo lo que llega por la conexión mientras un pedido pasa de `RESERVED` a `PAID` y a entregado
- **THEN** no aparece su código del pedido, su código de enlace, su id, su estado, su total, un nombre ni un teléfono

#### Scenario: Change that was not saved
- **WHEN** marcar «entregado» falla y el pedido queda como estaba
- **THEN** la página no recibe ningún aviso

#### Scenario: Reconciliation without changes
- **WHEN** la revisión periódica lee un pedido apartado y no cambia nada
- **THEN** la página no recibe ningún aviso

#### Scenario: Two changes at once
- **WHEN** dos personas del equipo cambian a la vez el paso y la modalidad de un mismo pedido
- **THEN** la página recibe un aviso después de cada cambio guardado, y al leer el pedido tras el último ve los dos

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
- **THEN** las tres respuestas son 404 `ORDER_NOT_FOUND`, se cierran enseguida y no ocupan ningún lugar

### Requirement: The connection tells that it is alive
La conexión SHALL mandar primero una señal `ready`, solo cuando ya puede recibir cambios, y después una señal de vida cada 25 segundos o menos, para que la página distinga «no hubo cambios» de «se cortó».

#### Scenario: Change right after opening
- **WHEN** un pedido cambia justo después de que la página recibe `ready`
- **THEN** la página recibe el aviso de ese cambio

#### Scenario: Quiet order
- **WHEN** pasan 60 segundos sin cambios
- **THEN** la página recibió al menos dos señales de vida y ningún aviso de cambio

### Requirement: A connection has a maximum age
Una conexión SHALL durar como máximo 30 minutos, y puede cortarse antes. Quien vuelve a conectarse MUST recibir `ready`, y lo que lea desde ese momento MUST incluir todo cambio guardado antes.

#### Scenario: Connection reaches its age limit
- **WHEN** una conexión cumple 30 minutos
- **THEN** la API la cierra y su lugar queda libre

#### Scenario: Change while disconnected
- **WHEN** un pedido cambia entre el cierre de una conexión y la apertura de la siguiente
- **THEN** al leer el pedido después del nuevo `ready` se ve el cambio

### Requirement: Open connections are limited
La API SHALL admitir como máximo 10 conexiones abiertas por pedido, 20 por IP de la clienta (una subred IPv6 /64 cuenta como una) y 500 en total; las que pasan MUST responder 503 `LIVE_LIMIT_REACHED` sin afectar a las abiertas. Abrir conexiones MUST tener su propio límite de 120 por IP en 60 segundos (429), aparte del de leer el pedido. Cerrar la página MUST liberar su lugar.

#### Scenario: Too many pages of one order
- **WHEN** hay 10 conexiones abiertas de un pedido y se abre otra
- **THEN** la nueva recibe 503, las 10 siguen recibiendo avisos y otro pedido se puede mirar

#### Scenario: Too many pages from one network
- **WHEN** una IP tiene 20 conexiones abiertas de varios pedidos y abre otra
- **THEN** la nueva recibe 503 y desde otra IP se puede abrir

#### Scenario: Page closed
- **WHEN** hay 10 conexiones de un pedido, una se cierra y se abre otra
- **THEN** la nueva se acepta

#### Scenario: Too many openings from one IP
- **WHEN** una IP abre y cierra la ruta 121 veces dentro de 60 segundos
- **THEN** la apertura 121 recibe 429, y leer el pedido desde esa IP sigue respondiendo 200
