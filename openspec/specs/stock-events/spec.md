# stock-events Specification

## Purpose

Define los eventos de cambio de stock y sus entregas por suscriptor (guardadas en la misma transacción, con reintentos y revisión manual) para que otras partes del sistema puedan reaccionar a cada movimiento sin perder ni duplicar efectos. También define los hechos de reservas y de pedidos que viajan por el mismo motor, y que todos los suscriptores quedan registrados al arrancar, antes de aceptar peticiones.

## Requirements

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

### Requirement: Each event gets one delivery per subscriber
El sistema SHALL crear, en la misma transacción que guarda el evento, una entrega propia por cada suscriptor registrado en ese momento, con su estado, número de intentos, último error y fecha de ejecución. Un suscriptor registrado después MUST empezar desde su registro y no recibir los eventos anteriores. La falla de un suscriptor MUST NOT impedir ni retrasar la entrega a los demás.

#### Scenario: Two subscribers
- **WHEN** se aplica un comando y hay dos suscriptores registrados
- **THEN** se crean dos entregas y cada una se ejecuta por separado

#### Scenario: One subscriber fails
- **WHEN** la entrega de un suscriptor falla y la del otro no
- **THEN** la del otro queda ejecutada en la misma pasada

#### Scenario: Late subscriber
- **WHEN** se registra un suscriptor nuevo con eventos anteriores ya guardados
- **THEN** solo recibe los eventos posteriores a su registro

### Requirement: Failures are retried and then held for review
Si la entrega falla, el sistema SHALL aumentar el número de intentos, guardar el error y reintentarla con una espera creciente. Al llegar a 5 intentos MUST pasarla a «necesita revisión» y no procesarla más hasta que el Gerente la reintente.

#### Scenario: Recovers after two failures
- **WHEN** una entrega falla dos veces y la tercera sale bien
- **THEN** queda ejecutada con 3 intentos y el efecto se aplicó una sola vez

#### Scenario: Attempts exhausted
- **WHEN** una entrega falla 5 veces
- **THEN** queda en «necesita revisión» y las pasadas siguientes no la intentan

#### Scenario: Manual retry
- **WHEN** el Gerente reintenta una entrega en «necesita revisión» y el fallo ya no ocurre
- **THEN** se ejecuta y el efecto se aplica una sola vez

### Requirement: A duplicate or out-of-order delivery is harmless
El sistema MUST NOT volver a entregar una entrega ya ejecutada y SHALL entregar cada evento a cada suscriptor al menos una vez. Un suscriptor cuyo efecto no se confirme junto con la marca de ejecución MUST ser idempotente. Cada evento de cambio de stock SHALL llevar el estado resultante y su número de orden, y cada evento de reserva o de pedido sus identificadores. Un evento de reserva repetido o viejo MUST NOT cambiar el resultado del pedido, que concilia con el estado real.

#### Scenario: Redelivery
- **WHEN** una entrega ya ejecutada se vuelve a presentar al despachador
- **THEN** no se entrega de nuevo, el efecto no se aplica otra vez y queda marcada como duplicada

### Requirement: The dispatcher can be turned off
El sistema SHALL permitir apagar el despachador de eventos por configuración, igual que el procesador de la cola, sin perder ningún evento guardado.

#### Scenario: Dispatcher off
- **WHEN** el despachador está apagado y se aplican comandos
- **THEN** los eventos quedan guardados y se entregan cuando el despachador se enciende

### Requirement: Event deliveries are observable
El sistema SHALL informar al personal cuántas entregas están pendientes, cuántas necesitan revisión y la antigüedad de la más antigua pendiente, y MUST registrar el error de cada entrega fallida.

#### Scenario: Stuck delivery visible
- **WHEN** hay una entrega en «necesita revisión»
- **THEN** el estado de la cola la cuenta y el Gerente puede ver su último error por la API

### Requirement: Subscribers are registered before requests are accepted
El sistema SHALL registrar a todos los suscriptores de eventos al arrancar, antes de aceptar peticiones y también con el despachador apagado, para que ningún evento publicado después del arranque quede sin entrega para un suscriptor existente. Un suscriptor MUST ignorar sin error los tipos de evento que no maneja.

#### Scenario: First request after start
- **WHEN** la API arranca y la primera petición publica un evento
- **THEN** ese evento tiene una entrega por cada suscriptor declarado

#### Scenario: Dispatcher off at start
- **WHEN** la API arranca con el despachador apagado y se publica un evento
- **THEN** sus entregas quedan creadas, y la prueba las ejecuta después con una pasada del despachador

#### Scenario: Unknown event type is ignored
- **WHEN** el suscriptor de pedidos recibe una entrega de `stock.applied`
- **THEN** la entrega queda ejecutada sin error y ningún pedido cambia
