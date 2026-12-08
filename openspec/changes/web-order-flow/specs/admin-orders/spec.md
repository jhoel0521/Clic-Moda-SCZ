# Spec Delta

## Purpose

Dar al equipo una pantalla de pedidos en el panel para encontrar el pedido de una clienta, revisar lo que pidió y su precio, abrir su chat, confirmar el pago o cancelar, con las mismas acciones que más adelante hará un bot.

## ADDED Requirements

### Requirement: The Orders screen opens on orders awaiting payment
El panel SHALL tener la pantalla `/pedidos`, enlazada como «Pedidos» en el menú, que entra en la pestaña «Esperando pago» y ofrece además «Atención», «Pagados» y «Todos», un buscador y la paginación de 20 en 20. La pestaña MUST quedar en la URL como `grupo` y la búsqueda como `q`.

#### Scenario: Open the screen
- **WHEN** Atención toca «Pedidos» en el menú
- **THEN** ve la pestaña «Esperando pago» activa con los pedidos apartados, el más nuevo primero

#### Scenario: Shareable tab
- **WHEN** Atención abre `/pedidos?grupo=pagados`
- **THEN** ve la pestaña «Pagados» activa

### Requirement: The Orders screen shows how many pairs the web holds
Para Atención y Gerente, la pantalla SHALL mostrar «Apartados sin pago desde la web: X de N pares, en Y pedidos» con los valores de `webHold` de la lista. Despacho MUST NOT verlo.

#### Scenario: Web hold line
- **WHEN** la lista trae `webHold` con 37 pares, 21 pedidos y el tope en 200
- **THEN** Atención lee «Apartados sin pago desde la web: 37 de 200 pares, en 21 pedidos»

### Requirement: Each row shows the order at a glance
Cada fila SHALL mostrar el código, la foto de la primera línea, lo pedido en palabras («Sandalia Mia, talla 37, beige»), el total en «Bs 280,00», el nombre y el teléfono de la clienta, y el tiempo que le queda apartado («Quedan 12 min») o el estado si no está apartado. La fila entera MUST abrir el detalle.

#### Scenario: Reserved order row
- **WHEN** un pedido `A-0012` de «Ana» vence en 12 minutos
- **THEN** su fila muestra «A-0012», la foto, «Sandalia Mia, talla 37, beige», «Bs 280,00», «Ana», su teléfono y «Quedan 12 min»

#### Scenario: More than one line
- **WHEN** el pedido tiene dos líneas
- **THEN** la fila muestra la primera en palabras y «+1 más»

### Requirement: An order is found without its code
El buscador SHALL mandar a la API lo que la persona escribe, sin `group`, para buscar en todos los pedidos que su rol puede ver, y marcar la pestaña «Todos» (Despacho sigue en «Pagados»). Si después elige una pestaña, busca dentro de ella. Sin resultados, MUST decir que no se encontró nada y recordar que se busca por código, teléfono, nombre o producto.

#### Scenario: The customer says she ordered a sandal
- **WHEN** Atención escribe «sandalia» en el buscador
- **THEN** ve los pedidos de sandalias de todos los grupos y la pestaña «Todos» marcada

#### Scenario: Nothing found
- **WHEN** la búsqueda no trae pedidos
- **THEN** el panel dice «No encontramos pedidos con «…». Busca por código, teléfono, nombre o producto»

### Requirement: The order detail shows what is needed to charge
El detalle SHALL mostrar el código, el estado en palabras, cada línea con foto, producto, talla, color, unidades y precio, el total, la modalidad, el nombre y el teléfono de la clienta, el nombre de quien recibe, hasta cuándo está apartado y, si lo hay, el motivo de atención en palabras.

#### Scenario: Order with an open case
- **WHEN** Atención abre un pedido con motivo `PAYMENT_TO_CONFIRM`
- **THEN** el detalle dice «Pago anotado: falta confirmarlo» en lugar del código del motivo

### Requirement: An expired order with the payment noted stands out
Un pedido `EXPIRED` con el pago anotado SHALL llevar, en su fila y en su detalle, un aviso destacado con el procedimiento: «Venció con el pago anotado. Toca “Confirmar pago”: si el par sigue libre, vuelve a apartarse. Si no hay stock, ofrece otro par o devuelve el dinero y cancela el pedido».

#### Scenario: Expired order with the payment noted
- **WHEN** Atención ve un pedido `EXPIRED` con `paymentClaimedAt`
- **THEN** su fila y su detalle muestran el aviso destacado con el procedimiento

### Requirement: The payment is confirmed from the detail
En un pedido `RESERVING`, `RESERVED` o `EXPIRED`, «Confirmar pago» SHALL pedir confirmación con el código y el total y enviar una sola petición. Con 200 MUST mostrar el pedido actualizado. Con 202 MUST mostrar «Confirmando…» y leer el pedido cada 2 s mientras esté `RESERVING` o `CONFIRMING`; a los 30 s, «Sigue confirmando; revisa en un momento». Con 409 MUST volver a leer el pedido y explicar el motivo.

#### Scenario: Confirm a reserved order
- **WHEN** Atención toca «Confirmar pago» en `A-0012`, acepta el diálogo que muestra «A-0012» y «Bs 280,00», y la API responde 202 y después el pedido queda `PAID`
- **THEN** el panel muestra «Confirmando…» y luego «Pagado»

#### Scenario: Payment confirmed at once
- **WHEN** la API responde 200 con el pedido `PAID`
- **THEN** el panel muestra «Pagado» sin pasar por «Confirmando…»

#### Scenario: Still confirming after 30 seconds
- **WHEN** la API responde 202 y el pedido sigue `CONFIRMING` 30 s después
- **THEN** el panel deja de leerlo y dice «Sigue confirmando; revisa en un momento»

#### Scenario: Double click
- **WHEN** Atención hace doble clic en el botón del diálogo
- **THEN** se envía una sola petición

#### Scenario: Order no longer payable
- **WHEN** la API responde 409 `ORDER_TRANSITION_CONFLICT`
- **THEN** el panel vuelve a leer el pedido, explica que ya no admite esa acción y muestra su estado actual

#### Scenario: Late payment with the pair free
- **WHEN** Atención confirma el pago de un pedido `EXPIRED` cuyo par sigue libre
- **THEN** el detalle muestra «Apartado» con «Pago anotado: falta confirmarlo» y ofrece otra vez «Confirmar pago»; al confirmar de nuevo muestra «Pagado»

#### Scenario: Late payment without stock
- **WHEN** Atención confirma el pago de un pedido `EXPIRED` cuyo par ya se vendió
- **THEN** el detalle sigue en «Venció el apartado» y dice en palabras que el pago quedó anotado y que ya no hay stock de ese par

### Requirement: An order is cancelled from the detail
«Cancelar pedido» SHALL pedir confirmación, enviar una sola petición y mostrar el pedido cancelado, o el motivo en palabras si la API responde 409. El botón MUST aparecer solo en los estados que la API deja cancelar.

#### Scenario: Cancel a reserved order
- **WHEN** Atención cancela un pedido `RESERVED` y acepta el diálogo
- **THEN** el detalle muestra «Cancelado» y la fila sale de «Esperando pago»

#### Scenario: Paid order cannot be cancelled
- **WHEN** Atención abre un pedido `PAID`
- **THEN** no ve «Cancelar pedido»

### Requirement: The customer chat opens from the order
El detalle SHALL ofrecer «Abrir chat», que abre en otra pestaña `wa.me` al teléfono de la clienta con «Hola <nombre>, te escribimos por tu pedido <código>», codificado para URL y con `rel="noreferrer"`. El nombre es el de la clienta, o el de quien recibe si falta; sin ninguno, «Hola, te escribimos por tu pedido <código>». Junto al botón MUST decir «Escríbele solo si ella te escribió primero».

#### Scenario: Open the chat
- **WHEN** Atención toca «Abrir chat» en el pedido `A-0012` de «Ana» con teléfono `+59171234567`
- **THEN** se abre `https://wa.me/59171234567` con el texto «Hola Ana, te escribimos por tu pedido A-0012», y junto al botón se lee «Escríbele solo si ella te escribió primero»

#### Scenario: Order without a name
- **WHEN** el pedido no tiene nombre de la clienta ni de quien recibe
- **THEN** el texto es «Hola, te escribimos por tu pedido A-0012»

#### Scenario: Name with symbols
- **WHEN** la clienta se llama «Ana & Lu?»
- **THEN** el enlace lleva el nombre codificado y el texto llega entero al chat

### Requirement: The list refreshes itself
Con la pestaña del navegador visible, la lista SHALL volver a pedirse cada 15 s y MUST NOT hacerlo con la pestaña oculta; al volver a verse, la pide una vez y retoma. Al refrescarse MUST conservar la pestaña, la búsqueda, la página, el desplazamiento y el foco, y anunciar los pedidos nuevos en una región `aria-live`.

#### Scenario: A web order arrives
- **WHEN** la clienta confirma un pedido mientras Atención mira «Esperando pago»
- **THEN** a los 15 s como mucho el pedido aparece arriba y se anuncia «1 pedido nuevo»

#### Scenario: Hidden tab
- **WHEN** la pestaña del navegador está oculta
- **THEN** el panel no pide la lista hasta que vuelve a estar visible

### Requirement: What each role sees on the Orders screen
Atención y Gerente SHALL ver todas las pestañas y operar. Despacho SHALL ver solo «Pagados», con el detalle, el nombre y el teléfono de la clienta y «Abrir chat», y MUST NOT ver «Confirmar pago» ni «Cancelar pedido».

#### Scenario: Dispatch opens Orders
- **WHEN** Despacho abre `/pedidos`
- **THEN** ve solo la pestaña «Pagados» y, en el detalle, el nombre, el teléfono y «Abrir chat», sin ninguna acción que cambie el pedido

### Requirement: The Orders screen keeps the panel's touch and accessibility rules
La pantalla SHALL usarse a 360 px sin desplazamiento horizontal de la página, con controles de al menos 44 px separados 8 px, una sola acción principal por vista, foco visible, etiquetas, contraste AA, solo los tokens de `.ux/standard/tokens.json` y estados de carga, vacío y error con reintento.

#### Scenario: Phone width
- **WHEN** se abre `/pedidos` a 360 px
- **THEN** no hay desplazamiento horizontal y las pestañas, el buscador y cada fila miden al menos 44 px

#### Scenario: API error
- **WHEN** la lista no se puede cargar
- **THEN** el panel muestra un mensaje con «Reintentar» y no una pantalla vacía
