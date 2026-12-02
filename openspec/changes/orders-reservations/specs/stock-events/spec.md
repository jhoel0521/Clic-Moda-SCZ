## MODIFIED Requirements

### Requirement: Applying a command records an event in the same transaction
El sistema SHALL guardar un evento de cambio de stock en la misma transacción que aplica un comando con movimiento, de modo que existan los dos o ninguno. El evento MUST llevar la variante, el movimiento, el código del tipo, la clase, la variación, las unidades físicas y disponibles resultantes, la hora y un número de orden que crece dentro de una misma variante. MUST NOT llevar motivo, operador ni datos de personas.

#### Scenario: Applied command
- **WHEN** la cola aplica un ingreso de 12 unidades
- **THEN** existe exactamente un evento con la variante, el movimiento, +12 y el stock resultante

#### Scenario: Rejected command
- **WHEN** la cola rechaza un comando de movimiento por stock insuficiente
- **THEN** no se crea ningún evento de cambio de stock

#### Scenario: Rejected reservation
- **WHEN** la cola rechaza un `RESERVE` con `INSUFFICIENT_STOCK`
- **THEN** no se crea ningún evento de cambio de stock y sí se crea `reservation.rejected`

#### Scenario: Sale of a reserved pair
- **WHEN** la cola vende una reserva de 1 par
- **THEN** existe exactamente un `stock.applied` con −1 y la clase `WITHDRAW`, y además un `reservation.sold`

#### Scenario: Failure inside the transaction
- **WHEN** la transacción falla después de calcular el stock pero antes de confirmar
- **THEN** no queda ni movimiento ni evento ni cambio de stock

### Requirement: A duplicate or out-of-order delivery is harmless
El sistema MUST NOT volver a entregar una entrega ya ejecutada y SHALL entregar cada evento a cada suscriptor al menos una vez. Un suscriptor cuyo efecto no se confirme junto con la marca de ejecución MUST ser idempotente. Cada evento de cambio de stock SHALL llevar el estado resultante y su número de orden, y cada evento de reserva o de pedido sus identificadores. Un evento de reserva repetido o viejo MUST NOT cambiar el resultado del pedido, que concilia con el estado real.

#### Scenario: Redelivery
- **WHEN** una entrega ya ejecutada se vuelve a presentar al despachador
- **THEN** no se entrega de nuevo, el efecto no se aplica otra vez y queda marcada como duplicada

#### Scenario: Reservation fact delivered twice
- **WHEN** el suscriptor de pedidos recibe dos entregas del mismo `reservation.activated` de la única línea de un pedido `RESERVING`
- **THEN** se publica un solo `order.reserved` y `statusSince` del pedido no cambia con la segunda entrega

## ADDED Requirements

### Requirement: Subscribers are registered before requests are accepted
El sistema SHALL registrar a todos los suscriptores de eventos al arrancar, antes de aceptar peticiones y también con el despachador apagado, para que ningún evento publicado después del arranque quede sin entrega para un suscriptor existente. Un suscriptor MUST ignorar sin error los tipos de evento que no maneja.

#### Scenario: First request after start
- **WHEN** la API arranca y la primera petición publica un evento
- **THEN** ese evento tiene una entrega por cada suscriptor declarado

#### Scenario: Dispatcher off at start
- **WHEN** la API arranca con el despachador apagado y se publica un evento
- **THEN** sus entregas quedan creadas y se ejecutan cuando el despachador se enciende

#### Scenario: Unknown event type is ignored
- **WHEN** el suscriptor de pedidos recibe una entrega de `stock.applied`
- **THEN** la entrega queda ejecutada sin error y ningún pedido cambia
