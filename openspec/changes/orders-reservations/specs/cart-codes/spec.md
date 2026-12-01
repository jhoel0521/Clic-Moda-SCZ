# Spec Delta

## Purpose

Convertir el carrito que la clienta arma en la tienda en un código corto que el equipo o el agente leen con precio y disponibilidad recalculados en el servidor, y que se gasta una sola vez al crear el pedido.

## ADDED Requirements

### Requirement: The shop can issue a cart code without a session
El sistema SHALL recibir sin sesión las variantes y cantidades de un carrito y un `ref` opcional, y MUST devolver un código de 8 caracteres imposible de adivinar que vale 24 horas. MUST guardar solo variante y cantidad: cualquier precio que llegue se ignora.

#### Scenario: Cart issued
- **WHEN** la tienda envía un carrito con 2 variantes activas y publicadas y el `ref` "live-nov"
- **THEN** recibe un código de 8 caracteres y su vencimiento a 24 horas, y el carrito guarda el `ref`

#### Scenario: Altered price ignored
- **WHEN** el carrito llega con un precio de 1 Bs en una línea
- **THEN** el precio se descarta y al leer el código la línea muestra el precio real de la variante

### Requirement: An issued cart is validated
El sistema MUST rechazar como inválido, sin guardar nada, un carrito vacío, uno que supera el tamaño máximo de líneas o de unidades, uno con una variante que no existe o no está activa y publicada, o uno con un `ref` que no cumple su formato.

#### Scenario: Unpublished variant
- **WHEN** el carrito incluye una variante de un producto inactivo
- **THEN** el sistema responde inválido y no emite código

#### Scenario: Cart too large
- **WHEN** el carrito supera el máximo de líneas configurado
- **THEN** el sistema responde inválido y no emite código

### Requirement: Cart issuing is rate limited per client IP
El sistema MUST limitar cuántos carritos emite una misma IP de clienta en una ventana de tiempo y responder demasiadas solicitudes al pasarse. La IP MUST ser la de la clienta, no la del servidor de la tienda.

#### Scenario: Limit reached
- **WHEN** una misma IP emite más carritos que el límite dentro de la ventana
- **THEN** las solicitudes de más reciben 429 y no crean carrito, y otra IP sigue pudiendo emitir

### Requirement: Reading a code recalculates on the server and does not consume it
Atención y Gerente SHALL poder leer un código: el sistema MUST devolver cada línea con nombre, talla, color, precio y disponibilidad calculados en ese momento, o el motivo por el que no sirve (no existe, venció o ya se usó). Leerlo MUST NOT gastarlo.

#### Scenario: Read twice before reserving
- **WHEN** se lee dos veces el mismo código vigente y después se crea el pedido con él
- **THEN** las dos lecturas devuelven las líneas y el pedido se crea con esas líneas

#### Scenario: Unknown code
- **WHEN** se lee un código que no existe
- **THEN** el sistema informa que el código no existe

### Requirement: A cart code is consumed once when the order is created
Al crear un pedido con un código, el sistema SHALL gastar el código en la misma transacción que crea el pedido. Un código ya usado o vencido MUST rechazarse sin crear pedido. Si el pedido no se crea, el código MUST seguir vigente. Si el pedido luego se rechaza por stock, el código queda gastado.

#### Scenario: Consumed code rejected
- **WHEN** se crea un pedido con un código ya usado por otro pedido
- **THEN** el sistema lo rechaza indicando que el código ya se usó y no crea pedido

#### Scenario: Order refused by the pair limit
- **WHEN** se intenta crear un pedido con un código y se rechaza por el límite de pares
- **THEN** el código sigue vigente y se puede leer

#### Scenario: Expired code
- **WHEN** se crea un pedido con un código emitido hace más de 24 horas
- **THEN** el sistema lo rechaza indicando que el código venció

### Requirement: Expired carts are purged
El sistema SHALL borrar los carritos vencidos de forma acotada cada vez que emite un carrito nuevo, sin un temporizador propio.

#### Scenario: Purge on issue
- **WHEN** se emite un carrito y existen carritos vencidos sin usar
- **THEN** los vencidos se borran hasta el máximo por pasada y el carrito nuevo se emite igual
