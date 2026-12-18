# Spec Delta

## MODIFIED Requirements

### Requirement: The Orders screen opens on orders awaiting payment
El panel SHALL tener la pantalla `/pedidos`, enlazada como «Pedidos» en el menú, que entra en la pestaña «Esperando pago» y ofrece además «Atención», «Por devolver», «Pagados» y «Todos», un buscador y la paginación de 20 en 20. La pestaña MUST quedar en la URL como `grupo` y la búsqueda como `q`.

#### Scenario: Open the screen
- **WHEN** Atención toca «Pedidos» en el menú
- **THEN** ve la pestaña «Esperando pago» activa con los pedidos apartados, el más nuevo primero

#### Scenario: Shareable tab
- **WHEN** Atención abre `/pedidos?grupo=pagados`
- **THEN** ve la pestaña «Pagados» activa

### Requirement: What each role sees on the Orders screen
Atención y Gerente SHALL ver todas las pestañas y operar. Despacho SHALL ver solo la pestaña «Pagados», con la página del pedido, el nombre y el teléfono de la clienta, «Abrir chat» y el bloque «Entrega» con sus acciones, y MUST NOT ver «Confirmar pago», «Cancelar pedido», «Cerrar con devolución» ni «Anotar dinero por devolver». De una devolución ve lo mismo que Atención, sin sus botones.

#### Scenario: Dispatch opens Orders
- **WHEN** una persona con el rol Despacho abre `/pedidos` y después el detalle de un pedido pagado
- **THEN** ve solo la pestaña «Pagados» y, en el detalle, el nombre, el teléfono, «Abrir chat» y el bloque «Entrega» con su acción, sin «Confirmar pago», «Cancelar pedido» ni «Cerrar con devolución»

#### Scenario: Dispatch reads a refund
- **WHEN** Despacho abre un pedido pagado con una devolución por devolver
- **THEN** ve el bloque «Devolución» con su motivo, su monto y su nota, sin «Registrar devolución», «Pedirle su QR», «No hay nada que devolver» ni «Anotar dinero por devolver»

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

## ADDED Requirements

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
