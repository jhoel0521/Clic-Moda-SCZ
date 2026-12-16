# admin-orders Specification

## Purpose

Dar al equipo una pantalla de pedidos en el panel para encontrar el pedido de una clienta, revisar lo que pidió y su precio, abrir su chat, confirmar el pago o cancelar, con las mismas acciones que más adelante hará un bot.

## Requirements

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
«Cancelar pedido» SHALL pedir confirmación, enviar una sola petición y mostrar el pedido cancelado, o el motivo en palabras si la API responde 409. El botón MUST aparecer solo cuando la API deja cancelar: `RESERVING`, `RESERVED`, `EXPIRED`, y `CONFIRMING` con `SALE_NOT_APPLIED` sin ninguna venta pendiente. Con el pago anotado, el diálogo MUST recordar devolver el dinero y decir qué pares vuelven a la venta, con los textos de «Cancel an order whose sale was not applied».

#### Scenario: Cancel a reserved order
- **WHEN** Atención cancela un pedido `RESERVED` y acepta el diálogo
- **THEN** el detalle muestra «Cancelado» y la fila sale de «Esperando pago»

#### Scenario: Paid order cannot be cancelled
- **WHEN** Atención abre un pedido `PAID`
- **THEN** no ve «Cancelar pedido»

#### Scenario: Cancel an order whose sale was not applied
- **WHEN** Atención cancela un pedido `CONFIRMING` con `SALE_NOT_APPLIED`, la línea 1 vendida y la línea 2 con la venta fallida, y acepta el diálogo, que muestra su código, su total, «Devuelve el dinero a la clienta. Los pares sin vender vuelven a la venta.» y «Los vendidos no vuelven solos: si la clienta los devuelve, regístralos como ingreso en Inventario.»
- **THEN** sale una sola petición y el detalle muestra «Cancelado» con «Se canceló con el pago anotado»

#### Scenario: Cancel a reserved order with the payment noted
- **WHEN** Atención pulsa «Cancelar pedido» en un pedido `RESERVED` con el pago anotado y ninguna línea vendida
- **THEN** el diálogo muestra «Devuelve el dinero a la clienta. Los pares sin vender vuelven a la venta.» y no muestra el texto de los vendidos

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
Atención y Gerente SHALL ver todas las pestañas y operar. Despacho SHALL ver solo la pestaña «Pagados», con el detalle, el nombre y el teléfono de la clienta, «Abrir chat» y el bloque «Entrega» con sus acciones, y MUST NOT ver «Confirmar pago» ni «Cancelar pedido».

#### Scenario: Dispatch opens Orders
- **WHEN** Despacho abre `/pedidos` y después el detalle de un pedido pagado
- **THEN** ve solo la pestaña «Pagados» y, en el detalle, el nombre, el teléfono, «Abrir chat» y el bloque «Entrega» con su acción, sin «Confirmar pago» ni «Cancelar pedido»

### Requirement: The Orders screen keeps the panel's touch and accessibility rules
La pantalla SHALL usarse a 360 px sin desplazamiento horizontal de la página, con controles de al menos 44 px separados 8 px, una sola acción principal por vista, foco visible, etiquetas, contraste AA, solo los tokens de `.ux/standard/tokens.json` y estados de carga, vacío y error con reintento.

#### Scenario: Phone width
- **WHEN** se abre `/pedidos` a 360 px
- **THEN** no hay desplazamiento horizontal y las pestañas, el buscador y cada fila miden al menos 44 px

#### Scenario: API error
- **WHEN** la lista no se puede cargar
- **THEN** el panel muestra un mensaje con «Reintentar» y no una pantalla vacía

### Requirement: An order with the payment noted and no sale applied stands out
Un pedido `CONFIRMING` con `SALE_NOT_APPLIED` SHALL llevar en su fila el aviso «Pago anotado, sin descontar del inventario. No le des el par a la clienta todavía: abre el pedido para ver qué hacer.». El detalle MUST mostrar uno de los tres avisos de «Notice of each case» y MUST NOT mostrar «Confirmar pago». El motivo se lee «La venta no se descontó del inventario».

#### Scenario: Paid order with the sale not applied
- **WHEN** Atención abre la pestaña «Atención» y ve un pedido `CONFIRMING` con `SALE_NOT_APPLIED` cuya venta agotó sus reintentos
- **THEN** su fila muestra el aviso de la fila y «La venta no se descontó del inventario», y su detalle muestra el aviso de la venta fallida, sin «Confirmar pago» ni «Confirmando…», con «Cancelar pedido» como única acción que cambia el estado del pedido

#### Scenario: Confirming order without a case
- **WHEN** Atención abre un pedido `CONFIRMING` sin motivo de atención
- **THEN** el detalle muestra «Pago recibido, lo estamos confirmando», sin aviso destacado, sin «Confirmando…» y sin «Confirmar pago» ni «Cancelar pedido»

#### Scenario: The case appears while confirming
- **WHEN** Atención confirma el pago, la API responde 202 con el pedido `CONFIRMING`, y una lectura del sondeo trae el pedido con `SALE_NOT_APPLIED` y la venta fallida
- **THEN** el detalle deja de mostrar «Confirmando…», muestra el aviso de la venta fallida y ofrece «Cancelar pedido», sin cerrar el detalle

### Requirement: Notice of each case
El detalle de un pedido `CONFIRMING` con `SALE_NOT_APPLIED` SHALL elegir su aviso por sus líneas no vendidas: alguna con la venta pendiente, alguna con la venta fallida o, si no, el evento perdido, con los textos de sus escenarios. Cada aviso empieza por «El pago está anotado y el par sigue apartado». Con una venta pendiente MUST NOT ofrecer «Cancelar pedido».

#### Scenario: Sale still retrying
- **WHEN** Atención abre un pedido `CONFIRMING` con `SALE_NOT_APPLIED` cuya línea tiene la venta pendiente
- **THEN** el detalle muestra «El pago está anotado y el par sigue apartado. La venta se sigue intentando: no le des el par a la clienta todavía y espera.» y no ofrece «Cancelar pedido»

#### Scenario: Sale failed
- **WHEN** Atención abre un pedido `CONFIRMING` con `SALE_NOT_APPLIED` cuya línea tiene la venta fallida
- **THEN** el detalle muestra «El pago está anotado y el par sigue apartado, pero la venta no se pudo descontar del inventario. No le des el par a la clienta. Devuelve el dinero y cancela el pedido.» y ofrece «Cancelar pedido»

#### Scenario: Sale event lost
- **WHEN** Atención abre un pedido `CONFIRMING` con `SALE_NOT_APPLIED` cuya línea no tiene la venta fallida ni pendiente
- **THEN** el detalle muestra «El pago está anotado y el par sigue apartado, pero la venta no llegó al inventario. No le des el par a la clienta todavía. Pide al Gerente que reenvíe la venta, o devuelve el dinero y cancela el pedido.» y ofrece «Cancelar pedido»

#### Scenario: Cancel answered with a sale in progress
- **WHEN** Atención cancela un pedido con la venta fallida, la API responde 409, y la nueva lectura trae una línea con la venta pendiente
- **THEN** el detalle dice «La venta se sigue intentando. Espera y vuelve a abrir el pedido» y muestra el aviso de la venta pendiente

### Requirement: The Paid tab is the dispatch list
La pestaña «Pagados» SHALL ofrecer tres filtros: «Por preparar» (por defecto), «Preparados» y «Entregados», en la dirección (`?entrega=preparar|preparados|entregados`), con el marcado del filtro activo. Despacho MUST abrir `/pedidos` en «Pagados» y «Por preparar». Con texto en el buscador, la lista MUST NOT aplicar ni marcar un filtro de paso: busca en todos los pedidos que el rol ve.

#### Scenario: Dispatch lands on orders to prepare
- **WHEN** Despacho abre `/pedidos`
- **THEN** ve «Pagados» con «Por preparar» marcado y los pedidos pagados por preparar, el pagado hace más tiempo primero

#### Scenario: Filter kept on reload
- **WHEN** Atención elige «Preparados» y recarga la página
- **THEN** la dirección tiene `?grupo=pagados&entrega=preparados` y la lista sigue en «Preparados»

#### Scenario: Nothing to prepare
- **WHEN** no hay pedidos por preparar
- **THEN** la lista dice «No hay pedidos por preparar» y no una pantalla vacía

#### Scenario: Dispatch searches a delivered order
- **WHEN** Despacho, en «Por preparar», busca «A-0012», que es un pedido ya entregado
- **THEN** la lista muestra «A-0012» con «Entregado el 15/12, 15:00», ningún filtro de paso queda marcado y la API recibe `q` sin `delivery`

### Requirement: Each paid row shows how it is delivered
En «Pagados», cada fila SHALL mostrar además la modalidad en palabras («Recojo en el showroom» o «A domicilio»), la dirección de entrega o «Falta la dirección de entrega», y el paso con su hora: «Pagado hace 2 h» por preparar, «Preparado» o «Entregado el 15/12, 15:00». MUST NOT mostrar quién marcó el paso.

#### Scenario: Home delivery without address
- **WHEN** un pedido pagado a domicilio no tiene dirección de entrega
- **THEN** su fila dice «A domicilio» y «Falta la dirección de entrega», con texto y no solo con color

#### Scenario: Delivered row
- **WHEN** Atención mira en «Entregados» un pedido que Despacho marcó entregado el 15/12 a las 15:00
- **THEN** la fila dice «Entregado el 15/12, 15:00» y no nombra a Despacho

### Requirement: A delivery step is marked from the detail
El detalle de un pedido `PAID` SHALL tener un bloque «Entrega» con una sola acción principal: «Marcar preparado» por preparar, «Marcar entregado» preparado, o ninguna entregado. «Marcar entregado» MUST pedir confirmación con el código, el nombre de quien recibe y qué significa «Entregado». Cada acción envía una sola petición, anuncia el paso nuevo y lleva el foco a la acción siguiente.

#### Scenario: Prepare from the phone
- **WHEN** Despacho, a 360 px, abre un pedido de recojo por preparar y toca «Marcar preparado»
- **THEN** el bloque muestra «Preparado», se anuncia «Pedido A-0012 preparado» a los lectores de pantalla y el foco pasa a «Marcar entregado», la nueva acción principal

#### Scenario: Deliver with confirmation
- **WHEN** Despacho toca «Marcar entregado» en el pedido A-0012 de Ana, el diálogo pregunta «¿Ana ya recibió el pedido A-0012?» con «Márcalo cuando el pedido esté en sus manos, también si va a domicilio.» y los botones «Marcar entregado» y «Volver», y acepta
- **THEN** el bloque muestra «Entregado el 15/12, 15:00», no ofrece más acciones y se anuncia «Pedido A-0012 entregado» a los lectores de pantalla

#### Scenario: Receiver named in the dialog
- **WHEN** el pedido A-0012 de Ana tiene a «Luis» como quien recibe y Despacho toca «Marcar entregado»
- **THEN** el diálogo pregunta «¿Luis ya recibió el pedido A-0012?»

#### Scenario: Dialog closed without marking
- **WHEN** Despacho abre el diálogo de «Marcar entregado» y toca «Volver»
- **THEN** no se envía nada, el paso sigue «Preparado» y el foco vuelve a «Marcar entregado»

#### Scenario: Missing address
- **WHEN** Despacho abre un pedido a domicilio por preparar sin dirección de entrega
- **THEN** el bloque dice «Falta la dirección de entrega. Pídela por el chat.» y la acción principal es «Agregar dirección de entrega» en lugar de «Marcar preparado»

#### Scenario: Double tap
- **WHEN** Despacho toca dos veces seguidas «Marcar preparado»
- **THEN** se envía una sola petición y el botón dice «Guardando…» hasta la respuesta

### Requirement: The delivery is edited from the detail
El bloque «Entrega» SHALL dejar cambiar la modalidad y escribir la dirección de entrega, con etiqueta visible, mientras el pedido no esté entregado, cancelado ni rechazado; antes del pago, solo a quien opera y sin acción principal. Un error de la API MUST mostrarse junto al campo, sin perder lo escrito. Un 409 MUST decir el motivo en palabras y volver a leer el pedido.

#### Scenario: Add the address
- **WHEN** Atención elige «A domicilio», escribe «Calle Sucre 123, Equipetrol» como dirección de entrega y guarda
- **THEN** el bloque muestra la dirección de entrega y la acción principal vuelve a «Marcar preparado»

#### Scenario: Address rejected
- **WHEN** Atención guarda «abc» como dirección de entrega
- **THEN** bajo el campo dice «La dirección de entrega debe tener de 5 a 300 caracteres», el campo conserva «abc» y recibe el foco

#### Scenario: Network error while marking
- **WHEN** Despacho toca «Marcar preparado» sin conexión
- **THEN** el bloque dice «No se pudo guardar. Revisa la conexión», ofrece «Reintentar» y el paso no cambia

#### Scenario: Delivery block before payment
- **WHEN** Atención abre un pedido `RESERVED` de recojo
- **THEN** el bloque «Entrega» muestra «Recojo en el showroom» y «Editar entrega», sin «Marcar preparado», y la acción principal de la vista sigue siendo la del pago

#### Scenario: Edit after someone delivered
- **WHEN** Atención guarda una dirección de entrega en un pedido que Despacho marcó entregado mientras ella escribía
- **THEN** el bloque dice «Este pedido ya se entregó: no se puede cambiar la entrega», muestra el pedido leído de nuevo con «Entregado» y no ofrece «Editar entrega»

### Requirement: The dispatch screen fits a phone
A 360 px, la pestaña «Pagados» y el bloque «Entrega» SHALL caber sin desplazamiento horizontal de la página. Los filtros y la acción principal del bloque MUST medir al menos 44 px de alto y quedar a 8 px de otro control.

#### Scenario: Dispatch screen on a phone
- **WHEN** Despacho abre «Pagados» y un pedido por preparar en un teléfono de 360 px
- **THEN** la página no se desplaza a lo ancho, los tres filtros y «Marcar preparado» miden al menos 44 px de alto y «Marcar preparado» ocupa el ancho del bloque
