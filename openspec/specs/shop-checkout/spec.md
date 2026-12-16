# shop-checkout Specification

## Purpose

Llevar a la clienta del carrito a un pedido apartado con su código, y de ahí a WhatsApp con un mensaje listo para pagar, explicándole en cada momento en qué estado está su pedido y qué sigue.

## Requirements

### Requirement: The order is confirmed from the cart
`/carrito` SHALL pedir nombre, WhatsApp y modalidad (a domicilio o recojo en el showroom) y decir, con las reglas de compra, que al confirmar los pares quedan apartados por ese tiempo y que el pago se hace por WhatsApp. Con sesión, nombre y WhatsApp MUST llegar con los de la cuenta, editables, o vacíos si la cuenta no los tiene. Al confirmar, la tienda MUST crear el pedido en la API desde su servidor con las líneas por SKU, el `ref` de la visita y la sesión si la hay.

#### Scenario: Confirm a cart
- **WHEN** la clienta con 1 par en el carrito escribe «Ana», `7123 4567`, elige recojo y toca «Confirmar pedido»
- **THEN** la API recibe un pedido con `customer.phone` `+59171234567`, `customer.name` «Ana», `PICKUP`, la línea por SKU y el `ref` de la visita

#### Scenario: What she reads before confirming
- **WHEN** las reglas dicen `holdSeconds` 1800
- **THEN** el formulario dice que sus pares quedan apartados 30 minutos y que paga por WhatsApp

#### Scenario: Form with the account data
- **WHEN** una clienta con sesión, cuenta «Ana» y WhatsApp `+59171234567` abre `/carrito`
- **THEN** el formulario llega con «Ana» y `7123 4567`

#### Scenario: Order sent with the session
- **WHEN** una clienta con sesión confirma el pedido
- **THEN** la API recibe el pedido con la cookie de sesión

### Requirement: The phone is normalized in the shop
La tienda SHALL aceptar el WhatsApp con espacios y guiones, y MUST convertirlo a E.164: 8 dígitos que empiezan con 6 o 7 se toman de Bolivia (`+591`); con `591` o `+591` delante se conservan. Otro número MUST mostrarse como error junto al campo, sin llamar a la API.

#### Scenario: Local number
- **WHEN** la clienta escribe `71-23-45-67`
- **THEN** la tienda manda `+59171234567`

#### Scenario: Number with country code
- **WHEN** la clienta escribe `+591 71234567`
- **THEN** la tienda manda `+59171234567`

#### Scenario: Not a Bolivian mobile number
- **WHEN** la clienta escribe `12345`
- **THEN** el campo muestra «Escribe tu WhatsApp de 8 dígitos» y no se llama a la API

### Requirement: One confirmation creates one order
El formulario SHALL llevar una clave de idempotencia creada al pintarlo y MUST reenviar la misma clave al repetirse tras un error, para que un doble toque o un reintento creen un solo pedido. Con JavaScript, el botón MUST desactivarse mientras se envía. Solo un pedido creado o un 409 `ORDER_IDEMPOTENCY_CONFLICT` MUST dar una clave nueva.

#### Scenario: Double tap
- **WHEN** la clienta toca dos veces «Confirmar pedido»
- **THEN** existe un solo pedido y las dos respuestas llevan a la misma página del pedido

#### Scenario: Retry after the API did not answer
- **WHEN** la API no respondió a tiempo, la tienda vuelve a pintar el formulario y la clienta confirma otra vez
- **THEN** la tienda manda la misma clave y recibe el pedido ya creado, si lo hubo

#### Scenario: Key used with another cart
- **WHEN** la API responde 409 `ORDER_IDEMPOTENCY_CONFLICT`
- **THEN** `/carrito` pide revisar el pedido y confirmar otra vez, con una clave nueva, y conserva lo escrito

### Requirement: The client IP reaches the API
La tienda SHALL mandar a la API la IP de la clienta en `X-Forwarded-For` al crear y al leer un pedido. La IP MUST ser el último valor de `X-Forwarded-For` que recibió la tienda, el que pone el proxy, y no el primero ni un valor del formulario. Si la tienda no conoce la IP, MUST NOT mandar la cabecera.

#### Scenario: Two customers behind the store server
- **WHEN** dos clientas con IP distintas confirman pedidos
- **THEN** la API recibe en `X-Forwarded-For` la IP de cada una

#### Scenario: Invented IP
- **WHEN** la tienda recibe una confirmación con `X-Forwarded-For: 198.51.100.9, 203.0.113.7`
- **THEN** la API recibe `X-Forwarded-For: 203.0.113.7`

#### Scenario: Unknown IP
- **WHEN** la tienda no puede leer la IP de la clienta
- **THEN** manda el pedido sin `X-Forwarded-For`

### Requirement: After confirming she lands on her order
Con el pedido creado (201, 200 o 202), la tienda SHALL redirigir con 303 a `/pedido/<id>` y recordar ese pedido en la cookie `ultimo_pedido`, `httpOnly` y de 7 días. El carrito MUST vaciarse solo si el pedido quedó `RESERVED` o sigue `RESERVING`; si quedó `REJECTED`, el carrito se conserva.

#### Scenario: Reserved order
- **WHEN** el pedido se crea `RESERVED`
- **THEN** la clienta llega a `/pedido/<id>` y el carrito queda vacío

#### Scenario: Order without stock
- **WHEN** con la cola de stock y el despachador de eventos encendidos, el pedido se crea `REJECTED` porque otra clienta apartó el último par
- **THEN** la clienta llega a `/pedido/<id>`, que dice que no se pudieron apartar sus pares, y el carrito conserva sus líneas

### Requirement: Confirmation errors keep what she typed
Si la API rechaza el pedido, `/carrito` SHALL volver a pintarse con lo escrito, el carrito y la misma clave. Un 422 de `customer.*` MUST mostrarse junto a su campo y uno de `lines[i].*` junto a su línea. Otro 4xx, un 5xx o la falta de respuesta MUST mostrarse en palabras con «Reintentar».

#### Scenario: Error on a line
- **WHEN** la API responde 422 en `lines[0].sku`
- **THEN** el mensaje aparece junto a la primera línea y el formulario conserva el nombre y el número

#### Scenario: API down
- **WHEN** la API no responde
- **THEN** `/carrito` dice que no se pudo confirmar, ofrece «Reintentar» y conserva lo escrito

### Requirement: Limits are explained without naming anyone
Los rechazos por un límite SHALL explicarse sin decir de quién son los pares apartados: 409 `PAIR_LIMIT_EXCEEDED` con el tope por número; 409 `WEB_HOLD_LIMIT_REACHED` con «Hay muchos pedidos en este momento. Intenta en unos minutos o escríbenos por WhatsApp» y el enlace al chat de la tienda (a Contacto si no hay número); 429 con «Hiciste varios pedidos seguidos. Intenta de nuevo en unos minutos».

#### Scenario: Pair cap reached
- **WHEN** el número que escribió la clienta ya tiene 2 pares apartados y confirma otro
- **THEN** `/carrito` dice «Este número ya tiene el máximo de 2 pares apartados a la vez. Intenta más tarde o escríbenos por WhatsApp» y conserva nombre, número y carrito

#### Scenario: Shop busy
- **WHEN** la API responde 409 `WEB_HOLD_LIMIT_REACHED`
- **THEN** `/carrito` dice «Hay muchos pedidos en este momento. Intenta en unos minutos o escríbenos por WhatsApp», enlaza al chat de la tienda y conserva lo escrito

#### Scenario: Too many orders from the same place
- **WHEN** la API responde 429
- **THEN** `/carrito` dice «Hiciste varios pedidos seguidos. Intenta de nuevo en unos minutos» y conserva lo escrito

### Requirement: The order page shows what she ordered
`/pedido/<id>` SHALL mostrar en grande el código del pedido, cada línea con foto, nombre, talla, color, unidades y precio, el total en formato «Bs 280,00», la modalidad y, si está apartado, hasta qué hora en la hora de Bolivia, con reloj de 24 horas. Un id que la API no reconoce MUST responder 404 con un enlace al catálogo.

#### Scenario: Reserved order page
- **WHEN** la clienta abre el pedido `A-0012` apartado hasta las 15:40 de Bolivia
- **THEN** ve «A-0012» en grande, la «Sandalia Mia» talla 37 beige con su foto, «Bs 280,00» y «Apartado hasta las 15:40»

#### Scenario: Unknown order
- **WHEN** alguien abre `/pedido/abc`
- **THEN** recibe 404 con un enlace al catálogo

### Requirement: The order page explains each state
La página SHALL nombrar el estado con texto, no solo con color: `RESERVING` «Estamos apartando tus pares», `RESERVED` «Apartado», `CONFIRMING` «Pago recibido, lo estamos confirmando», `PAID` «Pagado», `EXPIRED` «Venció el apartado», `REJECTED` «No pudimos apartar tus pares» y `CANCELLED` «Cancelado», cada uno con su paso siguiente. Un `PAID` preparado o entregado MUST nombrar ese paso en lugar de «Pagado»; sin el paso en la respuesta, se lee como por preparar.

#### Scenario: Paid order
- **WHEN** el pedido está `PAID` y por preparar
- **THEN** la página dice «Pagado» y que el equipo le escribe por WhatsApp para coordinar la entrega o el recojo

#### Scenario: Ready for pickup
- **WHEN** el pedido de recojo está `PAID` y preparado
- **THEN** la página dice «Listo para recoger» y «Ya puedes recogerlo en el showroom. Muestra tu código al llegar.»

#### Scenario: Ready to send
- **WHEN** el pedido a domicilio está `PAID` y preparado
- **THEN** la página dice «Listo para enviar» y «Te escribimos por WhatsApp cuando salga.»

#### Scenario: Delivered
- **WHEN** el pedido está `PAID` y entregado
- **THEN** la página dice «Entregado» y «Ya tienes tu pedido. Gracias por tu compra. Si algo no está bien, escríbenos por WhatsApp con tu código.», también si fue a domicilio

#### Scenario: Paid order without the step
- **WHEN** la API responde un pedido `PAID` sin `deliveryStatus`
- **THEN** la página dice «Pagado», igual que por preparar

#### Scenario: Expired order
- **WHEN** el pedido está `EXPIRED`
- **THEN** la página dice «Venció el apartado», invita a armar el pedido otra vez y, si ya pagó, a escribir por WhatsApp con su código

#### Scenario: Rejected order
- **WHEN** el pedido está `REJECTED`
- **THEN** la página dice «No pudimos apartar tus pares», que no se le cobró nada y enlaza al catálogo

### Requirement: Paying starts a WhatsApp chat with the order
En un pedido `RESERVED`, la acción principal SHALL ser «Pagar por WhatsApp», que abre el chat del número de la configuración con un mensaje que la clienta puede editar: `Pedido <código>`, una línea por cada línea del pedido en palabras, `Total: <total>` y `Quiero pagar.`. Precio y pares MUST leerse siempre del sistema. Sin número válido, la página da el código y enlaza a Contacto.

#### Scenario: Message for one pair
- **WHEN** el pedido `A-0012` tiene 1 par de «Sandalia Mia», talla 37, beige, y totaliza 280 Bs
- **THEN** el mensaje es, línea por línea: `Pedido A-0012`, `Sandalia Mia, talla 37, beige`, `Total: Bs 280,00` y `Quiero pagar.`

#### Scenario: Two units and no color
- **WHEN** la línea es de 2 pares de «Bota Andes», talla 38, sin color
- **THEN** su línea del mensaje es `Bota Andes, talla 38 (2 pares)`

#### Scenario: Shop without WhatsApp
- **WHEN** la configuración no tiene un número de WhatsApp válido
- **THEN** no aparece el botón y la página dice «Escríbenos con tu código A-0012» con un enlace a Contacto

### Requirement: The order page refreshes itself
Con JavaScript y la pestaña visible, la página SHALL volver a leer el pedido cada 10 s mientras esté `RESERVING`, `RESERVED` o `CONFIRMING`, y reemplazar sus bloques sin recargar ni mover el foco. MUST dejar de leerlo cuando esté `PAID`, `CANCELLED`, `REJECTED` o `EXPIRED`, y con la pestaña oculta. Sin JavaScript, MUST ofrecer el enlace «Actualizar estado».

#### Scenario: Reserving becomes reserved
- **WHEN** la clienta llega con el pedido `RESERVING` y a los pocos segundos queda `RESERVED`
- **THEN** la página muestra «Apartado» y el botón «Pagar por WhatsApp» sin recargar

#### Scenario: Refresh stops on a final state
- **WHEN** la página lee el pedido y está `PAID`
- **THEN** muestra «Pagado» y no vuelve a leerlo

#### Scenario: Without JavaScript
- **WHEN** la clienta no tiene JavaScript
- **THEN** ve el enlace «Actualizar estado», que vuelve a pedir la misma página

### Requirement: The order page stays private
`/pedido/<id>` SHALL responder con `noindex`, `Cache-Control: no-store` y `Referrer-Policy: no-referrer`, y sus enlaces externos MUST llevar `rel="noreferrer"`, para que el enlace secreto no llegue a buscadores, cachés ni otros sitios.

#### Scenario: Headers of the order page
- **WHEN** se pide `/pedido/<id>` de un pedido que existe
- **THEN** la respuesta trae `noindex`, `Cache-Control: no-store` y `Referrer-Policy: no-referrer`

### Requirement: Shop forms reject other sites
Los formularios `POST` de la tienda (agregar, cambiar, quitar y confirmar) SHALL rechazar con 403, sin cambiar nada, un envío desde otro sitio, también detrás del proxy de producción, donde la tienda MUST reconocer su propio dominio.

#### Scenario: Cross-site submission
- **WHEN** otro sitio envía un formulario `POST` a `/carrito` con `Sec-Fetch-Site: cross-site`
- **THEN** recibe 403 y el carrito no cambia

#### Scenario: Behind the proxy
- **WHEN** el proxy entrega a la tienda un envío de `/carrito` con el `Host` del sitio, `X-Forwarded-Proto: https` y el `Origin` del sitio, sin `Sec-Fetch-Site`
- **THEN** el envío se acepta

### Requirement: The shop invites to create an account without requiring it
Sin sesión, `/carrito` y `/pedido/<id>` SHALL mostrar después de la acción principal un bloque secundario «Crea tu cuenta y guarda tus pedidos», que dice qué gana (ver sus pedidos, guardar su lista y su carrito, no volver a escribir sus datos) y enlaza a `/cuenta/crear?volver=<página>`. MUST NOT impedir confirmar. Con sesión MUST NOT mostrarse.

#### Scenario: Invitation on the order page
- **WHEN** una visita sin sesión abre `/pedido/<id>`
- **THEN** ve «Crea tu cuenta y guarda tus pedidos» con un enlace a `/cuenta/crear?volver=/pedido/<id>`, después de la acción principal

#### Scenario: Signed in
- **WHEN** una clienta con sesión abre `/carrito`
- **THEN** no ve la invitación

#### Scenario: Older order page
- **WHEN** una visita sin sesión crea su cuenta desde un `/pedido/<id>` que no es el de su `ultimo_pedido`
- **THEN** la tienda reclama solo el pedido de `ultimo_pedido`, y el otro llega a su cuenta cuando el equipo valida su WhatsApp

### Requirement: The account pair limit is explained
Un 409 `ACCOUNT_PAIR_LIMIT_EXCEEDED` SHALL mostrarse en `/carrito` con «Tu cuenta ya tiene el máximo de 2 pares apartados a la vez. Paga o espera a que venzan, o escríbenos por WhatsApp», con el tope de las reglas de compra, y MUST conservar lo escrito y el carrito.

#### Scenario: Account pair cap reached
- **WHEN** la API responde 409 `ACCOUNT_PAIR_LIMIT_EXCEEDED` con `maxPairs` 2
- **THEN** `/carrito` dice «Tu cuenta ya tiene el máximo de 2 pares apartados a la vez. Paga o espera a que venzan, o escríbenos por WhatsApp» y conserva nombre, número y carrito
