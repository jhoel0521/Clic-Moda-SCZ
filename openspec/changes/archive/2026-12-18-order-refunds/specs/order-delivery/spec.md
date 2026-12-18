# Spec Delta

## MODIFIED Requirements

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
