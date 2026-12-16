# Spec Delta

## MODIFIED Requirements

### Requirement: After confirming she lands on her order
Con el pedido creado (201, 200 o 202), la tienda SHALL redirigir con 303 a `/pedido/<código de enlace>` y sumarlo a la cookie `ultimo_pedido`, `httpOnly` y de 30 días, que recuerda hasta 20 pedidos de ese navegador, el más nuevo primero. El carrito MUST vaciarse solo si el pedido quedó `RESERVED` o sigue `RESERVING`; si quedó `REJECTED`, el carrito se conserva.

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

#### Scenario: Late payment revives the order
- **WHEN** la página muestra «Venció el apartado» y el equipo confirma un pago tardío con los pares disponibles
- **THEN** la página pasa sola a «Pagado»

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
Con JavaScript y la pestaña visible, la página SHALL mostrar cada cambio del pedido en 5 segundos o menos, sin recargar ni mover el foco, hasta que esté entregado, `CANCELLED` o `REJECTED`. Sin conexión en vivo MUST leerlo cada 10 s. Al volver a la pestaña MUST leerlo enseguida; oculta, MUST NOT leerlo. Sin JavaScript, MUST ofrecer «Actualizar estado».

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

#### Scenario: Live connection unavailable
- **WHEN** la conexión en vivo responde 503 o se corta
- **THEN** la página lee el pedido cada 10 s, vuelve a intentar la conexión sola y no pierde lo que muestra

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
Sin sesión, `/carrito` y `/pedido/<id>` SHALL mostrar después de la acción principal un bloque secundario «Crea tu cuenta y guarda tus pedidos», que dice qué gana (ver sus pedidos, guardar su lista y su carrito, no volver a escribir sus datos) y enlaza a `/cuenta/crear?volver=<página>`. MUST NOT impedir confirmar. Con sesión MUST NOT mostrarse.

#### Scenario: Invitation on the order page
- **WHEN** una visita sin sesión abre `/pedido/<id>`
- **THEN** ve «Crea tu cuenta y guarda tus pedidos» con un enlace a `/cuenta/crear?volver=/pedido/<id>`, después de la acción principal

#### Scenario: Signed in
- **WHEN** una clienta con sesión abre `/carrito`
- **THEN** no ve la invitación

#### Scenario: Older order page
- **WHEN** una visita sin sesión crea su cuenta desde un `/pedido/<id>` que su navegador no recuerda en `ultimo_pedido`
- **THEN** la tienda reclama los pedidos de `ultimo_pedido`, y al volver a esa página ve «Agregar a mi cuenta» para ese pedido

## ADDED Requirements

### Requirement: The order page says whether it is up to date
Con JavaScript, junto al estado la página SHALL decir «Esta página se actualiza sola» mientras pueda leer el pedido. Si no puede leerlo, MUST decir «Sin conexión. Seguimos intentando» con el enlace «Actualizar estado», y volver al primer texto al recuperarse. En un estado final MUST NOT mostrar ninguno de los dos.

#### Scenario: Connection lost and back
- **WHEN** la clienta pierde la conexión a internet y después la recupera
- **THEN** la página dice «Sin conexión. Seguimos intentando» y luego «Esta página se actualiza sola», con el estado al día

#### Scenario: Delivered order
- **WHEN** el pedido está entregado
- **THEN** no aparece ninguno de los dos textos

### Requirement: An order without an account is added from its page
Con sesión, la página de un pedido sin cuenta SHALL ofrecer «Agregar a mi cuenta» como acción secundaria. Al tocarla, el pedido MUST quedar en la cuenta y la página MUST decir «Este pedido está en tu cuenta» con un enlace a «Mis pedidos». MUST NOT agregarlo solo por abrir el enlace. Si el pedido no se puede agregar, MUST NOT mostrar nada sobre la cuenta.

#### Scenario: Order made on another phone
- **WHEN** la clienta con sesión abre el enlace de un pedido suyo hecho en otro teléfono y toca «Agregar a mi cuenta»
- **THEN** la página dice «Este pedido está en tu cuenta» y el pedido aparece en `/cuenta/pedidos`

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
