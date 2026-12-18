# order-delivery Specification

## Purpose

El paso de entrega de un pedido pagado (por preparar, preparado y entregado), quién lo marca y la modalidad y la dirección de entrega de cada pedido.

## Requirements

### Requirement: A paid order has a delivery step
Todo pedido SHALL tener un paso de entrega: `PENDING` («por preparar»), `PREPARED` («listo»), `SENT` («en camino»), `DELIVERED` o `RETURNED` («cerrado con devolución»). MUST seguir en `PENDING` mientras no esté `PAID`. De recojo va de `PREPARED` a `DELIVERED`; a domicilio y por terminal pasa antes por `SENT`. Cada paso guarda su hora y su persona. `DELIVERED` significa que quien recibe ya lo tiene. El estado del pedido sigue `PAID` en todos.

#### Scenario: New order
- **WHEN** se crea un pedido `WEB`
- **THEN** su paso de entrega es `PENDING`, sin horas ni personas de entrega

#### Scenario: Prepared then delivered
- **WHEN** Despacho marca «preparado» y después «entregado» un pedido `PAID` de recojo, con un reloj inyectado en 10:00 y 15:00
- **THEN** el pedido sigue `PAID` con el paso `DELIVERED`, `preparedAt` 10:00, `deliveredAt` 15:00 y el id de Despacho en `preparedBy` y `deliveredBy`

#### Scenario: Home delivery goes through the road
- **WHEN** Despacho marca «preparado», «salió» y «entregado» un pedido `PAID` a domicilio a las 10:00, 11:00 y 12:00
- **THEN** el paso es `DELIVERED`, con `preparedAt` 10:00, `sentAt` 11:00 y `deliveredAt` 12:00

#### Scenario: The database keeps the rule
- **WHEN** se intenta guardar con SQL, cada vez por separado: un pedido `RESERVED` con el paso `PREPARED`; un `PAID` `PREPARED` sin `prepared_at`; un `PAID` `DELIVERED` sin `delivered_by`; un `PAID` a domicilio `PREPARED` sin dirección; un pedido de recojo con dirección; uno de recojo `SENT`; uno `SENT` sin `sent_at`; uno de terminal sin ciudad; uno a domicilio con cita; uno `RETURNED` sin motivo
- **THEN** la base rechaza los diez

#### Scenario: Orders from before
- **WHEN** se aplica la migración sobre pedidos `DELIVERY` en `PENDING`, `PREPARED` y `DELIVERED`
- **THEN** conservan su modalidad, su paso y sus horas, y los `DELIVERED` valen sin `sentAt`

### Requirement: A paid order is marked prepared
`POST /orders/:id/prepared` SHALL pasar un pedido `PAID` de `PENDING` a `PREPARED` y responder 200 con el pedido. Sobre uno ya `PREPARED`, `SENT` o `DELIVERED` MUST responder 200 sin cambiar nada. Con otro estado, o `RETURNED`, MUST responder 409 `ORDER_TRANSITION_CONFLICT`, o 404 `ORDER_NOT_FOUND` si quien llama es Despacho y no está `PAID`. Un pedido a domicilio sin dirección MUST responder 409 `DELIVERY_ADDRESS_MISSING` sin cambiar nada.

#### Scenario: Pickup order prepared
- **WHEN** Despacho marca «preparado» un pedido `PAID` de recojo
- **THEN** recibe 200 con el paso `PREPARED`

#### Scenario: Prepared twice
- **WHEN** Despacho y Atención marcan «preparado» el mismo pedido, uno después del otro
- **THEN** los dos reciben 200, el paso es `PREPARED` y `preparedBy` es la primera persona

#### Scenario: Prepared after delivered
- **WHEN** Atención marca «preparado» un pedido `PAID` ya `DELIVERED`
- **THEN** recibe 200, el paso sigue `DELIVERED` y `preparedAt`, `preparedBy`, `deliveredAt` y `deliveredBy` no cambian

#### Scenario: Home delivery without address
- **WHEN** Despacho marca «preparado» un pedido `PAID` a domicilio sin dirección
- **THEN** recibe 409 `DELIVERY_ADDRESS_MISSING` y el paso sigue `PENDING`

#### Scenario: Unpaid order
- **WHEN** Atención marca «preparado» un pedido `CONFIRMING`
- **THEN** recibe 409 `ORDER_TRANSITION_CONFLICT` y nada cambia

#### Scenario: Dispatch on an unpaid order
- **WHEN** Despacho marca «preparado» o «entregado», o cambia la entrega, de un pedido `RESERVED`
- **THEN** las tres peticiones reciben 404 `ORDER_NOT_FOUND` y nada cambia

### Requirement: A prepared order is marked delivered
`POST /orders/:id/delivered` SHALL pasar a `DELIVERED` un pedido `PAID` de recojo `PREPARED`, o uno a domicilio o de terminal `SENT`, y responder 200 con el pedido. Sobre uno ya `DELIVERED` MUST responder 200 sin cambiar nada. Desde otro paso, o si no está `PAID`, MUST responder 409 `ORDER_TRANSITION_CONFLICT` sin cambiar nada (404 para Despacho si no está `PAID`).

#### Scenario: Delivered
- **WHEN** Despacho marca «entregado» un pedido de recojo `PREPARED`
- **THEN** recibe 200 con el paso `DELIVERED`

#### Scenario: Delivered twice at the same time
- **WHEN** dos personas marcan «entregado» el mismo pedido de recojo `PREPARED` a la vez
- **THEN** las dos reciben 200, el paso es `DELIVERED` y `deliveredAt` y `deliveredBy` son de una sola de ellas

#### Scenario: Skipping a step
- **WHEN** Despacho marca «entregado» un pedido `PAID` `PENDING` y, en otra petición, uno a domicilio `PREPARED`
- **THEN** las dos reciben 409 `ORDER_TRANSITION_CONFLICT` y los pasos no cambian

### Requirement: The delivery mode and address are set by staff
`PUT /orders/:id/delivery` SHALL guardar `deliveryMode` (`DELIVERY`, `PICKUP` o `TERMINAL`) y, a domicilio, `address` de 5 a 300 caracteres, sin espacios de más ni caracteres de control, o 422 en su campo. Lo no enviado MUST quedar como estaba; null lo borra, o da 422 si el modo lo exige. Lo ajeno al modo MUST quedar nulo. Vale antes del pago y conserva el paso. Uno `CANCELLED`, `REJECTED`, `DELIVERED` o `RETURNED`, o cambiar el modo de uno `SENT`, MUST dar 409 `ORDER_TRANSITION_CONFLICT`.

#### Scenario: Address of a home delivery
- **WHEN** Atención guarda `DELIVERY` con «  Calle Sucre 123,   Equipetrol » en un pedido `PAID`
- **THEN** recibe 200 y el pedido queda a domicilio con la dirección «Calle Sucre 123, Equipetrol»

#### Scenario: Delivery set before payment
- **WHEN** Atención guarda `DELIVERY` con «Calle Sucre 123» en un pedido `RESERVED` de recojo
- **THEN** recibe 200, el pedido queda a domicilio con esa dirección, el paso sigue `PENDING` y cada línea trae su `reservationStatus` y su `expiresAt`

#### Scenario: Switch to pickup
- **WHEN** Despacho guarda `PICKUP` en un pedido `PAID` a domicilio con dirección
- **THEN** el pedido queda de recojo y sin dirección

#### Scenario: Pickup ignores the address
- **WHEN** Atención guarda `PICKUP` con `address` «Calle Sucre 123»
- **THEN** recibe 200 y el pedido queda de recojo con la dirección nula

#### Scenario: Address too short or missing
- **WHEN** en un pedido sin dirección, Atención guarda `DELIVERY` con «abc» y, en otra petición, sin `address`
- **THEN** las dos reciben 422 en `address` y nada cambia

#### Scenario: Required data sent as null
- **WHEN** Atención guarda `DELIVERY` con `address` null en un pedido a domicilio `PREPARED` con dirección
- **THEN** recibe 422 en `address` y la dirección sigue igual

#### Scenario: Only the name changes
- **WHEN** Atención guarda `PICKUP` con `recipientName` «Luis» y nada más, en un recojo con cita y teléfono de quien recibe
- **THEN** el nombre es «Luis», y la cita y el teléfono siguen iguales

#### Scenario: Delivered order
- **WHEN** Atención cambia la modalidad de un pedido `DELIVERED`
- **THEN** recibe 409 `ORDER_TRANSITION_CONFLICT` y nada cambia

#### Scenario: Unknown mode
- **WHEN** Atención guarda `deliveryMode` `MOTO`
- **THEN** recibe 422 en `deliveryMode` y nada cambia

#### Scenario: Changed when it is already packed
- **WHEN** Atención guarda `TERMINAL` con «Cochabamba» y «Luis Rojas» en un recojo `PREPARED` con cita
- **THEN** sigue `PREPARED`, queda de terminal y sin cita

#### Scenario: Already on the road
- **WHEN** Atención corrige la dirección de un pedido `SENT` con seguimiento y, en otra petición, lo cambia a `PICKUP`
- **THEN** la primera recibe 200, con la dirección nueva y el mismo `sentAt` y `tracking`; la segunda, 409 `ORDER_TRANSITION_CONFLICT`, y la modalidad no cambia

### Requirement: Staff responses carry the delivery
Las respuestas del personal de un pedido SHALL llevar `deliveryStatus`, la hora y la persona de cada paso, `pickupAt`, `tracking`, `note`, `problem` y el motivo del cierre; su `contact` SHALL llevar `deliveryAddress`, `city`, `recipientName` y `recipientPhone`, y cada línea su estante. Nada de eso, salvo `deliveryStatus`, MUST aparecer en una respuesta pública, en «Mis pedidos» ni en un evento, salvo quién lo cerró en `order.returned`.

#### Scenario: Staff reads a delivered order
- **WHEN** Despacho consulta un pedido entregado a domicilio
- **THEN** recibe `deliveryStatus` `DELIVERED`, sus horas y personas, y `contact.deliveryAddress` con la dirección

#### Scenario: The address never leaves staff routes
- **WHEN** se recorren las respuestas de `GET /public/orders/:id`, de `GET /customer/orders` y los eventos publicados de un pedido con dirección
- **THEN** no aparece la clave `deliveryAddress` ni el texto de la dirección

#### Scenario: The new data never leaves staff routes
- **WHEN** se recorren las mismas respuestas y eventos de un pedido de terminal con ciudad, teléfono de quien recibe, seguimiento, nota y problema, y de un recojo con cita
- **THEN** no aparece ninguna de esas claves, ni `location`, ni sus valores

### Requirement: A prepared order leaves for delivery
`POST /orders/:id/sent` SHALL pasar a `SENT` un pedido `PAID` `PREPARED` a domicilio o de terminal y responder 200 con el pedido. Sobre uno ya `SENT`, o ya `DELIVERED` a domicilio o por terminal, MUST responder 200 sin cambiar nada. Uno de recojo en cualquier paso, `PENDING`, `RETURNED` o que no está `PAID` MUST responder 409 `ORDER_TRANSITION_CONFLICT` (404 para Despacho si no está `PAID`).

#### Scenario: Handed to Yango
- **WHEN** Despacho marca «salió» un pedido a domicilio `PREPARED`
- **THEN** recibe 200 con el paso `SENT`, `sentAt` y `sentBy`

#### Scenario: Pickup never leaves
- **WHEN** Despacho marca «salió» un recojo `PREPARED` y otro `DELIVERED`
- **THEN** las dos peticiones reciben 409 `ORDER_TRANSITION_CONFLICT` y nada cambia

#### Scenario: Two people at the same time
- **WHEN** dos personas marcan «salió» el mismo pedido `PREPARED` a la vez
- **THEN** las dos reciben 200, hay una sola hora y una sola entrada en el historial

### Requirement: A step goes back one at a time
`POST /orders/:id/step-back` con `from` (`PREPARED`, `SENT` o `DELIVERED`) y `at`, la hora de ese paso, SHALL devolver un pedido `PAID` que sigue en ese paso con esa hora al anterior de su modalidad, borrando la hora y la persona del que deja. Ya en el anterior MUST responder 200 sin cambios; con otro paso u otra hora, 409 `ORDER_TRANSITION_CONFLICT`. Otro `from`, o `at` ausente o inválida, MUST dar 422 en su campo. Al quedar `PREPARED` o `PENDING` MUST borrar el seguimiento.

#### Scenario: Back from each step
- **WHEN** un recojo `DELIVERED` vuelve dos veces, con `from` `DELIVERED` y `PREPARED` y la hora de cada paso, y otro a domicilio `DELIVERED` vuelve una
- **THEN** el recojo queda `PENDING` sin horas de entrega, y el de domicilio queda `SENT`

#### Scenario: Order delivered before this change
- **WHEN** vuelve un paso un pedido a domicilio `DELIVERED` sin `sentAt` al que se le guardó un seguimiento
- **THEN** queda `PREPARED` y sin seguimiento

#### Scenario: Repeated
- **WHEN** la misma petición con `from` `PREPARED` llega dos veces
- **THEN** las dos reciben 200, el paso es `PENDING` y el historial tiene una sola vuelta

#### Scenario: Retry after someone redid the step
- **WHEN** Ana deshace «listo» y no le llega la respuesta, Luis lo marca listo otra vez y Ana reintenta con la hora del primero
- **THEN** Ana recibe 409 `ORDER_TRANSITION_CONFLICT` y el pedido sigue `PREPARED` con la hora de Luis

#### Scenario: Someone moved it meanwhile
- **WHEN** el pedido está `SENT` y llega `from` `PREPARED`
- **THEN** recibe 409 `ORDER_TRANSITION_CONFLICT` y sigue `SENT`

#### Scenario: Closed with a return
- **WHEN** llega `from` `RETURNED`
- **THEN** recibe 422 en `from` y nada cambia

#### Scenario: Delivered with a returned pair
- **WHEN** a un pedido `DELIVERED` se le apartó un par después de la entrega y llega `from` `DELIVERED` con su hora
- **THEN** recibe 409 `ORDER_REFUND_CONFLICT` y sigue `DELIVERED`; si la devolución se quita, vuelve un paso

#### Scenario: Pair taken out before the delivery
- **WHEN** un pedido de dos pares salió con uno, se marcó `DELIVERED` y se vuelve un paso
- **THEN** vuelve como cualquier otro y el par apartado sigue en devolución

### Requirement: A terminal shipment names its destination
Con `TERMINAL`, la entrega SHALL exigir `city` de 2 a 60 caracteres y `recipientName` de 1 a 80, enviados o ya guardados. `recipientPhone` es opcional: nulo quiere decir el de la clienta; MUST ser un teléfono con código de país. Cada dato inválido MUST responder 422 en su campo. En los otros modos, `recipientName` y `recipientPhone` también se aceptan; sin enviarlos, quedan como estaban.

#### Scenario: Terminal with its data
- **WHEN** Atención guarda `TERMINAL` con «Cochabamba», «Luis Rojas» y un teléfono válido
- **THEN** recibe 200 y el contacto trae esos tres datos

#### Scenario: Missing data
- **WHEN** en un pedido sin ciudad ni quien reciba, Atención guarda `TERMINAL` sin ciudad, sin nombre y con el teléfono «123»
- **THEN** recibe 422 en `city`, `recipientName` y `recipientPhone` a la vez, y nada cambia

### Requirement: A pickup can have an appointment
Con `PICKUP`, `pickupAt` SHALL guardar la cita: una hora entre las 8:00 y las 22:00 de La Paz, no pasada y, como mucho, del día que cae 14 días después de hoy, o 422 en `pickupAt`. La misma cita ya guardada MUST aceptarse aunque haya pasado. Con null se quita; sin enviarla, queda como estaba. Un recojo sin cita MUST poder prepararse y entregarse.

#### Scenario: Appointment saved
- **WHEN** hoy es 17/12 a las 10:00 y Atención guarda la cita del 19/12 a las 15:00
- **THEN** recibe 200 con esa hora en `pickupAt`

#### Scenario: Outside opening hours
- **WHEN** Atención guarda una cita a las 7:30, otra a las 22:30, otra de ayer y otra dentro de 15 días
- **THEN** las cuatro reciben 422 en `pickupAt`

#### Scenario: Edit after the appointment passed
- **WHEN** la cita fue ayer y Atención cambia solo el nombre de quien recibe, enviando la misma cita
- **THEN** recibe 200

### Requirement: New orders ask only for home delivery or pickup
Crear un pedido, por la tienda, por el personal o por el agente, SHALL aceptar solo `DELIVERY` y `PICKUP`. `TERMINAL` MUST responder 422 en `deliveryMode`: la pone el equipo en un pedido que ya existe.

#### Scenario: Terminal at creation
- **WHEN** llegan `POST /public/orders` y `POST /orders` con `deliveryMode` `TERMINAL`
- **THEN** las dos reciben 422 en `deliveryMode` y no se crea nada

### Requirement: Staff leave a tracking and a warehouse note
`PUT /orders/:id/note` SHALL guardar una nota de hasta 300 caracteres, y `PUT /orders/:id/tracking` un número de guía o enlace de hasta 200, limpios; un texto vacío o null los borra y uno más largo MUST responder 422 en su campo. El seguimiento MUST exigir un pedido `PAID` a domicilio o de terminal en `SENT` o `DELIVERED`, o 409 `ORDER_TRANSITION_CONFLICT`.

#### Scenario: Tracking after the terminal
- **WHEN** Despacho guarda la guía «TB-88123» en un pedido de terminal `SENT`
- **THEN** recibe 200 con `tracking` «TB-88123»

#### Scenario: Tracking before leaving
- **WHEN** Despacho guarda un seguimiento en un pedido `PREPARED`
- **THEN** recibe 409 `ORDER_TRANSITION_CONFLICT`

#### Scenario: Note before payment
- **WHEN** Atención escribe una nota en un pedido `RESERVED`
- **THEN** recibe 200 y la nota sigue ahí cuando el pedido se paga

### Requirement: A problem stops the order until it is solved
`POST /orders/:id/problem` SHALL anotar `kind` (`PAIR_MISSING`, `PAIR_DAMAGED`, `NOT_RECEIVED` u `OTHER`) y `note` de hasta 300 caracteres, obligatoria con `OTHER`, en un pedido `PAID` en `PENDING`, `PREPARED` o `SENT`; si no, 409. Uno distinto MUST reemplazar al anterior; el mismo tipo con la misma nota, 200 sin cambios. Con un problema abierto, avanzar de paso MUST responder 409 `DELIVERY_PROBLEM_OPEN`. `POST /orders/:id/problem/solved` MUST cerrarlo; repetido, 200 sin cambios.

#### Scenario: Pair not found
- **WHEN** Despacho anota `PAIR_MISSING` y Atención marca «preparado»
- **THEN** Atención recibe 409 `DELIVERY_PROBLEM_OPEN` y el paso sigue `PENDING`

#### Scenario: Solved
- **WHEN** el par aparece y Despacho lo da por resuelto
- **THEN** el pedido ya se puede marcar «preparado» y el historial conserva las dos anotaciones

#### Scenario: Reported twice
- **WHEN** Despacho anota `PAIR_MISSING` y Atención anota lo mismo
- **THEN** las dos reciben 200 y el historial tiene una sola anotación, la de Despacho

#### Scenario: Unknown or unexplained
- **WHEN** llega `kind` `LOST` y, en otra petición, `OTHER` sin nota
- **THEN** reciben 422 en `kind` y en `note`

#### Scenario: Back while there is a problem
- **WHEN** Yango regresa con el par, Despacho anota `NOT_RECEIVED` y vuelve un paso
- **THEN** el pedido queda `PREPARED` con el problema abierto

### Requirement: A paid order that cannot be delivered is closed with a return
`POST /orders/:id/return` SHALL pasar a `RETURNED` un pedido `PAID` en `PENDING`, `PREPARED` o `SENT`, con `reason` (`PAIR_MISSING`, `PAIR_DAMAGED`, `NOT_DELIVERED`, `CUSTOMER_DECLINED` u `OTHER`), `note` (obligatoria con `OTHER`) y `restockLines` (vacía si está `SENT`, o 422), y cerrar su problema. Solo Atención y Gerente; Despacho MUST recibir 403. Repetido con el mismo motivo y las mismas líneas MUST dar 200; con otros, sin pagar o `DELIVERED`, 409. El dinero queda por devolver.

#### Scenario: Pair never found
- **WHEN** Atención cierra un pedido `PENDING` con `PAIR_MISSING` y `restockLines` vacía
- **THEN** recibe 200 con el paso `RETURNED`, sigue `PAID` y el stock no cambia

#### Scenario: Closed from the road
- **WHEN** Atención cierra un pedido `SENT` con guía y con un problema abierto, y `restockLines` vacía
- **THEN** queda `RETURNED` con su `sentAt` y su guía, sin problema, y el historial trae «resuelto» y después el cierre

#### Scenario: Closed on the road with pairs
- **WHEN** Atención cierra un pedido `SENT` con `restockLines` `[1]`
- **THEN** recibe 422 en `restockLines` y nada cambia: si el par volvió, primero se vuelve un paso

#### Scenario: Closed twice with other data
- **WHEN** Atención cierra un pedido con `PAIR_DAMAGED` y `[]`, y el Gerente lo cierra después con `PAIR_DAMAGED` y `[1]`
- **THEN** el Gerente recibe 409 `ORDER_TRANSITION_CONFLICT`, y el motivo y los pares siguen siendo los de Atención

#### Scenario: Closed twice the same way
- **WHEN** Atención cierra un pedido con `OTHER`, una nota y `[1, 2]`, y después llega `OTHER` con otra nota y `[2, 1]`
- **THEN** la segunda recibe 200 sin otro evento, y quedan la nota y las líneas de la primera

#### Scenario: Invalid data
- **WHEN** llega `reason` `LOST`, `OTHER` sin nota, y `restockLines` con una línea que no existe o repetida
- **THEN** reciben 422 en `reason`, `note` y `restockLines`

#### Scenario: Returned after delivery
- **WHEN** Atención cierra un pedido `DELIVERED`
- **THEN** recibe 409: el par que devuelve un pedido entregado se aparta con una devolución, sin cerrar el pedido

#### Scenario: Closing and delivering at the same time
- **WHEN** una persona cierra con devolución y otra marca «entregado» el mismo pedido a la vez
- **THEN** gana una sola: la otra recibe 409 y el pedido queda en un solo paso final

#### Scenario: One of the two pairs was already taken out
- **WHEN** la línea 1 es de 2 pares, 1 ya está apartado, y Atención cierra el pedido con `restockLines` `[1]`
- **THEN** la variante suma 1 por el cierre

#### Scenario: Line already taken out
- **WHEN** la línea 2 está apartada entera y Atención cierra con `restockLines` `[2]`
- **THEN** recibe 422 en `restockLines` y nada cambia

### Requirement: Returned pairs go back to stock once
Cerrar con devolución SHALL publicar `order.returned` en la misma transacción, con los campos comunes del pedido, quién lo cerró y las líneas de `restockLines` con su variante y los pares que les quedaban. El inventario MUST convertir cada una en un ingreso «Devolución de cliente» con el motivo «Devolución pedido N», una sola vez aunque la entrega se repita, también si la variante está desactivada. Si ese tipo está desactivado, MUST usar «Ingreso».

#### Scenario: Pair back on sale
- **WHEN** Atención cierra un pedido de 2 líneas con `restockLines` `[1]`
- **THEN** la variante de la línea 1 suma sus unidades con un movimiento «Devolución de cliente», y la de la línea 2 no cambia

#### Scenario: Line of two pairs
- **WHEN** la línea 1 es de 2 pares y Atención cierra con `restockLines` `[1]`
- **THEN** la variante suma 2 con un solo movimiento

#### Scenario: The event carries no personal data
- **WHEN** se publica `order.returned` de un pedido con dirección, ciudad, quien recibe, teléfono, nota y guía
- **THEN** el evento no trae ninguno de esos datos

#### Scenario: Delivered twice by the engine
- **WHEN** la entrega del evento se repite
- **THEN** el stock sube una sola vez

#### Scenario: Type or variant switched off
- **WHEN** el Gerente desactivó «Devolución de cliente» y la variante del pedido
- **THEN** el ingreso se registra igual, como «Ingreso»

#### Scenario: One of the two pairs was already taken out
- **WHEN** la línea 1 es de 2 pares, 1 ya está apartado en una devolución, y Atención cierra con `restockLines` `[1]`
- **THEN** `order.returned` lleva 1 unidad en esa línea y la variante suma 1

### Requirement: Staff see whether each returned pair is back in stock
La respuesta del personal de un pedido `RETURNED` SHALL llevar `restock`: por cada línea de `restockLines`, su `lineNo` y su `state`. `APPLIED` es que su ingreso ya se aplicó; `PENDING`, que todavía no; `FAILED`, que se rechazó, o que no hay ningún ingreso suyo 10 minutos después del cierre. En los demás pedidos MUST ser una lista vacía. Leerlo MUST NOT cambiar nada.

#### Scenario: Back in stock
- **WHEN** el ingreso de la línea 1 se aplicó
- **THEN** `restock` trae la línea 1 con `APPLIED`

#### Scenario: On its way
- **WHEN** pasaron 3 minutos del cierre y el ingreso de la línea 1 no existe todavía
- **THEN** su `state` es `PENDING`; a los 10 minutos, `FAILED`

#### Scenario: Rejected
- **WHEN** la cola rechazó el ingreso de la línea 2
- **THEN** su `state` es `FAILED`

### Requirement: Each order keeps its delivery history
`GET /orders/:id/history` SHALL responder a los tres roles, del más nuevo al más viejo, el pago y cada cambio de la entrega con `kind`, `at`, `by` (el nombre de la persona, o «Personal») y `detail`: cada paso, cada vuelta, los datos de entrega que cambiaron (solo su nombre), el problema, su solución, el cierre y cada cambio de una devolución. Lo que no cambia nada MUST NOT anotarse. MUST NOT copiar la dirección, la ciudad ni el teléfono guardados. Despacho recibe 404 si el pedido no está `PAID`.

#### Scenario: Mistake and correction
- **WHEN** Ana marca «preparado», Luis vuelve un paso y Ana lo marca otra vez
- **THEN** el historial trae las tres entradas con sus horas y nombres, además del pago

#### Scenario: Only the city changes
- **WHEN** Atención cambia «Cochabamba» por «Tarija» en un pedido de terminal
- **THEN** el historial suma una entrada que nombra `city`, sin ninguna de las dos ciudades

#### Scenario: Orders from before
- **WHEN** se pide el historial de un pedido entregado antes de este cambio
- **THEN** trae el pago, «preparado» y «entregado» con sus horas

#### Scenario: Deleted with its order
- **WHEN** el borrado por plazo elimina un pedido que nunca se pagó y que tuvo un cambio de modalidad
- **THEN** su historial se borra con él

#### Scenario: Refund registered and corrected
- **WHEN** Ana cierra un pedido de Bs 280,00, Luis registra la devolución en efectivo, la corrige y la registra por QR
- **THEN** el historial trae el cierre, la devolución abierta, el registro en efectivo, la corrección y el registro por QR, cada uno con su hora y su persona

#### Scenario: History of a cancelled order
- **WHEN** Atención pide el historial de un pedido `CANCELLED` con una devolución
- **THEN** trae la devolución abierta, aunque el pedido nunca estuvo `PAID`
