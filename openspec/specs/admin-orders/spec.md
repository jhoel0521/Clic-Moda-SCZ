# admin-orders Specification

## Purpose

Dar al equipo una pantalla de pedidos en el panel para encontrar el pedido de una clienta, revisar lo que pidió y su precio, abrir su chat, confirmar el pago o cancelar, con las mismas acciones que más adelante hará un bot.

## Requirements

### Requirement: The Orders screen opens on orders awaiting payment
El panel SHALL tener la pantalla `/pedidos`, enlazada como «Pedidos» en el menú, que entra en la pestaña «Esperando pago» y ofrece además «Atención», «Por devolver», «Pagados» y «Todos», un buscador y la paginación de 20 en 20. La pestaña MUST quedar en la URL como `grupo` y la búsqueda como `q`.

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
Cada fila SHALL mostrar el código, la foto de la primera línea, lo pedido en palabras («Sandalia Mia, talla 37, beige»), el total en «Bs 280,00», el nombre y el teléfono de la clienta, y el tiempo que le queda apartado («Quedan 12 min») o el estado si no está apartado. La fila entera MUST ser un enlace a la página del pedido.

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
El detalle, que es la página del pedido, SHALL mostrar el código, el estado en palabras, cada línea con foto, producto, talla, color, unidades, estante y precio, el total, la modalidad, el nombre y el teléfono de la clienta, el nombre de quien recibe, hasta cuándo está apartado y, si lo hay, el motivo de atención en palabras.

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
Atención y Gerente SHALL ver todas las pestañas y operar. Despacho SHALL ver solo la pestaña «Pagados», con la página del pedido, el nombre y el teléfono de la clienta, «Abrir chat» y el bloque «Entrega» con sus acciones, y MUST NOT ver «Confirmar pago», «Cancelar pedido», «Cerrar con devolución» ni «Anotar dinero por devolver». De una devolución ve lo mismo que Atención, sin sus botones.

#### Scenario: Dispatch opens Orders
- **WHEN** una persona con el rol Despacho abre `/pedidos` y después el detalle de un pedido pagado
- **THEN** ve solo la pestaña «Pagados» y, en el detalle, el nombre, el teléfono, «Abrir chat» y el bloque «Entrega» con su acción, sin «Confirmar pago», «Cancelar pedido» ni «Cerrar con devolución»

#### Scenario: Dispatch reads a refund
- **WHEN** Despacho abre un pedido pagado con una devolución por devolver
- **THEN** ve el bloque «Devolución» con su motivo, su monto y su nota, sin «Registrar devolución», «Pedirle su QR», «No hay nada que devolver» ni «Anotar dinero por devolver»

### Requirement: The Orders screen keeps the panel's touch and accessibility rules
La pantalla SHALL usarse a 360 px sin desplazamiento horizontal de la página, con pestañas, botones, códigos y precios en una sola línea, zonas de toque de 44 px separadas 8 px, una sola acción principal por vista, foco visible, etiquetas, contraste AA, solo los tokens de `.ux/standard/tokens.json` y estados de carga, vacío y error con reintento.

#### Scenario: Phone width
- **WHEN** se abre `/pedidos` a 360 px
- **THEN** no hay desplazamiento horizontal y las pestañas, el buscador y cada fila tienen una zona de toque de al menos 44 px de alto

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
La pestaña «Pagados» SHALL ofrecer dos filtros: «Por entregar» (por defecto) y «Entregados y cerrados», que trae también los cerrados con devolución, en la dirección (`?entrega=por-entregar|entregados`) y con el activo marcado. Los valores anteriores `preparar` y `preparados` MUST abrir «Por entregar». El rol Despacho MUST abrir `/pedidos` en «Por entregar». Con texto en el buscador, la lista MUST NOT aplicar ni marcar un filtro de paso: busca en todos los pedidos que el rol ve.

#### Scenario: Dispatch lands on orders to prepare
- **WHEN** Despacho abre `/pedidos`
- **THEN** ve «Pagados» con «Por entregar» marcado y los pedidos pagados sin entregar, el pagado hace más tiempo primero

#### Scenario: Filter kept on reload
- **WHEN** Atención elige «Entregados y cerrados» y recarga la página
- **THEN** la dirección tiene `?grupo=pagados&entrega=entregados` y la lista sigue en «Entregados y cerrados»

#### Scenario: Nothing to prepare
- **WHEN** no hay pedidos por entregar
- **THEN** la lista dice «No hay pedidos por entregar» y no una pantalla vacía

#### Scenario: Dispatch searches a delivered order
- **WHEN** Despacho, en «Por entregar», busca «A-0012», que es un pedido ya entregado
- **THEN** la lista muestra «A-0012» con «Entregado el 15/12, 15:00», ningún filtro de paso queda marcado y la API recibe `q` sin `delivery`

#### Scenario: Old address
- **WHEN** alguien abre `/pedidos?grupo=pagados&entrega=preparados`
- **THEN** ve «Por entregar» marcado

### Requirement: Each paid row shows how it is delivered
En «Pagados», cada fila SHALL mostrar además la modalidad en palabras («Recojo», «Yango» o «Terminal»), la cita, la dirección, la ciudad o «Falta la dirección de entrega», y el paso con su hora: «Pagado hace 2 h» por preparar, «Listo», «En camino», «Entregado el 15/12, 15:00» o «Cerrado con devolución el 15/12, 15:00». MUST NOT mostrar quién marcó el paso.

#### Scenario: Home delivery without address
- **WHEN** un pedido pagado a domicilio no tiene dirección de entrega
- **THEN** su fila dice «Yango» y «Falta la dirección de entrega», con texto y no solo con color

#### Scenario: Delivered row
- **WHEN** Atención mira en «Entregados y cerrados» un pedido que Despacho marcó entregado el 15/12 a las 15:00
- **THEN** la fila dice «Entregado el 15/12, 15:00» y no nombra a Despacho

#### Scenario: Terminal and appointment
- **WHEN** hay un pedido de terminal a Cochabamba y un recojo con cita el 19/12 a las 15:00
- **THEN** sus filas dicen «Terminal · Cochabamba» y «Recojo · 19/12, 15:00»

### Requirement: The delivery is edited from the detail
El bloque «Entrega» SHALL dejar elegir «Recojo», «Yango» o «Terminal» y escribir lo de cada una, con etiqueta visible: la cita; la dirección; o la ciudad. En las tres, quién recibe y su teléfono. Se edita en la misma página hasta que se entrega o se cierra; en camino, sin cambiar la modalidad; antes del pago, solo quien opera y sin acción principal. Un error de la API MUST mostrarse junto a su campo, sin perder lo escrito. Un 409 MUST decir el motivo en palabras y volver a leer el pedido.

#### Scenario: Add the address
- **WHEN** Atención elige «Yango», escribe «Calle Sucre 123, Equipetrol» como dirección de entrega y guarda
- **THEN** el bloque muestra la dirección de entrega y la acción principal vuelve a «Listo»

#### Scenario: Address rejected
- **WHEN** Atención guarda «abc» como dirección de entrega
- **THEN** bajo el campo dice «La dirección de entrega debe tener de 5 a 300 caracteres», el campo conserva «abc» y recibe el foco

#### Scenario: Network error while marking
- **WHEN** Despacho toca «Listo» sin conexión
- **THEN** la página dice «No se pudo guardar. Revisa la conexión», ofrece «Reintentar» y el paso no cambia

#### Scenario: Delivery block before payment
- **WHEN** Atención abre un pedido `RESERVED` de recojo
- **THEN** el bloque «Entrega» muestra «Recojo» y «Cambiar», sin «Listo», y la acción principal de la página sigue siendo la del pago

#### Scenario: Cancelled or rejected order
- **WHEN** Atención abre un pedido `CANCELLED` y otro `REJECTED`
- **THEN** ninguno muestra el bloque «Entrega» ni «Cambiar»

#### Scenario: Edit after someone delivered
- **WHEN** Atención guarda una dirección de entrega en un pedido que Despacho marcó entregado mientras ella escribía
- **THEN** el bloque dice «Este pedido ya se entregó: no se puede cambiar la entrega», muestra el pedido leído de nuevo con «Entregado» y no ofrece «Cambiar»

#### Scenario: Order on the road
- **WHEN** Atención toca «Cambiar» en un pedido a domicilio en camino con guía
- **THEN** puede corregir la dirección, quién recibe y su teléfono, la guía se conserva, la modalidad no se puede tocar y dice «Ya salió. Para cambiar la modalidad, vuelve un paso.»

#### Scenario: Terminal form
- **WHEN** Atención elige «Terminal» en un pedido de «Ana» sin quien reciba
- **THEN** el nombre ya dice «Ana», el teléfono es el de ella y solo falta la ciudad

#### Scenario: Appointment choices
- **WHEN** Atención elige la cita un miércoles a las 16:10
- **THEN** puede elegir de hoy al miércoles que cae 14 días después, cada media hora de 8:00 a 22:00, y hoy solo desde las 16:30; una cita guardada que ya pasó sigue a la vista

### Requirement: Each order has its own page
El panel SHALL mostrar cada pedido en `/pedidos/<id>`, desde el pago hasta la entrega, sin ventana encima de la lista. En ventana MUST quedar solo lo que mueve dinero o cierra el pedido: confirmar el pago, cancelar, cerrar con devolución, y anotar, registrar o quitar una devolución. `/pedidos?pedido=<id>` MUST llevar a esa página. Un id que no existe, o que el rol no puede ver, MUST decir «No encontramos este pedido» con un enlace a «Pedidos».

#### Scenario: Open from the list
- **WHEN** Atención toca un pedido en la lista «Pedidos»
- **THEN** se abre `/pedidos/<id>`, «atrás» vuelve a la lista y recargar muestra el mismo pedido

#### Scenario: Open from the customer
- **WHEN** Atención toca un pedido en la ficha de una clienta
- **THEN** se abre `/pedidos/<id>` y no una ventana sobre la ficha

#### Scenario: Old link
- **WHEN** alguien abre `/pedidos?pedido=<id>`, por ejemplo desde un caso
- **THEN** llega a `/pedidos/<id>`; si lo que sigue a `pedido=` no es un id de pedido, lee «No encontramos este pedido»

#### Scenario: Dispatch opens an unpaid order
- **WHEN** una persona con el rol Despacho abre la página de un pedido `RESERVED`
- **THEN** lee «No encontramos este pedido»

#### Scenario: Refund windows
- **WHEN** Atención toca «Registrar devolución», «No hay nada que devolver» o «Anotar dinero por devolver»
- **THEN** cada una abre su ventana sobre la página del pedido, y ver una devolución no abre ninguna

### Requirement: The page shows where the order is
La página de un pedido `PAID` SHALL mostrar sus pasos en una línea, con el actual marcado con forma y texto: «Pagado», «Listo», «En camino» (solo si no es de recojo) y «Entregado». Uno cerrado muestra solo los que hizo y termina en «Cerrado con devolución». MUST leerse de nuevo cada 15 s con la pestaña del navegador visible, sin borrar lo que alguien está escribiendo. Debajo MUST mostrar el historial con fecha, paso y persona.

#### Scenario: Pickup steps
- **WHEN** Despacho abre un recojo listo
- **THEN** ve tres pasos, «Pagado», «Listo» y «Entregado», con «Listo» marcado

#### Scenario: Changed by someone else
- **WHEN** Atención tiene la página abierta y Despacho marca «Listo»
- **THEN** en 15 s como mucho la página muestra «Listo»

#### Scenario: Closed before it was packed
- **WHEN** Atención abre un pedido que se cerró con devolución estando por preparar
- **THEN** la línea dice «Pagado» y «Cerrado con devolución», sin «Listo» ni «Entregado»

#### Scenario: Writing while it refreshes
- **WHEN** Atención escribe la dirección y llega una lectura nueva
- **THEN** lo escrito y el foco no cambian

### Requirement: The page keeps one main action within reach
En el teléfono, la acción principal SHALL quedar fija abajo, en lugar del menú, sin tapar el contenido ni quedar bajo la barra del iPhone. Sin acción principal MUST verse el menú; mientras se escribe en un campo, ninguno de los dos. El enlace para volver MUST quedar arriba; volver un paso y «Tengo un problema», antes del historial; «Anotar dinero por devolver» y «Cerrar con devolución», al final. A 360 px solo MUST partirse en líneas un texto largo, como la dirección o la nota.

#### Scenario: Long order on a small phone
- **WHEN** se abre a 360 px un pedido de 3 líneas con dirección y nota largas
- **THEN** la acción principal se ve sin desplazarse, se puede llegar al final del historial y no hay desplazamiento a lo ancho

#### Scenario: Keyboard open
- **WHEN** la persona escribe en un campo con el teclado del teléfono abierto
- **THEN** la barra de la acción no se ve y el campo tampoco queda tapado; al salir del campo o cerrar el teclado, la barra vuelve

#### Scenario: Checkbox touched
- **WHEN** la persona toca una casilla o una opción
- **THEN** el menú o la barra de la acción siguen a la vista

#### Scenario: Short order
- **WHEN** el pedido cabe entero en la pantalla
- **THEN** la barra de la acción queda en el borde de abajo, no a mitad de la pantalla

#### Scenario: Nothing left to do
- **WHEN** la página está cargando, el pedido ya se entregó o no se encontró
- **THEN** se ve el menú y no hay una barra vacía

#### Scenario: Message over the bar
- **WHEN** aparece «A-0012 listo» con «Deshacer»
- **THEN** el mensaje queda encima de la barra de la acción y no la tapa

#### Scenario: End of the page
- **WHEN** Atención llega al final de la página de un pedido pagado por preparar
- **THEN** ve «Anotar dinero por devolver» y, debajo, «Cerrar con devolución»

### Requirement: Coming back to the list keeps the place
Al volver de un pedido, «Pedidos» SHALL mostrar la misma pestaña, filtro, búsqueda, página y altura, con los datos leídos de nuevo. El enlace de arriba («‹ Despacho», «‹ Pedidos», «‹ Clientas» o «‹ Casos») MUST llevar a la pantalla desde la que se abrió; si se llegó por un enlace directo, a «Despacho» con un pedido pagado sin entregar ni cerrar, y a «Pedidos» con los demás.

#### Scenario: Back to a search
- **WHEN** Atención busca «sandalia», baja, abre un pedido y vuelve
- **THEN** ve la misma búsqueda a la misma altura

#### Scenario: Back to the customer
- **WHEN** Atención abre un pedido desde la ficha de «Ana» en «Clientas» y vuelve
- **THEN** ve la misma búsqueda con la ficha de «Ana» abierta

#### Scenario: Direct link
- **WHEN** alguien abre la página de un pedido `PAID` por entregar desde un enlace de fuera del panel
- **THEN** el enlace de arriba dice «‹ Despacho» y lleva ahí

#### Scenario: From a case
- **WHEN** Atención abre un pedido desde un caso, toca «‹ Casos» y después «atrás»
- **THEN** llega a «Casos», y «atrás» no la devuelve al pedido

#### Scenario: Opened in a new tab
- **WHEN** Atención abre un pedido de la lista en otra pestaña del navegador y toca «‹ Pedidos»
- **THEN** esa pestaña muestra «Pedidos»

#### Scenario: Customer no longer on that page
- **WHEN** la dirección de «Clientas» nombra una ficha que ya no está en la página leída
- **THEN** muestra la lista, sin ficha y sin error

### Requirement: A delivery step is marked from the order page
La página de un pedido `PAID` SHALL tener una sola acción principal, según su paso y su modalidad: «Listo», «Salió», «Entregado» o ninguna. Con un problema abierto, la principal MUST ser «Ya se resolvió». Cada acción envía una sola petición, sin ventana, anuncia el paso nuevo, ofrece «Deshacer» y lleva el foco a la acción siguiente. De «Listo» a «Entregado», sin un par devuelto tras la entrega, MUST ofrecer volver un paso: «Volver a Por preparar», «Volver a Listo» o «Volver a En camino».

#### Scenario: Prepare from the phone
- **WHEN** Despacho, a 360 px, abre un pedido de recojo por preparar y toca «Listo»
- **THEN** la página muestra «Listo», se anuncia «Pedido A-0012 listo» a los lectores de pantalla y el foco pasa a «Entregado», la nueva acción principal

#### Scenario: Deliver without a question
- **WHEN** Despacho toca «Entregado» en el recojo A-0012
- **THEN** sale una sola petición, la página muestra «Entregado el 15/12, 15:00», se anuncia «Pedido A-0012 entregado», el mensaje ofrece «Deshacer» y el foco pasa a la línea de pasos

#### Scenario: Undo a delivery later
- **WHEN** Despacho abre al día siguiente un pedido entregado por error y toca «Volver a Listo» si es de recojo, o «Volver a En camino» si no
- **THEN** el pedido queda en ese paso y el historial conserva las dos anotaciones; uno a domicilio entregado antes de este cambio ofrece «Volver a Listo»

#### Scenario: Slow reading after an action
- **WHEN** una lectura empezó antes de tocar «Listo» y llega después de la respuesta
- **THEN** la página sigue en «Listo»

#### Scenario: Missing address
- **WHEN** Despacho abre un pedido a domicilio por preparar sin dirección de entrega
- **THEN** la página dice «Falta la dirección de entrega. Pídela por el chat.» y la acción principal es «Agregar dirección de entrega» en lugar de «Listo»

#### Scenario: Double tap
- **WHEN** Despacho toca dos veces seguidas «Listo»
- **THEN** se envía una sola petición, el botón dice «Guardando…» hasta la respuesta y no acepta la acción siguiente durante 500 ms

#### Scenario: Delivered with a returned pair
- **WHEN** un pedido entregado tiene un par devuelto después de la entrega
- **THEN** la página no ofrece «Volver a…»; si esa devolución se quita, lo ofrece otra vez

### Requirement: Note and tracking are written on the page
La página SHALL dejar escribir la nota para el almacén en cualquier momento y, con el pedido en camino o entregado por Yango o terminal, la guía o el enlace del envío. Un seguimiento que es una dirección `https://` válida, sin usuario ni clave, MUST mostrarse como enlace con el nombre de su sitio. Junto a la nota MUST decir «No escribas teléfonos ni cuentas». Guardar MUST dar aviso y un error MUST conservar lo escrito.

#### Scenario: Waybill number
- **WHEN** Despacho escribe «TB-88123» en un pedido de terminal en camino y guarda
- **THEN** la página muestra «Guía: TB-88123»

#### Scenario: Unsafe link
- **WHEN** el seguimiento es `javascript:alert(1)` y, en otro pedido, una dirección `https://` con usuario y clave
- **THEN** los dos se muestran como texto, sin enlace

### Requirement: A problem is reported from the page
«Tengo un problema» SHALL ofrecer en la misma página «El par no aparece», «El par está dañado», «No lo recibieron» y «Otro», con una nota. Con un problema abierto, la página MUST mostrarlo arriba con quién y cuándo, y sugerir el paso siguiente: ofrecer otro par por el chat o, a quien opera, cerrar con devolución.

#### Scenario: The pair is not on the shelf
- **WHEN** Despacho elige «El par no aparece» en `A-0012`
- **THEN** la página dice «El par no aparece», no ofrece «Listo» y en «Despacho» el pedido cuenta en «necesitan atención»

### Requirement: A paid order is closed from the page
Atención y Gerente SHALL ver «Cerrar con devolución» en un pedido `PAID` sin entregar ni cerrar. La ventana MUST pedir el motivo, mostrar cada par con una casilla sin marcar «Vuelve a la venta», salvo en camino, decir cuánto hay que devolverle a quién, y avisar que el dinero queda en «Por devolver» y que el cierre no se puede deshacer. Los pares ya apartados MUST NOT mostrarse ni contarse. Envía una sola petición; un error MUST conservar lo elegido.

#### Scenario: Close with the pair back on sale
- **WHEN** Atención cierra `A-0012` de «Ana», de Bs 280,00, con «No se pudo entregar», y marca su par
- **THEN** la ventana dijo «Hay que devolverle Bs 280,00 a Ana. Escríbele para coordinarlo.» y «1 de 1 pares vuelve a la venta», y la página muestra «Cerrado con devolución» con el motivo y «Por devolver Bs 280,00»

#### Scenario: Money warning
- **WHEN** Atención abre la ventana del cierre
- **THEN** dice «El dinero queda en «Por devolver» hasta que alguien lo registre. Esto no se puede deshacer.»

#### Scenario: Close from the road
- **WHEN** Atención abre la ventana de un pedido en camino
- **THEN** no hay casillas y dice «Va en camino: ningún par vuelve a la venta. Si el par ya volvió, toca «Volver a Listo» y ciérralo desde ahí.»

#### Scenario: Only part of a line is fine
- **WHEN** una línea es de 2 pares
- **THEN** junto a su casilla dice «Marca solo si vuelven los 2. Si vuelve uno, regístralo en Inventario»

#### Scenario: Delivered meanwhile
- **WHEN** Despacho marca «Entregado» mientras Atención tiene la ventana abierta y confirma
- **THEN** la API responde 409, la ventana se cierra y la página dice que ya se entregó

#### Scenario: Closed meanwhile by someone else
- **WHEN** el Gerente confirma el cierre con otro motivo u otros pares que los que Atención acaba de guardar
- **THEN** la ventana se cierra y la página dice «Ya lo cerró otra persona con otro motivo u otros pares» con los que quedaron

#### Scenario: Close after taking one pair out
- **WHEN** un pedido de Bs 480,00 ya tiene apartado un par de Bs 200,00 y Atención abre la ventana
- **THEN** muestra solo el otro par y dice «Hay que devolverle Bs 280,00 a Ana. Escríbele para coordinarlo.»

### Requirement: A closed order says whether each pair is back in stock
La página de un pedido cerrado con devolución SHALL decir, junto a cada par marcado, «Volvió a Inventario», «Registrándose…» o «No volvió a Inventario. Mira en Inventario si ya lo registraron; si no, regístralo como Devolución de cliente.», y junto a los demás, «No vuelve a la venta». Mientras alguno se registra, MUST leerse de nuevo cada 15 s.

#### Scenario: Pair registered
- **WHEN** Atención cierra un pedido con un par marcado y su ingreso se aplica
- **THEN** la página pasa de «Registrándose…» a «Volvió a Inventario» sin recargar

#### Scenario: Pair not registered
- **WHEN** el ingreso falló
- **THEN** la página lo dice con texto y no solo con color, y enlaza a «Inventario»

### Requirement: The refunds tab shows whose money is pending
Para Atención y Gerente, «Pedidos» SHALL tener la pestaña «Por devolver» (`?grupo=devolver`), con cuántos pedidos hay entre paréntesis si no es 0, de la más antigua a la más nueva. Toda fila con dinero por devolver, en cualquier pestaña, MUST decir «Por devolver Bs X» y desde cuándo: «desde hoy», «desde ayer» o «hace N días», en días de Bolivia y con la hora del servidor. Si no es de hoy, MUST verse como aviso, con ícono y texto.

#### Scenario: Two pending
- **WHEN** hay un pedido con dinero por devolver abierto hoy y otro abierto hace 3 días
- **THEN** la pestaña dice «Por devolver (2)» y primero sale el de «hace 3 días», con aviso

#### Scenario: Nothing pending
- **WHEN** no hay dinero por devolver
- **THEN** la pestaña dice «Por devolver» y la lista, «No hay dinero por devolver»

#### Scenario: Opened late at night
- **WHEN** la devolución se abrió a las 23:50 y son las 0:10
- **THEN** la fila dice «desde ayer»

#### Scenario: Phone clock is wrong
- **WHEN** el reloj del teléfono está un día atrasado y la devolución se abrió ayer
- **THEN** la fila dice «desde ayer», por la hora del servidor

#### Scenario: Small phone
- **WHEN** se abre «Pedidos» a 360 px
- **THEN** las cinco pestañas se ven completas y no hay desplazamiento a lo ancho

### Requirement: The order page has a refund block
La página de un pedido con devoluciones SHALL mostrar, después de sus pasos y antes de los pares, el bloque «Devolución» con cada una que no se quitó: por qué, cuánto, y si está «Por devolver» con su fecha o «Devuelto» con monto, medio y fecha. Una por devolver MUST ofrecer «Registrar devolución», «Pedirle su QR» y «No hay nada que devolver»; una devuelta, «Corregir». Con dos o más, cada una va en su tarjeta y «Registrar devolución» es principal solo en la más antigua.

#### Scenario: Closed order
- **WHEN** Atención abre un pedido cerrado con devolución de Bs 280,00
- **THEN** ve «Por devolver Bs 280,00» y «Registrar devolución» sin bajar por la página a 360 × 740

#### Scenario: Given back with less
- **WHEN** se registraron Bs 250,00 de Bs 280,00 por QR con la nota «Pagó 250 por la rebaja»
- **THEN** el bloque dice «Devuelto Bs 250,00 de Bs 280,00 por QR», la fecha y la nota

#### Scenario: Cancelled order
- **WHEN** Atención abre un pedido `CANCELLED` con el pago anotado
- **THEN** ve el bloque «Devolución» y el historial con la devolución abierta

#### Scenario: Ask for her QR
- **WHEN** Atención toca «Pedirle su QR» en el pedido `A-0012` de «Ana»
- **THEN** se abre el chat con «Hola Ana, te escribimos por tu pedido A-0012. Para devolverte tu dinero, mándanos por aquí tu QR o dinos cómo prefieres recibirlo.», sin enviarlo

#### Scenario: Two refunds at once
- **WHEN** un pedido tiene por devolver una devolución de un par de Bs 200,00 y la del cierre de Bs 280,00
- **THEN** el bloque muestra dos tarjetas con su motivo y su monto, un solo «Pedirle su QR», «Registrar devolución» principal solo en la más antigua, y la hoja de registro nombra el motivo

### Requirement: A refund is registered from the page
«Registrar devolución» SHALL abrir una ventana con el monto ya puesto, el medio (QR, transferencia o efectivo) sin elegir y una nota, obligatoria si el monto es menor. MUST decir «Primero devuelve el dinero y después regístralo: esta pantalla no envía nada.», ayudar con la rebaja y con devolver en dos partes, y pedir que no se escriban cuentas ni teléfonos. Envía una sola petición; un error MUST conservar lo escrito. Si ya estaba registrada, MUST cerrarse y la página lo dice.

#### Scenario: Register by QR
- **WHEN** Atención deja Bs 280,00, elige QR y toca «Ya devolví Bs 280,00»
- **THEN** el bloque dice «Devuelto Bs 280,00 por QR», el mensaje «Devolución registrada» ofrece «Deshacer» y la fila sale de «Por devolver»

#### Scenario: Method not chosen
- **WHEN** toca el botón sin elegir el medio
- **THEN** la ventana dice «Elige cómo lo devolviste.» y no envía nada

#### Scenario: Amount written with a comma
- **WHEN** escribe «250,50» o «250.50» con una nota
- **THEN** se registran 25050 centavos

#### Scenario: Already registered
- **WHEN** el Gerente registra la misma devolución mientras Atención tiene la ventana abierta y confirma
- **THEN** la ventana se cierra y la página dice «Esta devolución ya estaba registrada. Si tú también devolviste el dinero, ella lo recibió dos veces: avisa al Gerente.»

#### Scenario: No connection
- **WHEN** se pierde la conexión al confirmar
- **THEN** la ventana sigue abierta con lo escrito y dice que no se pudo guardar

#### Scenario: Rebate or two parts
- **WHEN** Atención abre la ventana
- **THEN** bajo el monto dice «¿Hubo rebaja en el chat? Pon solo lo que ella pagó y explícalo en la nota. ¿Lo devuelves en dos partes? Primero anota el resto con «Anotar dinero por devolver» y después registra lo que enviaste.»

#### Scenario: Corrected meanwhile
- **WHEN** Atención reintenta un registro que sí se guardó y que el Gerente ya corrigió
- **THEN** la ventana se cierra y la página dice «Tu registro se guardó y alguien lo corrigió después. Mira cómo quedó antes de hacerlo otra vez.»

### Requirement: Money is given back without closing the order
En un pedido `PAID`, o cancelado o rechazado con pago, Atención y Gerente SHALL ver «Anotar dinero por devolver» al final de la página. La ventana MUST pedir primero el motivo, «Un par no sale o lo devolvió» u «Otro motivo», y después solo lo que ese motivo necesita: los pares, cuántos de cada línea y si vuelven a la venta; o el monto y la nota. Con un solo motivo posible, lo muestra como título. MUST decir cuánto hay que devolver antes de confirmar.

#### Scenario: One pair does not go
- **WHEN** Atención elige el par de Bs 200,00 de un pedido de dos pares por preparar
- **THEN** la ventana dice «Hay que devolverle Bs 200,00 a Ana. El pedido sale con 1 par.» y, al tocar «Anotar Bs 200,00 por devolver», el bloque dice «Por devolver Bs 200,00» y ese par, «No sale: va con devolución»

#### Scenario: All the pairs before delivery
- **WHEN** marca todos los pares de un pedido sin entregar
- **THEN** la ventana dice «Si no sale ningún par, usa «Cerrar con devolución».» y no envía nada

#### Scenario: Single pair before delivery
- **WHEN** el pedido sin entregar tiene un solo par
- **THEN** la ventana muestra «Otro motivo» como título, sin opciones, y dice «Es el único par: para devolverlo, usa «Cerrar con devolución».»

#### Scenario: On the road
- **WHEN** el pedido está en camino
- **THEN** la ventana muestra «Otro motivo» como título y dice «Va en camino: ahora no se puede apartar un par. Hazlo cuando llegue, o toca «Volver a Listo» si el par ya volvió.»

#### Scenario: Package already closed
- **WHEN** el pedido está «Listo»
- **THEN** la ventana avisa «El pedido vuelve a Por preparar para sacar el par del paquete»

#### Scenario: Returned after delivery
- **WHEN** el pedido ya se entregó y Atención aparta su único par con «Vuelve a la venta»
- **THEN** la ventana dijo «Hay que devolverle Bs 200,00 a Ana. Ya recibió el pedido: no cambia de paso.», el pedido sigue «Entregado», «Volver a…» ya no se ofrece, y el par dice «Devuelto» y si volvió a Inventario

#### Scenario: Paid twice
- **WHEN** elige «Otro motivo», escribe Bs 280,00 y «Pagó dos veces»
- **THEN** el bloque dice «Por devolver Bs 280,00» con la nota y los pares no cambian

#### Scenario: With an open problem
- **WHEN** el pedido tiene un problema abierto y Atención aparta un par
- **THEN** la ventana dice «Después toca «Ya se resolvió» para que el almacén pueda seguir.» y el problema sigue abierto

#### Scenario: Line of two pairs
- **WHEN** la línea es de 2 pares iguales y quedan los dos
- **THEN** la ventana muestra una casilla por par, «Mocasín 37 café, 1 de 2» y «Mocasín 37 café, 2 de 2», y un solo «Vuelve a la venta» para la línea

#### Scenario: Order still to be prepared
- **WHEN** Atención aparta un par de un pedido por preparar
- **THEN** la ventana dice «Si el almacén ya lo está empacando, avísale.»

#### Scenario: Cancelled order with a payment
- **WHEN** Atención toca «Anotar dinero por devolver» en un pedido cancelado con el pago anotado
- **THEN** la ventana muestra «Otro motivo» como título, sin opciones, y dice «El pedido ya se cerró: aquí solo se anota dinero por otro motivo.»

#### Scenario: Retry keeps its number
- **WHEN** Atención confirma, no le llega la respuesta, la lectura automática ya trae esa devolución, y toca otra vez el botón
- **THEN** la segunda petición lleva el mismo número que la primera y el pedido queda con una sola devolución

#### Scenario: It had been removed meanwhile
- **WHEN** Atención repite el envío de una devolución que el Gerente ya quitó
- **THEN** la ventana se cierra y la página dice «Esa devolución ya se había quitado.»

### Requirement: A refund can be corrected or removed
«Corregir» SHALL volver la devolución a «Por devolver» sin preguntar. «No hay nada que devolver» SHALL abrir una ventana que pide el motivo. Si la devolución era de pares, MUST decir que vuelven al pedido y qué hacer en Inventario según el ingreso: sumado, en curso, o que no llegó. Una quitada queda en el historial y sale del bloque, salvo la última que queda y una `UNUSED` con el caso abierto, que siguen en él y ofrecen «Corregir» si no son de pares.

#### Scenario: Correct the method
- **WHEN** Atención toca «Corregir» en una devuelta en efectivo
- **THEN** el bloque dice otra vez «Por devolver Bs 280,00» y ofrece «Registrar devolución»

#### Scenario: Remove without a reason
- **WHEN** toca «Sí, no hay nada que devolver» en la ventana sin escribir el motivo
- **THEN** la ventana dice «Escribe por qué, en 300 letras o menos.» y no envía nada

#### Scenario: Pair already back on sale
- **WHEN** quita la devolución de un par que volvió a Inventario
- **THEN** la ventana dice «El par vuelve al pedido. Ya se sumó a Inventario: descuéntalo ahí.» con un enlace a Inventario

#### Scenario: Pair still being added
- **WHEN** quita la devolución de un par cuyo ingreso está `PENDING`
- **THEN** la ventana dice «El par vuelve al pedido. Todavía se está sumando a Inventario: espera un minuto, revisa que esté y descuéntalo ahí.»

#### Scenario: Pair not added
- **WHEN** quita la devolución de un par cuyo ingreso está `FAILED`
- **THEN** la ventana dice «El par vuelve al pedido. No llegó a Inventario: si alguien lo sumó a mano, descuéntalo ahí.»

#### Scenario: Already given back
- **WHEN** Atención confirma la ventana y el Gerente ya la registró como devuelta
- **THEN** la ventana se cierra y la página dice «Ya está registrada como devuelta: primero toca «Corregir».»

#### Scenario: Removed the only refund
- **WHEN** quita la única devolución de un pedido cerrado
- **THEN** el bloque dice «No había nada que devolver» con el motivo, y ofrece «Corregir»

#### Scenario: Removed refund with the case open
- **WHEN** un pedido `CANCELLED` tiene su `UNUSED` quitada y una `EXTRA` devuelta, y alguien confirma otro pago
- **THEN** el bloque muestra la `UNUSED` con «No había nada que devolver» y «Corregir»

#### Scenario: Only refund was a pair
- **WHEN** se quita la única devolución de un pedido entregado y era de un par
- **THEN** el bloque dice «No había nada que devolver» con el motivo, sin «Corregir»
