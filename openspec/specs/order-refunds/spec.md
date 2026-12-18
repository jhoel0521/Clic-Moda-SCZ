# order-refunds Specification

## Purpose

Que el dinero de la clienta nunca quede en la tienda sin que alguien lo sepa: cada devolución dice cuánto se debe, por qué y cuándo se devolvió, siempre en dinero y nunca como saldo a favor.

## Requirements

### Requirement: Money is always given back as money
El sistema SHALL tratar toda devolución como dinero que vuelve a la clienta. MUST NOT guardar saldo, crédito ni nota a favor, ni ofrecerlos en ningún texto de la tienda o del panel. MUST NOT mover dinero: registra lo que una persona ya devolvió.

#### Scenario: No credit anywhere
- **WHEN** se recorren los textos de un pedido con devolución en la tienda y en el panel
- **THEN** ninguno ofrece dejar el dinero «a favor» ni para otra compra

### Requirement: A refund has its own state
Cada devolución SHALL tener su número dentro del pedido (`no`, desde 1), su motivo (`RETURN`, `UNUSED`, `PAIRS` o `EXTRA`), su monto y su estado: `DUE` («por devolver»), `DONE` («dinero devuelto») o `VOID` («no había nada que devolver»). Un pedido puede tener varias. Registrar, corregir o quitar una MUST NOT cambiar el estado del pedido.

#### Scenario: Paid order with a refund
- **WHEN** un pedido `PAID` y `DELIVERED` tiene una devolución `DUE` y se registra
- **THEN** la devolución queda `DONE` y el pedido sigue `PAID` y `DELIVERED`

#### Scenario: The database keeps the rule
- **WHEN** se intenta guardar con SQL, cada vez por separado: un monto de 0; un motivo, un estado o un medio que no existe; una `DONE` sin monto devuelto, sin medio, sin persona, sin hora o sin `key`; una `DONE` que devuelve más que su monto; una `VOID` con la nota en blanco o nula; una `EXTRA` sin nota; una `DUE` con hora de devolución; una `PAIRS` sin quién la abrió
- **THEN** la base las rechaza todas

### Requirement: Closing with a return leaves the money due
Cerrar con devolución SHALL abrir, en la misma transacción, una devolución `RETURN` en `DUE` por el precio de los pares que todavía iban en el pedido, sin los que ya se apartaron con otra devolución.

#### Scenario: Closed order
- **WHEN** Atención cierra con devolución un pedido `PAID` de Bs 280,00
- **THEN** el pedido tiene una devolución `RETURN` `DUE` de 28000, abierta por Atención a la hora del cierre

#### Scenario: One pair was already taken out
- **WHEN** un pedido de dos pares, de Bs 280,00 y Bs 200,00, ya tiene una devolución por el segundo y se cierra
- **THEN** la devolución del cierre es de 28000

#### Scenario: Closed twice the same way
- **WHEN** llega otra vez el mismo cierre
- **THEN** el pedido sigue con una sola devolución `RETURN`

### Requirement: A payment on a closed order is due back
Cuando un pedido queda `CANCELLED` con el pago anotado, o alguien confirma un pago de uno `CANCELLED` o `REJECTED`, el sistema SHALL abrir una devolución `UNUSED` en `DUE` por el total. Un pedido MUST NOT tener más de una `UNUSED`: si ya tiene una `DUE` o `DONE`, confirmar no abre otra ni el caso; si está `VOID`, abre el caso `PAYMENT_ON_CLOSED_ORDER` sin otra devolución.

#### Scenario: Cancelled after a late payment
- **WHEN** un pedido `EXPIRED` con `LATE_PAYMENT_NO_STOCK` de Bs 280,00 se cancela
- **THEN** queda `CANCELLED` con una devolución `UNUSED` `DUE` de 28000, a nombre de quien lo canceló

#### Scenario: Cancelled without a payment
- **WHEN** se cancela un pedido `RESERVED` sin pago anotado
- **THEN** no tiene ninguna devolución

#### Scenario: Payment of a rejected order
- **WHEN** Atención confirma el pago de un pedido `REJECTED`, y lo intenta otra vez
- **THEN** las dos reciben 409 `ORDER_TRANSITION_CONFLICT` como hoy, y el pedido tiene una sola devolución `UNUSED` `DUE`

#### Scenario: Expired order that can still be revived
- **WHEN** un pedido queda `EXPIRED` con el pago anotado
- **THEN** no tiene devolución: si el par se libera se puede confirmar otra vez, y si no, se cancela

#### Scenario: Payment confirmed again after the refund
- **WHEN** la devolución `UNUSED` de un pedido `CANCELLED` está `DONE` y Atención confirma otra vez su pago
- **THEN** recibe 409 `ORDER_TRANSITION_CONFLICT`, y el pedido sigue con una sola `UNUSED`, `DONE`, y sin motivo de atención

#### Scenario: Payment confirmed after the refund was removed
- **WHEN** la `UNUSED` de un pedido `CANCELLED` está `VOID` y Atención confirma un pago
- **THEN** recibe 409, no se abre otra devolución y el pedido queda con `PAYMENT_ON_CLOSED_ORDER`, para que alguien corrija la quitada

### Requirement: A pair can be given back without closing the order
`POST /orders/:id/refunds` con `kind` `PAIRS` y `lines` (`lineNo`, `units` y `restock`) SHALL abrir una devolución `DUE` por el precio de esos pares en un pedido `PAID` por preparar, listo o entregado. En uno `SENT` o `RETURNED` MUST responder 409 `ORDER_TRANSITION_CONFLICT`. Pedir más pares de los que quedan en una línea MUST dar 422 en `lines`.

#### Scenario: Paid two, one goes out
- **WHEN** Atención aparta la línea 2, de Bs 200,00, de un pedido de dos pares por preparar, porque el par no aparece
- **THEN** hay una devolución `PAIRS` `DUE` de 20000, el pedido sigue por preparar con un par y el stock no cambia

#### Scenario: One of two equal pairs
- **WHEN** la línea 1 es de 2 pares iguales de Bs 150,00 y se aparta 1
- **THEN** la devolución es de 15000 y queda 1 par en la línea

#### Scenario: Returned after delivery
- **WHEN** la clienta devuelve el único par de un pedido `DELIVERED` y Atención lo aparta
- **THEN** el pedido sigue `DELIVERED` con una devolución `PAIRS` `DUE` por su precio

#### Scenario: On the road
- **WHEN** Atención aparta un par de un pedido `SENT`
- **THEN** recibe 409 `ORDER_TRANSITION_CONFLICT` y nada cambia

#### Scenario: Same pair twice
- **WHEN** el único par de la línea 1 ya está en una devolución y llega otra por la línea 1
- **THEN** recibe 422 en `lines`

#### Scenario: Invalid pairs
- **WHEN** llega `lines` vacía, con una línea que no existe, repetida, o con 0 unidades
- **THEN** recibe 422 en `lines` y nada cambia

### Requirement: An undelivered order keeps at least one pair
Apartar pares antes de la entrega SHALL dejar al menos uno en el pedido; si no queda ninguno, MUST responder 422 en `lines`, porque eso se hace cerrando con devolución. Si el pedido estaba `PREPARED`, MUST volver a `PENDING`, para que el almacén saque el par del paquete.

#### Scenario: Nothing left to send
- **WHEN** Atención aparta los dos pares de un pedido por preparar de dos pares
- **THEN** recibe 422 en `lines` y nada cambia

#### Scenario: The package was already closed
- **WHEN** Atención aparta un par de un pedido de dos pares `PREPARED`
- **THEN** el pedido vuelve a `PENDING` sin hora de preparado, y el historial trae la devolución y la vuelta

#### Scenario: With an open problem
- **WHEN** un pedido de dos pares tiene abierto el problema `PAIR_MISSING` y se aparta el que no aparece
- **THEN** la devolución se abre y el problema sigue abierto hasta que alguien lo resuelve

### Requirement: Money can be given back for another reason
`POST /orders/:id/refunds` con `kind` `EXTRA`, `amountCents` y `note` SHALL abrir una devolución `DUE` por ese monto en un pedido `PAID` en cualquier paso, o en uno `CANCELLED` o `REJECTED` con el pago anotado, sin tocar sus pares. El monto MUST ir de 1 a 2.000.000 centavos y la nota es obligatoria, de 1 a 300 caracteres; si no, 422 en su campo.

#### Scenario: Paid twice
- **WHEN** Atención abre `EXTRA` de 28000 con «Pagó dos veces» en un pedido `DELIVERED` de Bs 280,00
- **THEN** hay una devolución `EXTRA` `DUE` de 28000 y el pedido conserva sus pares

#### Scenario: Missing data
- **WHEN** llega `EXTRA` sin nota y con monto 0
- **THEN** recibe 422 en `note` y en `amountCents`

#### Scenario: Not paid yet
- **WHEN** Atención abre una devolución en un pedido `RESERVED`
- **THEN** recibe 409 `ORDER_TRANSITION_CONFLICT`

#### Scenario: Second payment on a cancelled order
- **WHEN** la `UNUSED` de un pedido `CANCELLED` de Bs 280,00 está `DONE` y Atención abre `EXTRA` de 28000 con «Pagó otra vez»
- **THEN** hay una devolución `EXTRA` `DUE` de 28000 y la `UNUSED` sigue `DONE`

#### Scenario: Rest of a refund sent in two parts
- **WHEN** Atención abre `EXTRA` de 13000 con «Resto de la devolución 1» y después registra 15000 de la devolución 1, de 28000, con la nota «Primera parte»
- **THEN** la primera queda `DONE` con 15000 y hay una `EXTRA` `DUE` de 13000

#### Scenario: Closed order without a payment
- **WHEN** Atención abre `EXTRA` en un pedido `CANCELLED` sin pago anotado
- **THEN** recibe 409 `ORDER_TRANSITION_CONFLICT`

### Requirement: Opening a refund twice leaves one
Abrir una devolución SHALL llevar `no`: el mayor número del pedido más 1, contando las `VOID`, fijado al abrir la ventana y repetido en cada reintento. Si ya existe con ese número, los mismos datos y la misma persona, MUST responder 200 sin cambios y con su estado actual, aunque sea `VOID`; con otros datos u otra persona, o si se salta un número, 409 `ORDER_REFUND_CONFLICT`.

#### Scenario: The answer was lost
- **WHEN** Atención aparta 1 par de una línea de 3, no le llega la respuesta y repite la misma petición
- **THEN** las dos reciben 200 y hay una sola devolución por 1 par

#### Scenario: Two people at once
- **WHEN** Atención y el Gerente abren a la vez la devolución número 1 del mismo pedido
- **THEN** una recibe 200 y la otra 409 `ORDER_REFUND_CONFLICT`, y hay una sola

#### Scenario: Retry after it was voided
- **WHEN** Atención abre la `PAIRS` número 1, no le llega la respuesta, el Gerente la quita y Atención repite la misma petición
- **THEN** recibe 200 con la devolución `VOID` y no se abre otra

### Requirement: A refund is registered once the money was sent
`POST /orders/:id/refunds/:no/done` con `amountCents` (de 1 al monto de la devolución), `method` (`QR`, `TRANSFER` o `CASH`), `note` y `key` SHALL pasar una devolución `DUE` a `DONE` con lo devuelto, el medio, la persona y la hora. Si devuelve menos que el monto, la nota MUST ser obligatoria. Un dato inválido da 422 en su campo; un número que no existe, 404 `ORDER_REFUND_NOT_FOUND`.

#### Scenario: Whole amount by QR
- **WHEN** Atención registra 28000 por `QR` en una devolución de 28000
- **THEN** queda `DONE` con 28000, `QR`, su id y la hora

#### Scenario: She had paid less
- **WHEN** en el chat se acordó una rebaja, ella pagó Bs 250,00 de un pedido de Bs 280,00, y Atención registra 25000 con la nota «Pagó 250 por la rebaja»
- **THEN** queda `DONE` con 25000 y no queda nada por devolver

#### Scenario: Less without a reason
- **WHEN** Atención registra 25000 de 28000 sin nota
- **THEN** recibe 422 en `note` y sigue `DUE`

#### Scenario: More than due
- **WHEN** Atención registra 30000 de 28000
- **THEN** recibe 422 en `amountCents` y sigue `DUE`

### Requirement: Two people never register the same refund unnoticed
Registrar SHALL llevar `key`, un uuid que la ventana crea al abrirse y repite en cada reintento. Sobre una `DONE` con esa `key` MUST responder 200 sin cambios; con otra, 409 `ORDER_REFUND_CONFLICT` aunque sea la misma persona, porque pudo devolver el dinero otra vez. Sobre una `DUE` cuya última `key` es esa, porque alguien corrigió ese registro, también 409. Una `VOID` MUST dar 409.

#### Scenario: Retry by the same person
- **WHEN** Atención registra una devolución, no le llega la respuesta y repite la misma petición, con su `key`
- **THEN** recibe 200 y el historial tiene un solo registro

#### Scenario: Both gave the money back
- **WHEN** Atención y el Gerente registran a la vez la misma devolución, con el mismo monto y medio
- **THEN** una recibe 200 y la otra 409 `ORDER_REFUND_CONFLICT`

#### Scenario: Same account on two phones
- **WHEN** dos teléfonos con la misma cuenta registran la misma devolución, cada uno con su `key`, con el mismo monto y medio
- **THEN** uno recibe 200 y el otro 409 `ORDER_REFUND_CONFLICT`

#### Scenario: Retry after a correction
- **WHEN** Ana registra por QR y no le llega la respuesta, Luis la corrige, y Ana repite la misma petición con su `key`
- **THEN** Ana recibe 409 `ORDER_REFUND_CONFLICT` y la devolución sigue `DUE`

#### Scenario: Already removed
- **WHEN** Atención registra una devolución que está `VOID`
- **THEN** recibe 409 `ORDER_REFUND_CONFLICT` y sigue `VOID`

### Requirement: A wrong registration goes back to due
`POST /orders/:id/refunds/:no/reopen` con `at`, la hora del registro (`doneAt`) o de la quita (`voidedAt`) que se vio, SHALL volver a `DUE` una devolución `DONE` o `VOID`, borrando lo registrado o la quita salvo su `key`. Una ya `DUE` MUST responder 200 sin cambios, sin mirar `at`; con otra hora, 409 `ORDER_REFUND_CONFLICT`; sin `at` válida, 422 en `at`. Una `PAIRS` en `VOID` MUST NOT volver: se abre otra.

#### Scenario: Wrong method
- **WHEN** Atención registró `CASH` por error, la corrige y la registra con `QR`
- **THEN** queda `DONE` con `QR` y el historial trae los dos registros y la corrección

#### Scenario: Late correction
- **WHEN** Atención corrige con la hora de un registro que el Gerente ya corrigió y volvió a hacer
- **THEN** recibe 409 `ORDER_REFUND_CONFLICT` y queda el registro del Gerente

#### Scenario: Already due
- **WHEN** Atención corrige una devolución, no le llega la respuesta y repite la misma petición
- **THEN** las dos reciben 200, la devolución está `DUE` y el historial tiene una sola corrección

#### Scenario: Removed by mistake
- **WHEN** Atención quitó por error una devolución `UNUSED` y la corrige con la hora de la quita
- **THEN** vuelve a `DUE`, sin la nota de la quita

#### Scenario: Removed pair refund
- **WHEN** Atención corrige una devolución `PAIRS` que está `VOID`
- **THEN** recibe 409 `ORDER_REFUND_CONFLICT`: el par se aparta otra vez con una devolución nueva

### Requirement: A refund without money to give back is voided
`POST /orders/:id/refunds/:no/void` con `note` obligatoria y `key` SHALL pasar una devolución `DUE` a `VOID`. Ya `VOID` MUST responder 200 sin cambios; una `DONE`, o una `DUE` cuya última `key` es esa, 409 `ORDER_REFUND_CONFLICT`. Una `VOID` no cuenta como dinero por devolver.

#### Scenario: The money never arrived
- **WHEN** se confirmó por error el pago de otro pedido, se cerró con devolución y Atención la quita con «El pago era de otro pedido»
- **THEN** queda `VOID` con la nota, la persona y la hora, y el pedido sigue `RETURNED`

#### Scenario: Without a reason
- **WHEN** Atención la quita sin nota
- **THEN** recibe 422 en `note` y sigue `DUE`

#### Scenario: Already given back
- **WHEN** Atención quita una devolución `DONE`
- **THEN** recibe 409 `ORDER_REFUND_CONFLICT`: primero se corrige

#### Scenario: Removal retried after a correction
- **WHEN** Ana la quita y no le llega la respuesta, Luis la corrige, y Ana repite la misma petición con su `key`
- **THEN** Ana recibe 409 `ORDER_REFUND_CONFLICT` y la devolución sigue `DUE`

### Requirement: Voiding a pair refund gives the pair back to the order
Quitar una devolución `PAIRS` SHALL devolver sus pares al pedido. Una abierta antes de la entrega solo se quita con el pedido `PENDING` o `PREPARED`, que MUST quedar `PENDING`; una abierta después, mientras siga `DELIVERED`. En otro paso MUST responder 409 `ORDER_TRANSITION_CONFLICT`: el pedido salió sin ese par y hay que devolver su dinero. Los pares que ya volvieron a la venta MUST NOT descontarse solos.

#### Scenario: The missing pair appeared
- **WHEN** aparece el par apartado de un pedido `PREPARED` con el otro par, y Atención quita la devolución
- **THEN** el pedido vuelve a `PENDING` con los dos pares

#### Scenario: The order left without it
- **WHEN** Atención quita la devolución de un par apartado antes y el pedido ya está `SENT`
- **THEN** recibe 409 `ORDER_TRANSITION_CONFLICT` y sigue `DUE`

#### Scenario: Marked on the wrong delivered order
- **WHEN** Atención apartó por error un par de un pedido `DELIVERED` y lo quita
- **THEN** la devolución queda `VOID` y el pedido `DELIVERED` conserva su par

### Requirement: Given-back pairs return to stock once
Abrir una devolución `PAIRS` con líneas de `restock` verdadero SHALL publicar `order.pairs_returned` en la misma transacción, con los campos comunes del pedido, `refundNo`, quién la abrió y esas líneas con su variante y unidades, sin datos personales. El inventario MUST convertir cada una en un ingreso «Devolución de cliente», una sola vez aunque la entrega se repita, también si la variante está desactivada. Sin líneas de `restock`, MUST NOT publicarse.

#### Scenario: Good pair back on sale
- **WHEN** Atención aparta con `restock` un par de un pedido `DELIVERED`
- **THEN** su variante suma 1 con un movimiento «Devolución de cliente» y el motivo «Devolución pedido N»

#### Scenario: Two refunds of one line
- **WHEN** de una línea de 2 pares se devuelve 1 con `restock` y después el otro, también con `restock`
- **THEN** la variante suma 2, con dos movimientos

#### Scenario: Delivered twice by the engine
- **WHEN** la entrega del evento se repite
- **THEN** el stock sube una sola vez

#### Scenario: Damaged pair
- **WHEN** Atención aparta un par con `restock` falso
- **THEN** el stock no cambia y no se publica el evento

### Requirement: Staff responses carry the refunds
Las respuestas del personal de un pedido SHALL llevar `refunds`, todas en orden de `no`, con su motivo, estado, monto, notas, lo devuelto, el medio, las horas y personas, y sus líneas con `lineNo`, `units`, `restock` y, si vuelven a la venta, su `state` (`APPLIED`, `PENDING` o `FAILED`, con las mismas reglas que un cierre). Cada línea del pedido MUST llevar `outUnits`, sus pares apartados en devoluciones que no son `VOID`.

#### Scenario: Staff reads an order with two refunds
- **WHEN** Despacho consulta un pedido `PAID` de dos líneas con la 2 apartada y una `EXTRA` ya devuelta
- **THEN** recibe las dos devoluciones, `outUnits` 1 en la línea 2 y 0 en la 1

#### Scenario: The pair entered the stock
- **WHEN** el ingreso de una línea devuelta con `restock` se aplicó
- **THEN** esa línea trae `state` `APPLIED`

### Requirement: Refund notes never leave the staff routes
Las notas, el medio y el motivo de una devolución, y quién la registró, la corrigió o la quitó, MUST NOT aparecer en una respuesta pública, en lo que ve el agente de ventas ni en un evento. De personas, `order.pairs_returned` lleva solo los campos comunes del pedido y quién abrió la devolución.

#### Scenario: Public answers and events
- **WHEN** se recorren `GET /public/orders/:id`, la consulta del agente y los eventos de un pedido con una devolución `EXTRA` con nota y registrada por `CASH`
- **THEN** ninguno trae la nota, `EXTRA` ni `CASH`, la consulta del agente no trae `refunds`, y ningún evento trae quién registró, corrigió o quitó la devolución

### Requirement: Orders closed before this change owe their money
Al aplicar la migración, todo pedido `CANCELLED` o `REJECTED` con el caso `CANCELLED_WITH_PAYMENT` o `PAYMENT_ON_CLOSED_ORDER`, o con `SALE_AFTER_CLOSE` y el pago anotado, SHALL quedar con una devolución `UNUSED` `DUE` por su total, para que una persona la registre o la quite. Un `RETURNED` no recibe ninguna: nacen con `dispatch-board`, que sale junto con este cambio. Deshacer la migración MUST NOT perder pedidos.

#### Scenario: Orders from before
- **WHEN** se aplica la migración sobre un pedido `CANCELLED_WITH_PAYMENT`, uno `CANCELLED` con `SALE_AFTER_CLOSE` y el pago anotado, uno `CANCELLED` sin pago y uno `RETURNED`
- **THEN** los dos primeros tienen una devolución `UNUSED` `DUE` por su total y los otros dos ninguna

#### Scenario: Up again after going back
- **WHEN** se registra la `UNUSED` de un pedido `CANCELLED_WITH_PAYMENT`, se deshace la migración y se aplica otra vez
- **THEN** el pedido sigue ahí, sin motivo de atención y sin una devolución nueva
