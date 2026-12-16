# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: What each role sees on the Orders screen
Atención y Gerente SHALL ver todas las pestañas y operar. Despacho SHALL ver solo la pestaña «Pagados», con el detalle, el nombre y el teléfono de la clienta, «Abrir chat» y el bloque «Entrega» con sus acciones, y MUST NOT ver «Confirmar pago» ni «Cancelar pedido».

#### Scenario: Dispatch opens Orders
- **WHEN** Despacho abre `/pedidos` y después el detalle de un pedido pagado
- **THEN** ve solo la pestaña «Pagados» y, en el detalle, el nombre, el teléfono, «Abrir chat» y el bloque «Entrega» con su acción, sin «Confirmar pago» ni «Cancelar pedido»
