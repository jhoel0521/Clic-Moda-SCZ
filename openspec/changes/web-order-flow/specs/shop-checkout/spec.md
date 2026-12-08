# Spec Delta

## Purpose

Llevar a la clienta del carrito a un pedido apartado con su código, y de ahí a WhatsApp con un mensaje listo para pagar, explicándole en cada momento en qué estado está su pedido y qué sigue.

## ADDED Requirements

### Requirement: The order is confirmed from the cart
`/carrito` SHALL pedir nombre, WhatsApp y modalidad (a domicilio o recojo en el showroom) y decir, con las reglas de compra, que al confirmar los pares quedan apartados por ese tiempo y que el pago se hace por WhatsApp. Al confirmar, la tienda MUST crear el pedido en la API desde su servidor con las líneas por SKU y el `ref` de la visita.

#### Scenario: Confirm a cart
- **WHEN** la clienta con 1 par en el carrito escribe «Ana», `7123 4567`, elige recojo y toca «Confirmar pedido»
- **THEN** la API recibe un pedido con `customer.phone` `+59171234567`, `customer.name` «Ana», `PICKUP`, la línea por SKU y el `ref` de la visita

#### Scenario: What she reads before confirming
- **WHEN** las reglas dicen `holdSeconds` 1800
- **THEN** el formulario dice que sus pares quedan apartados 30 minutos y que paga por WhatsApp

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

### Requirement: The client IP reaches the API
La tienda SHALL mandar a la API la IP de la clienta en `X-Forwarded-For` al crear el pedido, tomada de la petición que recibió y no de un valor del formulario, para que el límite por IP cuente a cada clienta y no a la tienda.

#### Scenario: Two customers behind the store server
- **WHEN** dos clientas con IP distintas confirman pedidos
- **THEN** la API recibe en `X-Forwarded-For` la IP de cada una

### Requirement: After confirming she lands on her order
Con el pedido creado (201, 200 o 202), la tienda SHALL redirigir con 303 a `/pedido/<id>` y recordar ese pedido en una cookie `httpOnly` de 7 días. El carrito MUST vaciarse solo si el pedido quedó `RESERVED` o sigue `RESERVING`; si quedó `REJECTED`, el carrito se conserva.

#### Scenario: Reserved order
- **WHEN** el pedido se crea `RESERVED`
- **THEN** la clienta llega a `/pedido/<id>` y el carrito queda vacío

#### Scenario: Order without stock
- **WHEN** el pedido se crea `REJECTED` porque otra clienta apartó el último par
- **THEN** la clienta llega a `/pedido/<id>`, que dice que no hubo stock, y el carrito conserva sus líneas

### Requirement: Confirmation errors keep what she typed
Si la API rechaza el pedido, `/carrito` SHALL volver a pintarse con lo escrito y el mensaje junto al campo o la línea: 422 de `customer.*` en su campo y de `lines[i].*` en su línea; 409 `PAIR_LIMIT_EXCEEDED` explica el tope por número; 429 pide intentar en unos minutos; sin respuesta ofrece reintentar.

#### Scenario: Pair cap reached
- **WHEN** la clienta ya tiene 2 pares apartados con su número y confirma otro
- **THEN** `/carrito` dice «Con este número puedes tener hasta 2 pares apartados a la vez. Paga o espera a que venzan los que ya tienes para pedir más» y conserva nombre, número y carrito

#### Scenario: Too many orders from the same place
- **WHEN** la API responde 429
- **THEN** `/carrito` dice «Hiciste varios pedidos seguidos. Intenta de nuevo en unos minutos» y conserva lo escrito

### Requirement: The order page shows what she ordered
`/pedido/<id>` SHALL mostrar en grande el código del pedido, cada línea con foto, nombre, talla, color, unidades y precio, el total en formato «Bs 280,00», la modalidad y, si está apartado, hasta qué hora en la hora de Bolivia. Un id que la API no reconoce MUST responder 404 con un enlace al catálogo.

#### Scenario: Reserved order page
- **WHEN** la clienta abre el pedido `A-0012` apartado hasta las 15:40 de Bolivia
- **THEN** ve «A-0012» en grande, la «Sandalia Mia» talla 37 beige con su foto, «Bs 280,00» y «Apartado hasta las 15:40»

#### Scenario: Unknown order
- **WHEN** alguien abre `/pedido/abc`
- **THEN** recibe 404 con un enlace al catálogo

### Requirement: The order page explains each state
La página SHALL nombrar el estado con texto, no solo con color: `RESERVING` «Estamos apartando tus pares», `RESERVED` «Apartado», `CONFIRMING` «Pago recibido, lo estamos confirmando», `PAID` «Pagado», `EXPIRED` «Venció el apartado», `REJECTED` «Sin stock» y `CANCELLED` «Cancelado», cada uno con su paso siguiente.

#### Scenario: Paid order
- **WHEN** el pedido está `PAID`
- **THEN** la página dice «Pagado» y que el equipo le escribe por WhatsApp para coordinar la entrega o el recojo

#### Scenario: Expired order
- **WHEN** el pedido está `EXPIRED`
- **THEN** la página dice «Venció el apartado», invita a armar el pedido otra vez y, si ya pagó, a escribir por WhatsApp con su código

#### Scenario: Rejected order
- **WHEN** el pedido está `REJECTED`
- **THEN** la página dice «Sin stock», que no se le cobró nada y enlaza al catálogo

### Requirement: Paying starts a WhatsApp chat with the order
En un pedido `RESERVED`, la acción principal SHALL ser «Pagar por WhatsApp», que abre el chat del número de la configuración con un mensaje que la clienta puede editar: `Pedido <código>`, una línea por par pedido en palabras, `Total: <total>` y `Quiero pagar.`. Precio y pares MUST leerse siempre del sistema. Sin número válido, la página da el código y enlaza a Contacto.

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
Con JavaScript y la pestaña visible, la página SHALL volver a leer el pedido cada 10 s mientras esté `RESERVING`, `RESERVED` o `CONFIRMING`, y reemplazar sus bloques sin recargar ni mover el foco; MUST detenerse en un estado estable distinto de `RESERVED`. Sin JavaScript, MUST ofrecer el enlace «Actualizar estado».

#### Scenario: Reserving becomes reserved
- **WHEN** la clienta llega con el pedido `RESERVING` y a los pocos segundos queda `RESERVED`
- **THEN** la página muestra «Apartado» y el botón «Pagar por WhatsApp» sin recargar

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
