# Spec Delta

## MODIFIED Requirements

### Requirement: Each row shows the order at a glance
Cada fila SHALL mostrar el código, la foto de la primera línea, lo pedido en palabras («Sandalia Mia, talla 37, beige»), el total en «Bs 280,00», el nombre y el teléfono de la clienta, y el tiempo que le queda apartado («Quedan 12 min») o el estado si no está apartado. La fila entera MUST ser un enlace a la página del pedido.

#### Scenario: Reserved order row
- **WHEN** un pedido `A-0012` de «Ana» vence en 12 minutos
- **THEN** su fila muestra «A-0012», la foto, «Sandalia Mia, talla 37, beige», «Bs 280,00», «Ana», su teléfono y «Quedan 12 min»

#### Scenario: More than one line
- **WHEN** el pedido tiene dos líneas
- **THEN** la fila muestra la primera en palabras y «+1 más»

### Requirement: The order detail shows what is needed to charge
El detalle, que es la página del pedido, SHALL mostrar el código, el estado en palabras, cada línea con foto, producto, talla, color, unidades, estante y precio, el total, la modalidad, el nombre y el teléfono de la clienta, el nombre de quien recibe, hasta cuándo está apartado y, si lo hay, el motivo de atención en palabras.

#### Scenario: Order with an open case
- **WHEN** Atención abre un pedido con motivo `PAYMENT_TO_CONFIRM`
- **THEN** el detalle dice «Pago anotado: falta confirmarlo» en lugar del código del motivo

### Requirement: What each role sees on the Orders screen
Atención y Gerente SHALL ver todas las pestañas y operar. Despacho SHALL ver solo la pestaña «Pagados», con la página del pedido, el nombre y el teléfono de la clienta, «Abrir chat» y el bloque «Entrega» con sus acciones, y MUST NOT ver «Confirmar pago», «Cancelar pedido» ni «Cerrar con devolución».

#### Scenario: Dispatch opens Orders
- **WHEN** una persona con el rol Despacho abre `/pedidos` y después el detalle de un pedido pagado
- **THEN** ve solo la pestaña «Pagados» y, en el detalle, el nombre, el teléfono, «Abrir chat» y el bloque «Entrega» con su acción, sin «Confirmar pago», «Cancelar pedido» ni «Cerrar con devolución»

### Requirement: The Orders screen keeps the panel's touch and accessibility rules
La pantalla SHALL usarse a 360 px sin desplazamiento horizontal de la página, con pestañas, botones, códigos y precios en una sola línea, zonas de toque de 44 px separadas 8 px, una sola acción principal por vista, foco visible, etiquetas, contraste AA, solo los tokens de `.ux/standard/tokens.json` y estados de carga, vacío y error con reintento.

#### Scenario: Phone width
- **WHEN** se abre `/pedidos` a 360 px
- **THEN** no hay desplazamiento horizontal y las pestañas, el buscador y cada fila tienen una zona de toque de al menos 44 px de alto

#### Scenario: API error
- **WHEN** la lista no se puede cargar
- **THEN** el panel muestra un mensaje con «Reintentar» y no una pantalla vacía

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

## ADDED Requirements

### Requirement: Each order has its own page
El panel SHALL mostrar cada pedido en `/pedidos/<id>`, desde el pago hasta la entrega, sin ventana encima de la lista. En ventana MUST quedar solo lo que no se deshace: confirmar el pago, cancelar y cerrar con devolución. `/pedidos?pedido=<id>` MUST llevar a esa página. Un id que no existe, o que el rol no puede ver, MUST decir «No encontramos este pedido» con un enlace a «Pedidos».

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
En el teléfono, la acción principal SHALL quedar fija abajo, en lugar del menú, sin tapar el contenido ni quedar bajo la barra del iPhone. Sin acción principal MUST verse el menú; mientras se escribe en un campo, ninguno de los dos. El enlace para volver MUST quedar arriba; volver un paso y «Tengo un problema», antes del historial; «Cerrar con devolución», al final. A 360 px solo MUST partirse en líneas un texto largo, como la dirección o la nota.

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
La página de un pedido `PAID` SHALL tener una sola acción principal, según su paso y su modalidad: «Listo», «Salió», «Entregado» o ninguna. Con un problema abierto, la principal MUST ser «Ya se resolvió». Cada acción envía una sola petición, sin ventana, anuncia el paso nuevo, ofrece «Deshacer» y lleva el foco a la acción siguiente. Desde «Listo» hasta «Entregado» MUST ofrecer como secundaria volver un paso, que nombra adónde: «Volver a Por preparar», «Volver a Listo» o «Volver a En camino».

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
Atención y Gerente SHALL ver «Cerrar con devolución» en un pedido `PAID` sin entregar ni cerrar. La ventana MUST pedir el motivo, mostrar cada par con una casilla sin marcar «Vuelve a la venta», salvo en camino, decir cuánto queda a favor de quién, y avisar que el dinero se resuelve a mano y que no se puede deshacer. Envía una sola petición; un error MUST conservar lo elegido.

#### Scenario: Close with the pair back on sale
- **WHEN** Atención cierra `A-0012` de «Ana», de Bs 280,00, con «No se pudo entregar», y marca su par
- **THEN** la ventana dijo «Ana tiene Bs 280,00 a su favor. Escríbele para acordar si se lo devuelves o queda para otra compra.» y «1 de 1 pares vuelve a la venta», y la página muestra «Cerrado con devolución» con el motivo

#### Scenario: Close from the road
- **WHEN** Atención abre la ventana de un pedido en camino
- **THEN** no hay casillas y dice «Va en camino: ningún par vuelve a la venta. Si el par ya volvió, vuelve el pedido a Listo y ciérralo desde ahí.»

#### Scenario: Only part of a line is fine
- **WHEN** una línea es de 2 pares
- **THEN** junto a su casilla dice «Marca solo si vuelven los 2. Si vuelve uno, regístralo en Inventario»

#### Scenario: Delivered meanwhile
- **WHEN** Despacho marca «Entregado» mientras Atención tiene la ventana abierta y confirma
- **THEN** la API responde 409, la ventana se cierra y la página dice que ya se entregó

#### Scenario: Closed meanwhile by someone else
- **WHEN** el Gerente confirma el cierre con otro motivo u otros pares que los que Atención acaba de guardar
- **THEN** la ventana se cierra y la página dice «Ya lo cerró otra persona con otro motivo u otros pares» con los que quedaron

### Requirement: A closed order says whether each pair is back in stock
La página de un pedido cerrado con devolución SHALL decir, junto a cada par marcado, «Volvió a Inventario», «Registrándose…» o «No volvió a Inventario. Mira en Inventario si ya lo registraron; si no, regístralo como Devolución de cliente.», y junto a los demás, «No vuelve a la venta». Mientras alguno se registra, MUST leerse de nuevo cada 15 s.

#### Scenario: Pair registered
- **WHEN** Atención cierra un pedido con un par marcado y su ingreso se aplica
- **THEN** la página pasa de «Registrándose…» a «Volvió a Inventario» sin recargar

#### Scenario: Pair not registered
- **WHEN** el ingreso falló
- **THEN** la página lo dice con texto y no solo con color, y enlaza a «Inventario»

## REMOVED Requirements

### Requirement: A delivery step is marked from the detail
**Reason**: «Marcar entregado» ya no pregunta en una ventana: se marca con un toque y se puede deshacer. Tres de sus escenarios describen esa ventana.
**Migration**: lo reemplaza «A delivery step is marked from the order page», que conserva los escenarios que siguen valiendo.

### Requirement: The dispatch screen fits a phone
**Reason**: el despacho deja de hacerse en la pestaña «Pagados» y en una ventana; sus medidas fijas de 44 px y botón a todo el ancho no valen para una tarjeta.
**Migration**: lo reemplazan «The board looks balanced on the team's phones» en `dispatch-board` y «The page keeps one main action within reach» en esta especificación.
