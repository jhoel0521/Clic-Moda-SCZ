# Spec Delta

## MODIFIED Requirements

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
Con JavaScript, la pestaña visible y la conexión en vivo abierta, la página SHALL mostrar un cambio de estado, de paso de entrega o de modalidad en 5 segundos o menos, y la hora del apartado o el estado de una línea en 60, sin recargar ni mover el foco, hasta que el pedido esté entregado, `CANCELLED` o `REJECTED`. Al volver a la pestaña MUST leerlo enseguida; oculta, MUST NOT leerlo. Sin JavaScript, MUST ofrecer «Actualizar estado».

#### Scenario: Reserving becomes reserved
- **WHEN** la clienta llega con el pedido `RESERVING` y a los pocos segundos queda `RESERVED`
- **THEN** la página muestra «Apartado» y el botón «Pagar por WhatsApp» sin recargar

#### Scenario: From paid to delivered without reloading
- **WHEN** la clienta deja abierta la página de un pedido `PAID` de recojo y el equipo lo marca «preparado» y después «entregado»
- **THEN** la página muestra «Listo para recoger» y después «Entregado», cada uno en 5 segundos o menos y sin recargar

#### Scenario: Delivery mode changed by the team
- **WHEN** el equipo cambia el pedido de recojo a domicilio con la página abierta
- **THEN** la página dice «Entrega a domicilio» sin recargar

#### Scenario: Refresh stops on a final state
- **WHEN** la página lee el pedido y está entregado, `CANCELLED` o `REJECTED`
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

## ADDED Requirements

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
- **WHEN** el pedido está entregado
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
