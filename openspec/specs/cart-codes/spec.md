# cart-codes Specification

## Purpose

Convertir el carrito que la clienta arma en la tienda en un código corto que el equipo o el agente leen con precio y disponibilidad recalculados en el servidor, y que se gasta una sola vez al crear el pedido.

## Requirements

### Requirement: The shop can issue a cart code without a session
El sistema SHALL recibir sin sesión las variantes y cantidades de un carrito y un `ref` opcional, y MUST devolver un código de 8 caracteres en base32 de Crockford sacado de 40 bits aleatorios, que vale 24 horas por defecto (configurable). MUST guardar solo variante y cantidad: cualquier precio que llegue se ignora.

#### Scenario: Cart issued
- **WHEN** la tienda envía un carrito con 2 variantes activas y publicadas y el `ref` "live-nov"
- **THEN** recibe 201 con un código de 8 caracteres y su vencimiento a 24 horas, y el carrito guarda el `ref`

#### Scenario: Altered price ignored
- **WHEN** el carrito llega con un precio de 1 Bs en una línea
- **THEN** el precio se descarta y al leer el código la línea muestra el precio real de la variante

### Requirement: An issued cart is validated
El sistema MUST rechazar con 422 por campo, sin guardar nada: en `lines`, un carrito vacío o que supera el máximo de líneas o de unidades en total (10 y 10 por defecto, configurables); en `lines[i].units`, menos de 1; en `lines[i].variantId`, una variante repetida, inexistente o no publicada (activa, con producto y categoría activos); en `ref`, uno que no cumple `^[a-z0-9_-]{1,32}$`. Otra forma de cuerpo MUST responder 400.

#### Scenario: Cart body with the wrong shape
- **WHEN** la tienda envía un carrito cuyo campo `lines` es un texto en lugar de una lista
- **THEN** el sistema responde 400 y no emite código

#### Scenario: Empty cart
- **WHEN** la tienda envía un carrito sin líneas
- **THEN** el sistema responde 422 con el error en `lines` y no emite código

#### Scenario: Unpublished variant
- **WHEN** el carrito incluye una variante de un producto inactivo
- **THEN** el sistema responde 422 con el error en `lines[0].variantId` y no emite código

#### Scenario: Variant of an inactive category
- **WHEN** el carrito incluye una variante activa cuyo producto está activo pero cuya categoría está inactiva
- **THEN** el sistema responde 422 con el error en `lines[0].variantId` y no emite código

#### Scenario: Inactive variant of a published product
- **WHEN** el carrito incluye una variante inactiva de un producto activo que tiene otra variante activa
- **THEN** el sistema responde 422 con el error en `lines[0].variantId` y no emite código

#### Scenario: Unknown variant
- **WHEN** el carrito incluye un id de variante que no existe
- **THEN** el sistema responde 422 con el error en `lines[0].variantId` y no emite código

#### Scenario: Cart too large
- **WHEN** el carrito tiene 11 líneas, y en otra prueba 11 unidades en total repartidas en 2 líneas, con los máximos por defecto
- **THEN** en las dos el sistema responde 422 con el error en `lines` y no emite código

#### Scenario: Zero units and repeated variant
- **WHEN** el carrito llega, en dos pruebas, con una línea de 0 unidades y con la misma variante en sus líneas 0 y 1
- **THEN** el sistema responde 422 con el error en `lines[0].units` y en `lines[1].variantId` respectivamente, y no emite código

#### Scenario: Invalid ref
- **WHEN** el carrito llega con el `ref` "Live Nov!"
- **THEN** el sistema responde 422 con el error en `ref` y no emite código

### Requirement: A colliding cart code is regenerated
Si el código generado ya existe, el sistema MUST generar otro, hasta 4 intentos en total. Si los cuatro chocan, MUST responder 500 con el código `CART_CODE_UNAVAILABLE` sin guardar ningún carrito.

#### Scenario: Code collision is retried
- **WHEN** el repositorio de carritos de la prueba reporta choque en los dos primeros intentos de guardar y acepta el tercero
- **THEN** el carrito se emite con 201 y queda guardado un solo carrito

#### Scenario: Every attempt collides
- **WHEN** el repositorio de carritos de la prueba reporta choque en los cuatro intentos de guardar
- **THEN** el sistema responde 500 con `error` `CART_CODE_UNAVAILABLE` y el mensaje «Error interno», y no queda guardado ningún carrito

### Requirement: Cart issuing is rate limited per client IP
El sistema MUST limitar los carritos que emite una misma IP de clienta (20 por 600 s por defecto, configurable) y responder 429 al pasarse. La IP MUST ser la de la clienta que reenvía en `X-Forwarded-For` un origen de confianza (por defecto, la misma máquina), no la del servidor de la tienda. Esa cabecera MUST ignorarse si llega de un origen no confiable, con un solo aviso por proceso en el registro. La IP MUST NOT guardarse. El límite de inicio de sesión MUST NOT cambiar ni compartir el cupo.

#### Scenario: Limit reached
- **WHEN** con un límite de 2 por ventana, la misma IP de clienta emite 3 carritos dentro de la ventana
- **THEN** el tercero recibe 429 y no crea carrito, y otra IP sigue pudiendo emitir

#### Scenario: Client IP behind the shop server
- **WHEN** con un límite de 1 por ventana, llegan tres peticiones desde la dirección de confianza, en una prueba que simula la cabecera: una con `X-Forwarded-For` de la clienta A, otra de la clienta B y otra otra vez de la clienta A
- **THEN** la primera y la segunda emiten un carrito con 201, y la tercera recibe 429

#### Scenario: How TRUST_PROXY is read
- **WHEN** la API arranca, una vez por valor, con `TRUST_PROXY` sin definir, en `loopback`, en `true` y en `false`, y llega desde 127.0.0.1 una petición con `X-Forwarded-For: 203.0.113.7`
- **THEN** el límite cuenta la IP 203.0.113.7 sin definir (vale `loopback`), con `loopback` y con `true`, y cuenta 127.0.0.1 con `false`

#### Scenario: TRUST_PROXY with hops, subnets and lists
- **WHEN** la API arranca, una vez por valor, con `TRUST_PROXY` en `1`, en `10.0.0.0/8` y en `127.0.0.1,10.0.0.5`, y llega desde 127.0.0.1 una petición con `X-Forwarded-For: 203.0.113.7`
- **THEN** el límite cuenta 203.0.113.7 con `1` (un salto) y con la lista (127.0.0.1 es de confianza), y cuenta 127.0.0.1 con la subred, que no la incluye

#### Scenario: Untrusted forwarded header is warned once
- **WHEN** llegan dos peticiones con `X-Forwarded-For` desde una dirección en la que no se confía
- **THEN** la cabecera se ignora y el registro de la API tiene un solo aviso (capturado por un logger de prueba)

#### Scenario: Login does not use the cart quota
- **WHEN** con un límite de 2 carritos por ventana, la misma IP hace 5 intentos de inicio de sesión y después emite 2 carritos
- **THEN** los 2 carritos se emiten con 201

#### Scenario: Login limit unchanged
- **WHEN** se agota el límite de emisión de carritos de una IP y después, desde esa IP, llegan 6 intentos de inicio de sesión con el mismo correo dentro de 15 minutos
- **THEN** el sexto intento recibe 429, y un inicio de sesión correcto con otro correo entra

### Requirement: Reading a code recalculates on the server and does not consume it
Atención y Gerente SHALL poder leer un código; sin sesión MUST responder 401 y con otro rol 403. El sistema MUST responder 200 con cada línea (variante, nombre, talla, color, SKU, unidades, precio, subtotal, disponible y si alcanza para las unidades) calculados en cada lectura, o 200 con `NOT_FOUND`, `EXPIRED` o `CONSUMED`, este último con el pedido que lo usó. Leerlo MUST NOT gastarlo. La lectura normaliza mayúsculas y las letras `O`, `I` y `L`.

#### Scenario: Read twice before reserving
- **WHEN** se lee dos veces el mismo código vigente y después se crea el pedido con él
- **THEN** las dos lecturas devuelven las líneas y el pedido se crea con esas líneas

#### Scenario: Line details
- **WHEN** se lee un código vigente de un carrito con 2 unidades de una variante de 350 Bs que tiene 1 disponible
- **THEN** la respuesta trae el estado `VALID`, el código, el `ref`, el vencimiento y el total, y la línea trae nombre, talla, color, SKU, 2 unidades, precio 350 Bs, subtotal 700 Bs, disponible 1 y que no alcanza

#### Scenario: Availability changes between reads
- **WHEN** se lee un código vigente de 1 unidad de una variante con 1 disponible, después otro pedido aparta ese par, y se lee otra vez el código
- **THEN** la primera lectura trae disponible 1 y que alcanza, y la segunda disponible 0 y que no alcanza

#### Scenario: Variant unpublished after the cart was issued (read)
- **WHEN** se lee un código vigente cuyo carrito tiene una variante que dejó de estar publicada después de emitirlo
- **THEN** el estado sigue `VALID`, esa línea trae disponible 0 y que no alcanza, y el código no se gasta

#### Scenario: Unknown code
- **WHEN** se lee un código que no existe
- **THEN** el sistema responde 200 con el estado `NOT_FOUND`

#### Scenario: Consumed code tells its order
- **WHEN** se lee un código que ya se usó para crear un pedido
- **THEN** el sistema responde 200 con el estado `CONSUMED` y el id de ese pedido

#### Scenario: Expired code
- **WHEN** se lee un código emitido hace 24 horas o más (con un reloj inyectado que avanza exactamente 24 horas)
- **THEN** el sistema responde 200 con el estado `EXPIRED`

#### Scenario: Ambiguous letters
- **WHEN** se lee en minúsculas un código y con `O` en lugar de `0`, `I` o `L` en lugar de `1`
- **THEN** el sistema encuentra el mismo carrito

#### Scenario: Dispatch cannot read a code
- **WHEN** Despacho intenta leer un código
- **THEN** el sistema responde 403

#### Scenario: Reading a code without a session
- **WHEN** se intenta leer un código sin sesión
- **THEN** el sistema responde 401

### Requirement: A cart code is consumed once when the order is created
Cada pedido de los escenarios de este requisito se crea con una clave de idempotencia nueva. Al crear un pedido con un código, el sistema SHALL gastarlo en la misma transacción que crea el pedido. Un código usado, vencido o inexistente MUST rechazarse con 409 `CART_CODE_CONSUMED`, `CART_CODE_EXPIRED` o `CART_CODE_NOT_FOUND`, sin crear pedido. Si el pedido no se crea, el código MUST seguir vigente; si luego se rechaza por stock, queda gastado.

#### Scenario: Consumed code rejected
- **WHEN** se crea un pedido con un código ya usado por otro pedido
- **THEN** el sistema responde 409 `CART_CODE_CONSUMED` y no crea pedido

#### Scenario: Two orders with the same code at once
- **WHEN** se crean a la vez dos pedidos con el mismo código vigente y dos claves de idempotencia distintas
- **THEN** exactamente uno se crea y el otro recibe 409 `CART_CODE_CONSUMED`

#### Scenario: Order refused by the pair limit
- **WHEN** se intenta crear un pedido de origen `AGENT` con un código y se rechaza con `PAIR_LIMIT_EXCEEDED`
- **THEN** el código sigue vigente y se puede leer

#### Scenario: Code spent by a rejected order
- **WHEN** se crea un pedido con un código y el pedido queda `REJECTED` por falta de stock
- **THEN** leer el código responde `CONSUMED` con el id de ese pedido, y crear otro pedido con él responde 409 `CART_CODE_CONSUMED`

#### Scenario: Expired code
- **WHEN** se crea un pedido con un código emitido hace 24 horas o más (con un reloj inyectado que avanza exactamente 24 horas)
- **THEN** el sistema responde 409 `CART_CODE_EXPIRED`

#### Scenario: Unknown code on create
- **WHEN** se crea un pedido con un código que no existe
- **THEN** el sistema responde 409 `CART_CODE_NOT_FOUND` y no crea pedido

#### Scenario: Malformed code on create
- **WHEN** se crea un pedido con un código que no tiene la forma de un código de carrito (por ejemplo, `ABC`)
- **THEN** el sistema responde 409 `CART_CODE_NOT_FOUND`, no crea pedido y no registra a la clienta

### Requirement: Expired carts are purged
El sistema SHALL borrar, cada vez que emite un carrito, hasta 100 carritos vencidos y no consumidos, sin un temporizador propio. Los carritos consumidos MUST conservarse, porque guardan el pedido que los usó.

#### Scenario: Purge on issue
- **WHEN** se emite un carrito y existen 150 carritos vencidos sin usar
- **THEN** se borran 100, el carrito nuevo se emite igual y los carritos consumidos siguen existiendo

### Requirement: Cart settings are bounded
Cada variable de configuración de los carritos MUST ser un entero dentro de sus límites para que la API arranque: `CART_MAX_LINES` de 1 a 50, `CART_MAX_UNITS` de 1 a 50, `CART_TTL_SECONDS` de 60 a 604800, `CART_ISSUE_LIMIT` de 1 a 1000 y `CART_ISSUE_WINDOW_SECONDS` de 1 a 86400. Un valor fuera de rango o que no es un entero MUST impedir el arranque con un error que nombra la variable.

#### Scenario: Out-of-range cart settings stop the start
- **WHEN** la API arranca, una vez por cada valor, con `CART_MAX_LINES` en 0 y en 51, `CART_MAX_UNITS` en 0 y en 51, `CART_TTL_SECONDS` en 59 y en 604801, `CART_ISSUE_LIMIT` en 0 y en 1001, `CART_ISSUE_WINDOW_SECONDS` en 0 y en 86401, y `CART_MAX_LINES` en "diez"
- **THEN** en cada caso la API no arranca y el error nombra esa variable

### Requirement: TRUST_PROXY must be a valid value
`TRUST_PROXY` MUST ser un número de saltos, `true`, `false` o una lista separada por comas de direcciones, subredes o nombres de Express, y vale `loopback` si no se define. Una lista vacía o con una entrada que no es dirección, subred válida ni nombre de Express MUST impedir el arranque con un error que nombra la variable.

#### Scenario: Invalid TRUST_PROXY stops the start
- **WHEN** la API arranca, una vez por valor, con `TRUST_PROXY` en `no-es-una-direccion`, en `,` y en `10.0.0.0/99`
- **THEN** en los tres casos la API no arranca y el error nombra `TRUST_PROXY`
