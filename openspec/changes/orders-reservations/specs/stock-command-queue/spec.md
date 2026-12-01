## MODIFIED Requirements

### Requirement: Commands follow an explicit state machine
Cada comando SHALL pasar solo del estado `PENDING` a `APPLIED` o a `REJECTED`, y cada resolución MUST ocurrir de forma atómica junto con su efecto (si queda APPLIED su efecto sobre el stock, el movimiento o la reserva ya ocurrió; si queda REJECTED el stock no cambió). Los estados `APPLIED` y `REJECTED` MUST ser finales e inmutables. Un `REJECTED` MUST llevar un motivo (por ejemplo `INSUFFICIENT_STOCK`). Un comando MUST aplicarse a lo sumo una vez.

#### Scenario: Applied command
- **WHEN** un comando de ingreso se procesa con éxito
- **THEN** su estado final es APPLIED y existe exactamente un movimiento asociado

#### Scenario: Applied reservation command
- **WHEN** un comando de reserva se procesa con éxito
- **THEN** su estado final es APPLIED, la reserva queda activa, las reservadas suben y no existe ningún movimiento asociado

#### Scenario: Rejected command
- **WHEN** una salida pide más unidades que las disponibles
- **THEN** su estado final es REJECTED con motivo INSUFFICIENT_STOCK y el stock no cambia

#### Scenario: Final states do not change
- **WHEN** se intenta reprocesar un comando APPLIED o REJECTED
- **THEN** el sistema no lo cambia ni genera otro movimiento

### Requirement: Failures are retried without double application
Si el procesamiento de un comando falla por un error transitorio, el sistema SHALL reintentarlo hasta un máximo de intentos sin aplicar el cambio dos veces. Agotados los intentos el comando MUST quedar `REJECTED` con motivo `PROCESSING_FAILED` y registrarse para revisión. Si es un comando de reserva o de venta de un par reservado, el sistema MUST además publicar en la misma transacción que no se aplicó, para que quien lo espera no quede sin respuesta.

#### Scenario: Transient failure
- **WHEN** el procesamiento se interrumpe a mitad de un comando (caída del proceso o de la conexión)
- **THEN** ni el stock ni el comando cambian, el comando sigue PENDING, se reintenta y el stock se aplica una sola vez

#### Scenario: Retries exhausted
- **WHEN** un comando falla en todos sus intentos
- **THEN** queda REJECTED con PROCESSING_FAILED y el stock no cambia

#### Scenario: Reservation retries exhausted
- **WHEN** un comando de reserva falla en todos sus intentos
- **THEN** queda REJECTED con PROCESSING_FAILED, la reserva queda rechazada y se publica el rechazo, de modo que el pedido que la espera sale de apartando

### Requirement: The outcome of a command can be consulted
El sistema SHALL permitir consultar un comando de movimiento por su id y devolver su estado, motivo de rechazo si lo hay, fechas de aceptación y resolución y el movimiento resultante. Un comando inexistente o de reserva MUST responder no encontrado.

#### Scenario: Poll until resolved
- **WHEN** el cliente consulta un comando PENDING y luego otra vez tras ser procesado
- **THEN** la primera respuesta indica PENDING y la segunda el estado final con su resultado

## ADDED Requirements

### Requirement: Reservation commands share the queue and its lanes
La cola SHALL aceptar además comandos de reservar, liberar, vencer y vender un par reservado, con el mismo carril por variante, el mismo orden de llegada, el mismo reclamo y los mismos reintentos que los comandos de movimiento. El estado de la cola MUST contarlos entre los pendientes.

#### Scenario: Mixed lane
- **WHEN** una variante recibe un ingreso, una reserva y una salida, en ese orden
- **THEN** se procesan uno a uno en ese orden y el estado de la cola los cuenta mientras están pendientes

#### Scenario: Only movements and sales write the history
- **WHEN** la cola aplica una reserva, una liberación, un vencimiento y la venta de un par reservado
- **THEN** solo la venta crea un movimiento en el historial de la variante

### Requirement: Reservation commands are idempotent by reservation
El sistema SHALL dar a cada comando de reserva una clave de idempotencia derivada de la reserva (y del vencimiento, en el caso de vencer), de modo que pedir dos veces lo mismo no cree un segundo comando. Un vencimiento movido por una prórroga o un congelamiento MUST poder encolarse de nuevo.

#### Scenario: Same reservation requested twice
- **WHEN** se pide dos veces reservar la misma reserva
- **THEN** existe un solo comando de reserva y el par se aparta una sola vez

### Requirement: Reservation commands stay internal
Los comandos de reserva MUST NOT poder crearse ni consultarse por las rutas de comandos de inventario: esas rutas solo aceptan y devuelven ingresos, salidas y ajustes. Una clave de idempotencia ya usada por un comando de reserva MUST responder conflicto.

#### Scenario: Query a reservation command by id
- **WHEN** el personal consulta por la ruta de comandos el id de un comando de reserva
- **THEN** el sistema responde no encontrado

#### Scenario: Staff key collides with a reservation key
- **WHEN** el panel envía una salida con una clave igual a la de un comando de reserva existente
- **THEN** el sistema responde conflicto y no crea el comando
