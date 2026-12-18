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
Con el pedido creado (201, 200 o 202), la tienda SHALL redirigir con 303 a `/pedido/<código de enlace>` y sumarlo a la cookie `ultimo_pedido`, `httpOnly`, que recuerda hasta 20 pedidos de ese navegador, el más nuevo primero, cada uno 30 días desde que se hizo. El carrito MUST vaciarse solo si el pedido quedó `RESERVED` o sigue `RESERVING`; si quedó `REJECTED`, el carrito se conserva.

#### Scenario: Reserved order
- **WHEN** el pedido se crea `RESERVED`
- **THEN** la clienta llega a `/pedido/<código de enlace>` y el carrito queda vacío

#### Scenario: Order without stock
- **WHEN** con la cola de stock y el despachador de eventos encendidos, el pedido se crea `REJECTED` porque otra clienta apartó el último par
- **THEN** la clienta llega a la página de su pedido, que dice que no se pudieron apartar sus pares, y el carrito conserva sus líneas

#### Scenario: Second order from the same browser
- **WHEN** la clienta hace un pedido y al día siguiente otro, desde el mismo navegador
- **THEN** la cookie `ultimo_pedido` recuerda los dos, primero el de hoy

#### Scenario: Browser with the old cookie
- **WHEN** el navegador tiene una cookie `ultimo_pedido` de antes, con un solo id, y la clienta hace otro pedido
- **THEN** la cookie recuerda los dos

#### Scenario: More than 20 orders
- **WHEN** el navegador ya recuerda 20 pedidos y la clienta hace otro
- **THEN** la cookie recuerda 20 y el más viejo sale

#### Scenario: Each order has its own 30 days
- **WHEN** la clienta hizo un pedido hace 31 días y otro hace 10, y hace uno nuevo
- **THEN** la cookie recuerda el nuevo y el de hace 10 días, y no el de hace 31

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
La página SHALL nombrar el estado con texto, no solo con color: `RESERVING` «Estamos apartando tus pares», `RESERVED` «Apartado», `CONFIRMING` «Pago recibido, lo estamos confirmando», `PAID` «Pagado», `EXPIRED` «Venció el apartado», `REJECTED` «No pudimos apartar tus pares» y `CANCELLED` «Cancelado», cada uno con su paso siguiente. Un `PAID` que ya avanzó en su entrega MUST nombrar ese paso en lugar de «Pagado»; sin el paso en la respuesta, se lee como por preparar.

#### Scenario: Paid order
- **WHEN** el pedido está `PAID` y por preparar
- **THEN** la página dice «Pagado» y que el equipo le escribe por WhatsApp para coordinar la entrega o el recojo

#### Scenario: Ready for pickup
- **WHEN** el pedido de recojo está `PAID` y preparado
- **THEN** la página dice «Listo para recoger» y «Te esperamos en el showroom a la hora acordada. Muestra tu código al llegar. Si no tienes cita, escríbenos por WhatsApp.»

#### Scenario: Ready to send
- **WHEN** el pedido a domicilio está `PAID` y preparado
- **THEN** la página dice «Listo para enviar» y «Ya lo preparamos para ti. Te escribimos por WhatsApp cuando salga.»

#### Scenario: Ready for the terminal
- **WHEN** el pedido de terminal está `PAID` y preparado
- **THEN** la página dice «Listo para enviar» y «Ya lo preparamos para ti. Lo llevamos a la terminal y te escribimos por WhatsApp.»

#### Scenario: On the way
- **WHEN** el pedido está `PAID` y `SENT`, uno a domicilio y otro de terminal
- **THEN** la página dice «En camino» y, en el primero, «Tu pedido va hacia ti. Ten tu celular a mano por si te llaman. El viaje lo pagas al recibirlo.»; en el segundo, «Tu pedido va rumbo a tu ciudad. Te escribimos por WhatsApp con los datos para recogerlo. El envío lo pagas ahí.»

#### Scenario: Closed with a return
- **WHEN** el pedido está `PAID` y `RETURNED`, con una devolución `DUE`
- **THEN** la página dice «Pedido con devolución» y «Tu dinero está seguro y te lo devolvemos. Te escribimos por WhatsApp para coordinarlo; si prefieres, escríbenos tú con tu código.», y «Mis pedidos» lo nombra igual

#### Scenario: Delivered
- **WHEN** el pedido está `PAID` y entregado
- **THEN** la página dice «Entregado» y «Gracias por elegirnos. ¡Que disfrutes cada paso! Si algo no está bien, escríbenos por WhatsApp con tu código.», también si fue a domicilio

#### Scenario: Paid order without the step
- **WHEN** la API responde un pedido `PAID` sin `deliveryStatus`
- **THEN** la página dice «Pagado», igual que por preparar

#### Scenario: Step the shop does not know
- **WHEN** la API responde un pedido `PAID` con un paso o una modalidad que esta tienda no conoce
- **THEN** la página dice «Pagado», no falla y no inventa cómo se entrega

#### Scenario: Expired order
- **WHEN** el pedido está `EXPIRED`
- **THEN** la página dice «Venció el apartado», invita a armar el pedido otra vez y, si ya pagó, a escribir por WhatsApp con su código

#### Scenario: Rejected order
- **WHEN** el pedido está `REJECTED` y no tiene devoluciones `DUE` ni `DONE`
- **THEN** la página dice «No pudimos apartar tus pares», que no se le cobró nada y enlaza al catálogo

### Requirement: Paying starts a WhatsApp chat with the order
En un pedido `RESERVED`, la acción principal SHALL ser «Pagar por WhatsApp», que abre el chat del número de la configuración con un mensaje que la clienta puede editar: `Pedido <código>`, una línea por cada línea del pedido en palabras, `Total: <total>`, `Ver pedido: <enlace corto>` y `Quiero pagar.`. Precio y pares MUST leerse siempre del sistema. Sin número válido, la página da el código y enlaza a Contacto.

#### Scenario: Message for one pair
- **WHEN** el pedido `A-0012`, con código de enlace `7K3M9QX2AB`, tiene 1 par de «Sandalia Mia», talla 37, beige, y totaliza 280 Bs
- **THEN** el mensaje es, línea por línea: `Pedido A-0012`, `Sandalia Mia, talla 37, beige`, `Total: Bs 280,00`, `Ver pedido: https://<dominio de la tienda>/pedido/7K3M9QX2AB` y `Quiero pagar.`

#### Scenario: Two units and no color
- **WHEN** la línea es de 2 pares de «Bota Andes», talla 38, sin color
- **THEN** su línea del mensaje es `Bota Andes, talla 38 (2 pares)`

#### Scenario: Shop without WhatsApp
- **WHEN** la configuración no tiene un número de WhatsApp válido
- **THEN** no aparece el botón y la página dice «Escríbenos con tu código A-0012» con un enlace a Contacto

#### Scenario: Link opened by the team
- **WHEN** alguien del equipo abre desde el chat el enlace del mensaje, sin sesión
- **THEN** ve la página de ese pedido

### Requirement: The order page refreshes itself
Con JavaScript, la pestaña visible y la conexión en vivo abierta, la página SHALL mostrar un cambio de estado, de paso, de modalidad o de una devolución en 5 segundos o menos, y la hora del apartado o el estado de una línea en 60, sin recargar ni mover el foco, hasta que el pedido esté entregado, cerrado con devolución, `CANCELLED` o `REJECTED`, y sin dinero por devolver. Al volver a la pestaña MUST leerlo enseguida; oculta, MUST NOT leerlo. Sin JavaScript, MUST ofrecer «Actualizar estado».

#### Scenario: Reserving becomes reserved
- **WHEN** la clienta llega con el pedido `RESERVING` y a los pocos segundos queda `RESERVED`
- **THEN** la página muestra «Apartado» y el botón «Pagar por WhatsApp» sin recargar

#### Scenario: From paid to delivered without reloading
- **WHEN** la clienta deja abierta la página de un pedido `PAID` de recojo y el equipo lo marca «preparado» y después «entregado»
- **THEN** la página muestra «Listo para recoger» y después «Entregado», cada uno en 5 segundos o menos y sin recargar

#### Scenario: Delivery mode changed by the team
- **WHEN** el equipo cambia el pedido de recojo a domicilio, y después a terminal, con la página abierta
- **THEN** la página dice «Entrega a domicilio» y después «Envío por terminal», sin recargar

#### Scenario: A step is undone
- **WHEN** el equipo marca «preparado» y lo deshace con la página abierta
- **THEN** la página vuelve a «Pagado» sin recargar

#### Scenario: Delivered by mistake
- **WHEN** el equipo marca «entregado», la página lo muestra y el equipo lo deshace
- **THEN** esa página sigue en «Entregado» hasta que la clienta la abre o la actualiza

#### Scenario: Refresh stops on a final state
- **WHEN** la página lee el pedido y está entregado, cerrado con devolución, `CANCELLED` o `REJECTED`, sin ninguna devolución `DUE`
- **THEN** muestra ese estado, cierra la conexión y no vuelve a leerlo

#### Scenario: Hidden tab
- **WHEN** la clienta cambia de pestaña
- **THEN** la página cierra la conexión y no lee el pedido hasta que vuelve

#### Scenario: Hold extended by the team
- **WHEN** el equipo alarga el apartado con la página abierta
- **THEN** la hora nueva aparece en 60 segundos o menos

#### Scenario: Late payment revives the order
- **WHEN** la página muestra «Venció el apartado» y el equipo confirma un pago tardío con los pares disponibles
- **THEN** la página pasa sola a «Pagado»

#### Scenario: Late payment without pairs
- **WHEN** el equipo confirma un pago tardío y los pares ya no están
- **THEN** la página vuelve sola a «Venció el apartado», que pide escribir por WhatsApp con su código si ya pagó

#### Scenario: Order erased meanwhile
- **WHEN** la página lee el pedido y recibe 404
- **THEN** conserva lo que muestra, deja de leer y ofrece «Actualizar estado», sin decir que sigue intentando

#### Scenario: Back to the tab
- **WHEN** el pedido cambió con la pestaña oculta y la clienta vuelve a ella
- **THEN** ve el estado nuevo en 5 segundos o menos

#### Scenario: Focus is kept
- **WHEN** llega un cambio con el foco en el enlace al catálogo
- **THEN** el foco sigue en ese enlace y la pantalla no salta

#### Scenario: Without JavaScript
- **WHEN** la clienta no tiene JavaScript
- **THEN** ve el enlace «Actualizar estado», que vuelve a pedir la misma página

#### Scenario: Money given back with the page open
- **WHEN** la clienta deja abierta la página de un pedido cerrado con devolución y el equipo la registra
- **THEN** la página pasa a «Te devolvimos Bs 280,00 el 17/12.» en 5 segundos o menos, cierra la conexión y no vuelve a leerlo

### Requirement: The order page stays private
`/pedido/<id>` SHALL responder con `noindex`, `Cache-Control: no-store` y `Referrer-Policy: no-referrer`, y sus enlaces externos MUST llevar `rel="noreferrer"`, para que el enlace secreto no llegue a buscadores, cachés ni otros sitios.

#### Scenario: Headers of the order page
- **WHEN** se pide `/pedido/<id>` de un pedido que existe
- **THEN** la respuesta trae `noindex`, `Cache-Control: no-store` y `Referrer-Policy: no-referrer`

### Requirement: Shop forms reject other sites
Los formularios `POST` de la tienda (agregar, cambiar, quitar, confirmar y «Agregar a mi cuenta») SHALL rechazar con 403, sin cambiar nada, un envío desde otro sitio, también detrás del proxy de producción, donde la tienda MUST reconocer su propio dominio.

#### Scenario: Cross-site submission
- **WHEN** otro sitio envía un formulario `POST` a `/carrito` con `Sec-Fetch-Site: cross-site`
- **THEN** recibe 403 y el carrito no cambia

#### Scenario: Behind the proxy
- **WHEN** el proxy entrega a la tienda un envío de `/carrito` con el `Host` del sitio, `X-Forwarded-Proto: https` y el `Origin` del sitio, sin `Sec-Fetch-Site`
- **THEN** el envío se acepta

#### Scenario: Order added from another site
- **WHEN** otro sitio envía el formulario «Agregar a mi cuenta» de un pedido con la sesión de la clienta abierta
- **THEN** recibe 403 y el pedido sigue sin cuenta

### Requirement: The shop invites to create an account without requiring it
Sin sesión, `/carrito` y `/pedido/<código de enlace o id>` SHALL mostrar después de la acción principal un bloque secundario «Crea tu cuenta y guarda tus pedidos», que dice qué gana (ver sus pedidos, guardar su lista y su carrito, no volver a escribir sus datos) y enlaza a `/cuenta/crear?volver=<página>`. MUST NOT impedir confirmar. Con sesión MUST NOT mostrarse.

#### Scenario: Invitation on the order page
- **WHEN** una visita sin sesión abre `/pedido/<código de enlace>`
- **THEN** ve «Crea tu cuenta y guarda tus pedidos» con un enlace a `/cuenta/crear?volver=/pedido/<código de enlace>`, después de la acción principal

#### Scenario: Signed in
- **WHEN** una clienta con sesión abre `/carrito`
- **THEN** no ve la invitación

#### Scenario: Older order page
- **WHEN** una visita sin sesión crea su cuenta desde un `/pedido/<id>` que su navegador no recuerda en `ultimo_pedido`
- **THEN** la tienda reclama los pedidos de `ultimo_pedido`, y al volver a esa página ve «Agregar a mi cuenta» para ese pedido

### Requirement: The account pair limit is explained
Un 409 `ACCOUNT_PAIR_LIMIT_EXCEEDED` SHALL mostrarse en `/carrito` con «Tu cuenta ya tiene el máximo de 2 pares apartados a la vez. Paga o espera a que venzan, o escríbenos por WhatsApp», con el tope de las reglas de compra, y MUST conservar lo escrito y el carrito.

#### Scenario: Account pair cap reached
- **WHEN** la API responde 409 `ACCOUNT_PAIR_LIMIT_EXCEEDED` con `maxPairs` 2
- **THEN** `/carrito` dice «Tu cuenta ya tiene el máximo de 2 pares apartados a la vez. Paga o espera a que venzan, o escríbenos por WhatsApp» y conserva nombre, número y carrito

### Requirement: The order page reconnects by itself
La página SHALL leer el pedido cada vez que una conexión en vivo queda lista. Si se cierra una que llevaba al menos 60 segundos, MUST abrir otra en 5 segundos o menos. Si no abre, se corta antes o pasa 60 segundos sin señales, MUST leer el pedido cada 10 segundos y abrir otra entre 30 y 35 segundos después. MUST NOT tener dos abiertas a la vez.

#### Scenario: Live connection unavailable
- **WHEN** la conexión en vivo responde 503
- **THEN** la página lee el pedido cada 10 segundos, vuelve a intentar la conexión entre 30 y 35 segundos después y no pierde lo que muestra

#### Scenario: Silent connection
- **WHEN** la conexión sigue abierta pero pasan 60 segundos sin ninguna señal
- **THEN** la página la cierra, lee el pedido cada 10 segundos y después abre otra

#### Scenario: Connection renewed
- **WHEN** la API cierra una conexión que cumplió 30 minutos
- **THEN** la página abre otra en 5 segundos o menos, sin pasar a leer cada 10 segundos

#### Scenario: API back after a restart
- **WHEN** la API se reinicia con la página de un pedido abierta y el pedido cambia mientras la página está sin conexión
- **THEN** la página muestra el cambio sin que la clienta recargue

### Requirement: The shop relays live notices
`/pedido/<código de enlace o id>/vivo` SHALL entregar al navegador cada aviso de la API en cuanto llega, sin guardarlo ni comprimirlo, con `noindex`, `no-store` y `Referrer-Policy: no-referrer`. Un 404, 429 o 503 de la API MUST salir con el mismo código y sin cuerpo, y una API que no responde en 8 segundos MUST dar 503. Al cerrarse la página, la tienda MUST cerrar su conexión con la API.

#### Scenario: Notice relayed at once
- **WHEN** la API manda `ready` y, 3 segundos después, `changed`
- **THEN** el navegador recibe cada uno cuando sale, sin esperar al siguiente

#### Scenario: Error of the API
- **WHEN** la API responde 404, 429 o 503, o no responde en 8 segundos
- **THEN** la tienda responde 404, 429, 503 y 503, sin cuerpo

#### Scenario: Page closed in the shop
- **WHEN** la clienta cierra la página, antes o después de que la API empiece a responder
- **THEN** la conexión de la tienda con la API se cierra

#### Scenario: Address of the customer
- **WHEN** el navegador abre la ruta detrás del proxy
- **THEN** la API recibe en `X-Forwarded-For` solo la IP de la clienta

### Requirement: The order page says whether it is up to date
Con JavaScript, junto al estado la página SHALL decir «Esta página se actualiza sola» mientras pueda leer el pedido. Si no puede leerlo, MUST decir «Sin conexión. Seguimos intentando» con el enlace «Actualizar estado», y volver al primer texto al recuperarse. Si el pedido ya no existe, MUST quedar solo el enlace. En un estado final MUST NOT mostrar ninguno de los dos.

#### Scenario: Connection lost and back
- **WHEN** la clienta pierde la conexión a internet y después la recupera
- **THEN** la página dice «Sin conexión. Seguimos intentando» y luego «Esta página se actualiza sola», con el estado al día

#### Scenario: Delivered order
- **WHEN** el pedido está entregado y sin dinero por devolver
- **THEN** no aparece ninguno de los dos textos

### Requirement: An order without an account is added from its page
Con sesión, la página de un pedido sin cuenta SHALL ofrecer «Agregar a mi cuenta» como acción secundaria. Al tocarla, el pedido MUST quedar en la cuenta y la página MUST decir «Este pedido está en tu cuenta» con un enlace a «Mis pedidos». MUST NOT agregarlo solo por abrir el enlace. Si el pedido ya es suyo, MUST decir lo mismo sin el botón; en los demás casos, o si la consulta falla, MUST NOT mostrar nada sobre la cuenta.

#### Scenario: Order made on another phone
- **WHEN** la clienta con sesión abre el enlace de un pedido suyo hecho en otro teléfono y toca «Agregar a mi cuenta»
- **THEN** la página dice «Este pedido está en tu cuenta» y el pedido aparece en `/cuenta/pedidos`

#### Scenario: Order already in my account
- **WHEN** la clienta con sesión abre un pedido que ya está en su cuenta
- **THEN** ve «Este pedido está en tu cuenta» con el enlace a «Mis pedidos» y sin botón

#### Scenario: Session expired while adding
- **WHEN** la clienta toca «Agregar a mi cuenta» y su sesión ya venció
- **THEN** va a `/cuenta/entrar`, al entrar vuelve a ese pedido y sigue viendo «Agregar a mi cuenta»

#### Scenario: Only opening the link
- **WHEN** una clienta con sesión abre el enlace de un pedido sin cuenta y no toca nada
- **THEN** el pedido sigue sin cuenta

#### Scenario: Order of another account
- **WHEN** una clienta con sesión abre el enlace de un pedido de otra cuenta
- **THEN** ve el pedido sin «Agregar a mi cuenta» y sin saber que tiene cuenta

#### Scenario: Added by another account meanwhile
- **WHEN** otra cuenta agregó el pedido después de que se abrió la página y la clienta toca «Agregar a mi cuenta»
- **THEN** la página dice «No pudimos agregar este pedido» y el pedido sigue en la otra cuenta

#### Scenario: Account service unavailable
- **WHEN** la API no responde si el pedido se puede agregar
- **THEN** la página muestra el pedido igual, sin el botón

### Requirement: The order page says how the order is delivered
La página del pedido SHALL decir cómo se entrega: «Recojo en el showroom», «Entrega a domicilio» o «Envío por terminal». MUST NOT mostrar la cita, la ciudad, la dirección, la guía, quién recibe ni las notas del equipo.

#### Scenario: Terminal order
- **WHEN** el equipo pone un pedido por terminal a «Cochabamba» con guía
- **THEN** la página dice «Envío por terminal», sin la ciudad ni la guía

### Requirement: The order page says where her money is
Con una devolución `DUE`, la página de un pedido `RETURNED`, `CANCELLED` o `REJECTED` SHALL decir que su dinero está seguro y se le devuelve, sin el monto. Por cada `DONE`, MUST decir «Te devolvimos Bs <monto> el <día>/<mes>.», con lo devuelto y el día de Bolivia en que se registró. MUST NOT ofrecer saldo a favor ni decir que no se le cobró si tiene una devolución `DUE` o `DONE`.

#### Scenario: Returned and given back
- **WHEN** el pedido está `RETURNED` y su devolución `DONE` de 28000 se registró el 17/12
- **THEN** la página dice «Pedido con devolución», «Te devolvimos Bs 280,00 el 17/12.» y «Gracias por tu confianza. Aquí estamos cuando quieras tu próximo par.»

#### Scenario: Cancelled with a payment
- **WHEN** el pedido está `CANCELLED` con una devolución `DUE`
- **THEN** la página dice «Cancelado» y «Tu dinero está seguro y te lo devolvemos. Te escribimos por WhatsApp para coordinarlo; si prefieres, escríbenos tú con tu código.»

#### Scenario: Cancelled and given back
- **WHEN** esa devolución se registra por 28000 el 17/12
- **THEN** la página dice «Cancelado», «Te devolvimos Bs 280,00 el 17/12.» y «Si quieres, arma un pedido nuevo desde el catálogo.»

#### Scenario: Rejected with a payment
- **WHEN** el pedido está `REJECTED` con una devolución `DUE`
- **THEN** la página dice que su dinero está seguro y no dice que no se le cobró nada

#### Scenario: Nothing to give back
- **WHEN** el pedido está `RETURNED` y su única devolución es `VOID`
- **THEN** la página dice «Pedido con devolución» y «No hay dinero por devolver en este pedido. Si tienes alguna duda, escríbenos por WhatsApp con tu código.»

#### Scenario: Given back with a rebate
- **WHEN** la devolución de 28000 de un pedido `RETURNED` se registró por 25000 el 17/12
- **THEN** la página dice «Te devolvimos Bs 250,00 el 17/12.»

#### Scenario: One given back and one pending
- **WHEN** un pedido `RETURNED` tiene una devolución `DONE` de 20000 del 17/12 y otra `DUE`
- **THEN** la página dice «Te devolvimos Bs 200,00 el 17/12.» y después que su dinero está seguro, sin «Gracias por tu confianza. Aquí estamos cuando quieras tu próximo par.»

#### Scenario: API without refunds
- **WHEN** la API responde un pedido sin `refunds`
- **THEN** la página lo muestra como si no tuviera devoluciones

### Requirement: A partial refund is told next to the delivery step
En un pedido `PAID` que no está `RETURNED`, la página SHALL conservar el texto de su paso y sumar, con una devolución `DUE`, «Además, tenemos dinero para devolverte en este pedido. Está seguro: te escribimos por WhatsApp para contarte el detalle y coordinarlo.», y, por cada `DONE`, su «Te devolvimos…».

#### Scenario: One pair goes, the other is given back
- **WHEN** un pedido de dos pares está `SENT` con uno solo y el otro con una devolución `DUE`
- **THEN** la página dice «En camino» con su texto y, después, «Además, tenemos dinero para devolverte en este pedido. Está seguro: te escribimos por WhatsApp para contarte el detalle y coordinarlo.»

#### Scenario: Returned after delivery
- **WHEN** un pedido `DELIVERED` tiene una devolución `DONE` de 20000 registrada el 18/12
- **THEN** la página dice «Entregado» con su texto y «Te devolvimos Bs 200,00 el 18/12.»
