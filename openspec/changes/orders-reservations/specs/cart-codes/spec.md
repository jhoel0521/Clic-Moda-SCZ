# Spec Delta

## Purpose

Convertir el carrito que la clienta arma en la tienda en un código corto que el equipo o el agente leen con precio y disponibilidad recalculados en el servidor, y que se gasta una sola vez al crear el pedido.

## ADDED Requirements

### Requirement: The shop can issue a cart code without a session
El sistema SHALL recibir sin sesión las variantes y cantidades de un carrito y un `ref` opcional, y MUST devolver un código de 8 caracteres en base32 de Crockford sacado de 40 bits aleatorios, que vale 24 horas por defecto (configurable). MUST guardar solo variante y cantidad: cualquier precio que llegue se ignora.

#### Scenario: Cart issued
- **WHEN** la tienda envía un carrito con 2 variantes activas y publicadas y el `ref` "live-nov"
- **THEN** recibe 201 con un código de 8 caracteres y su vencimiento a 24 horas, y el carrito guarda el `ref`

#### Scenario: Altered price ignored
- **WHEN** el carrito llega con un precio de 1 Bs en una línea
- **THEN** el precio se descarta y al leer el código la línea muestra el precio real de la variante

### Requirement: An issued cart is validated
El sistema MUST rechazar con 422, sin guardar nada, un carrito vacío, uno que supera el máximo de líneas o de unidades (10 y 10 por defecto, configurables), uno con una variante que no existe o no está publicada (la variante pedida activa, y su producto y su categoría activos), o uno con un `ref` que no cumple `^[a-z0-9_-]{1,32}$`.

#### Scenario: Empty cart
- **WHEN** la tienda envía un carrito sin líneas
- **THEN** el sistema responde 422 y no emite código

#### Scenario: Unpublished variant
- **WHEN** el carrito incluye una variante de un producto inactivo
- **THEN** el sistema responde 422 y no emite código

#### Scenario: Variant of an inactive category
- **WHEN** el carrito incluye una variante activa cuyo producto está activo pero cuya categoría está inactiva
- **THEN** el sistema responde 422 y no emite código

#### Scenario: Code collision is retried
- **WHEN** el generador de códigos de la prueba devuelve dos veces un código ya existente y después uno libre
- **THEN** el carrito se emite con el tercer código; si los cuatro intentos chocan, la emisión falla sin guardar nada

#### Scenario: Unknown variant
- **WHEN** el carrito incluye un id de variante que no existe
- **THEN** el sistema responde 422 y no emite código

#### Scenario: Cart too large
- **WHEN** el carrito tiene 11 líneas, o 11 unidades en total, con los máximos por defecto
- **THEN** el sistema responde 422 y no emite código

#### Scenario: Invalid ref
- **WHEN** el carrito llega con el `ref` "Live Nov!"
- **THEN** el sistema responde 422 y no emite código

### Requirement: Cart issuing is rate limited per client IP
El sistema MUST limitar los carritos que emite una misma IP de clienta (20 por 600 s por defecto, configurable) y responder 429 al pasarse. La IP MUST ser la de la clienta que reenvía en `X-Forwarded-For` un origen de confianza (por defecto, la misma máquina), no la del servidor de la tienda. El límite de inicio de sesión MUST NOT cambiar.

#### Scenario: Limit reached
- **WHEN** con un límite de 2 por ventana, la misma IP de clienta emite 3 carritos dentro de la ventana
- **THEN** el tercero recibe 429 y no crea carrito, y otra IP sigue pudiendo emitir

#### Scenario: Client IP behind the shop server
- **WHEN** dos peticiones llegan desde la dirección de confianza con `X-Forwarded-For` de dos clientas distintas, en una prueba que simula la cabecera
- **THEN** con un límite de 1 por ventana, cada clienta emite un carrito con 201, y una segunda emisión de la primera recibe 429

#### Scenario: How TRUST_PROXY is read
- **WHEN** la API arranca con `TRUST_PROXY` en `1`, en `false` y en `10.0.0.0/8`, y llega una petición con `X-Forwarded-For`
- **THEN** con `1` se toma la dirección de un salto, con `false` se ignora la cabecera y con la subred solo se confía en una dirección dentro de ella

#### Scenario: Untrusted forwarded header is warned once
- **WHEN** llegan dos peticiones con `X-Forwarded-For` desde una dirección en la que no se confía
- **THEN** la cabecera se ignora y el registro de la API tiene un solo aviso

#### Scenario: Login limit unchanged
- **WHEN** se agota el límite de emisión de carritos de una IP y después, desde esa IP, llegan 6 intentos de inicio de sesión con el mismo correo dentro de 15 minutos
- **THEN** el sexto intento recibe 429, y un inicio de sesión correcto con otro correo entra

### Requirement: Reading a code recalculates on the server and does not consume it
Atención y Gerente SHALL poder leer un código. El sistema MUST responder 200 con cada línea (nombre, talla, color, SKU, precio, subtotal, disponible y si alcanza para las unidades) calculados en ese momento, o 200 con `NOT_FOUND`, `EXPIRED` o `CONSUMED`, este último con el pedido que lo usó. Leerlo MUST NOT gastarlo. La lectura normaliza mayúsculas y las letras `O`, `I` y `L`.

#### Scenario: Read twice before reserving
- **WHEN** se lee dos veces el mismo código vigente y después se crea el pedido con él
- **THEN** las dos lecturas devuelven las líneas y el pedido se crea con esas líneas

#### Scenario: Unknown code
- **WHEN** se lee un código que no existe
- **THEN** el sistema responde 200 con el estado `NOT_FOUND`

#### Scenario: Consumed code tells its order
- **WHEN** se lee un código que ya se usó para crear un pedido
- **THEN** el sistema responde 200 con el estado `CONSUMED` y el id de ese pedido

#### Scenario: Expired code
- **WHEN** se lee un código emitido hace más de 24 horas (con un reloj inyectado)
- **THEN** el sistema responde 200 con el estado `EXPIRED`

#### Scenario: Ambiguous letters
- **WHEN** se lee en minúsculas un código y con `O` en lugar de `0`, `I` o `L` en lugar de `1`
- **THEN** el sistema encuentra el mismo carrito

#### Scenario: Dispatch cannot read a code
- **WHEN** Despacho intenta leer un código
- **THEN** el sistema responde 403

### Requirement: A cart code is consumed once when the order is created
Al crear un pedido con un código, el sistema SHALL gastarlo en la misma transacción que crea el pedido. Un código usado, vencido o inexistente MUST rechazarse con 409 `CART_CODE_CONSUMED`, `CART_CODE_EXPIRED` o `CART_CODE_NOT_FOUND`, sin crear pedido. Si el pedido no se crea, el código MUST seguir vigente; si luego se rechaza por stock, queda gastado.

#### Scenario: Consumed code rejected
- **WHEN** se crea un pedido con un código ya usado por otro pedido
- **THEN** el sistema responde 409 `CART_CODE_CONSUMED` y no crea pedido

#### Scenario: Two orders with the same code at once
- **WHEN** se crean a la vez dos pedidos con el mismo código vigente
- **THEN** exactamente uno se crea y el otro recibe 409 `CART_CODE_CONSUMED`

#### Scenario: Order refused by the pair limit
- **WHEN** se intenta crear un pedido de origen `AGENT` con un código y se rechaza con `PAIR_LIMIT_EXCEEDED`
- **THEN** el código sigue vigente y se puede leer

#### Scenario: Code spent by a rejected order
- **WHEN** se crea un pedido con un código y el pedido queda `REJECTED` por falta de stock
- **THEN** leer el código responde `CONSUMED` con el id de ese pedido, y crear otro pedido con él responde 409 `CART_CODE_CONSUMED`

#### Scenario: Expired code
- **WHEN** se crea un pedido con un código emitido hace más de 24 horas (con un reloj inyectado)
- **THEN** el sistema responde 409 `CART_CODE_EXPIRED`

#### Scenario: Unknown code on create
- **WHEN** se crea un pedido con un código que no existe
- **THEN** el sistema responde 409 `CART_CODE_NOT_FOUND` y no crea pedido

### Requirement: Expired carts are purged
El sistema SHALL borrar, cada vez que emite un carrito, hasta 100 carritos vencidos y no consumidos, sin un temporizador propio. Los carritos consumidos MUST conservarse, porque guardan el pedido que los usó.

#### Scenario: Purge on issue
- **WHEN** se emite un carrito y existen 150 carritos vencidos sin usar
- **THEN** se borran 100, el carrito nuevo se emite igual y los carritos consumidos siguen existiendo
