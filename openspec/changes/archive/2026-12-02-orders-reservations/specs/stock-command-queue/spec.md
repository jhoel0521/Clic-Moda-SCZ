# Spec Delta

## MODIFIED Requirements

### Requirement: Stock changes are accepted as queued commands
El sistema SHALL recibir todo cambio de stock pedido por las rutas de inventario (ingreso, salida, ajuste) como un comando que se guarda de forma duradera antes de responder, y MUST responder `202 Accepted` con el identificador del comando y su estado `PENDING`, sin modificar el stock en ese momento. Un comando aceptado MUST sobrevivir a un reinicio del sistema.

#### Scenario: Command accepted
- **WHEN** Despacho envía un ingreso válido
- **THEN** el sistema responde 202 con el id del comando en estado PENDING y el stock aún no cambia

#### Scenario: Restart does not lose commands
- **WHEN** el sistema se reinicia con comandos PENDING
- **THEN** esos comandos se procesan después del reinicio, sin perderse ni duplicarse

#### Scenario: Invalid command is not queued
- **WHEN** se envía un comando con formato inválido, en tres pruebas: con cantidad cero, sin motivo y con una variante inexistente
- **THEN** el de cantidad cero y el que no tiene motivo se rechazan de inmediato como inválidos, el de la variante inexistente como no encontrado, y ninguno crea un comando

### Requirement: Commands follow an explicit state machine
Cada comando SHALL pasar solo del estado `PENDING` a `APPLIED` o a `REJECTED`, y cada resolución MUST ocurrir de forma atómica junto con su efecto (si queda APPLIED, su efecto ya ocurrió: stock y movimiento, o la reserva según su tipo; si queda REJECTED, el stock no cambió). Los estados `APPLIED` y `REJECTED` MUST ser finales e inmutables. Un `REJECTED` MUST llevar un motivo (por ejemplo `INSUFFICIENT_STOCK`). Un comando MUST aplicarse a lo sumo una vez.

#### Scenario: Applied command
- **WHEN** un comando de ingreso se procesa con éxito
- **THEN** su estado final es APPLIED y existe exactamente un movimiento asociado

#### Scenario: Applied reservation command
- **WHEN** un comando `RESERVE` se procesa con éxito
- **THEN** su estado final es APPLIED, la reserva queda `ACTIVE`, las reservadas suben y no existe ningún movimiento asociado

#### Scenario: Rejected command
- **WHEN** una salida pide más unidades que las disponibles
- **THEN** su estado final es REJECTED con motivo INSUFFICIENT_STOCK y el stock no cambia

#### Scenario: Final states do not change
- **WHEN** se intenta reprocesar un comando APPLIED o REJECTED
- **THEN** el sistema no lo cambia ni genera otro movimiento

### Requirement: Failures are retried without double application
Si el procesamiento de un comando falla por un error transitorio, el sistema SHALL reintentarlo hasta un máximo de intentos sin aplicar el cambio dos veces. Agotados los intentos el comando MUST quedar `REJECTED` con motivo `PROCESSING_FAILED` y registrarse para revisión. Un `RESERVE` o un `SELL` agotado MUST además registrarse en su reserva y avisar como dice «An exhausted reservation is recorded once» (`stock-reservations`). Un `RELEASE` o un `EXPIRE` agotado no publica nada.

#### Scenario: Transient failure
- **WHEN** el procesamiento se interrumpe a mitad de un comando (caída del proceso o de la conexión)
- **THEN** ni el stock ni el comando cambian, el comando sigue PENDING, se reintenta y el stock se aplica una sola vez

#### Scenario: Retries exhausted
- **WHEN** un comando falla en todos sus intentos
- **THEN** queda REJECTED con PROCESSING_FAILED y el stock no cambia

#### Scenario: Reservation retries exhausted
- **WHEN** un comando `RESERVE` falla en todos sus intentos (con un decisor de prueba que siempre falla)
- **THEN** queda REJECTED con PROCESSING_FAILED, la reserva queda `REJECTED` y se publica `reservation.rejected` con ese motivo, de modo que el pedido que la espera sale de `RESERVING`

#### Scenario: Sale retries exhausted
- **WHEN** un comando `SELL` falla en todos sus intentos (con un decisor de prueba que siempre falla)
- **THEN** queda REJECTED con PROCESSING_FAILED, el stock no cambia, la reserva queda marcada con la venta fallida y se publica `reservation.sale_rejected` con ese motivo, de modo que el pedido, al conciliar, sale de `CONFIRMING`

### Requirement: Commands are idempotent
El cliente SHALL poder enviar una clave de idempotencia con cada comando de movimiento. Si llega otro comando de movimiento con la misma clave, el sistema MUST devolver el comando original sin crear uno nuevo ni aplicar el cambio dos veces. Dos comandos con la misma clave y contenido distinto MUST rechazarse como conflicto. Un comando de reserva con una clave que ya existe MUST NOT crear nada, sin comparar su contenido (ver «Reservation commands are idempotent by reservation»).

#### Scenario: Retry after a timeout
- **WHEN** el cliente repite un comando con la misma clave de idempotencia
- **THEN** recibe el mismo id y estado que el primero y el stock no se aplica dos veces

#### Scenario: Same key, different content
- **WHEN** se reutiliza una clave con otra cantidad o variante
- **THEN** el sistema responde conflicto

### Requirement: The outcome of a command can be consulted
El sistema SHALL permitir consultar un comando de movimiento por su id y devolver su estado, motivo de rechazo si lo hay, fechas de aceptación y resolución y el movimiento resultante. Un comando inexistente o de reserva MUST responder no encontrado.

#### Scenario: Poll until resolved
- **WHEN** el cliente consulta un comando PENDING y luego otra vez tras ser procesado
- **THEN** la primera respuesta indica PENDING y la segunda el estado final con su resultado

### Requirement: A command carries a movement type
El sistema SHALL aceptar en cada comando de movimiento recibido por las rutas de inventario el código de un tipo de movimiento activo cuya clase coincida con la del comando. Sin código MUST usar el tipo de sistema de la clase. Un código desconocido, inactivo o de otra clase MUST rechazarse de inmediato, sin crear el comando. Los comandos de reserva no llevan tipo, salvo `SELL`, que lleva siempre `SALE`.

#### Scenario: Command with a type
- **WHEN** Despacho envía una salida con el tipo "Venta"
- **THEN** el sistema responde 202 y el comando queda guardado con ese código

#### Scenario: Command without a type
- **WHEN** se envía una salida sin código de tipo
- **THEN** el comando se acepta con el tipo de sistema `WITHDRAW`

#### Scenario: Type of another class
- **WHEN** se envía un ingreso con el tipo "Merma o daño", que es una salida
- **THEN** el sistema lo rechaza como inválido y no crea ningún comando

#### Scenario: Reservation commands and the type
- **WHEN** el sistema encola un `RESERVE` y, al confirmar un pago, un `SELL`
- **THEN** el `RESERVE` queda sin código de tipo y el `SELL` queda con el código `SALE`

## ADDED Requirements

### Requirement: Reservation commands share the queue and its lanes
La cola SHALL aceptar además los comandos `RESERVE`, `RELEASE`, `EXPIRE` y `SELL`, que encola el propio sistema y se guardan de forma duradera, con el mismo carril por variante, el mismo orden de llegada, el mismo reclamo y los mismos reintentos que los comandos de movimiento. El estado de la cola MUST contarlos entre los pendientes. De ellos, solo `SELL` MUST crear un movimiento en el historial.

#### Scenario: Reservation command enqueued by the system
- **WHEN** se crea un pedido de 1 par y se entrega su `order.placed` al suscriptor de inventario
- **THEN** existe un comando `RESERVE` en estado PENDING para la variante del par, sin que nadie haya llamado a una ruta de inventario

#### Scenario: Mixed lane
- **WHEN** una variante recibe un ingreso, un `RESERVE` y una salida, en ese orden
- **THEN** se procesan uno a uno en ese orden y el estado de la cola los cuenta mientras están pendientes

#### Scenario: Only movements and sales write the history
- **WHEN** la cola aplica un `RESERVE`, un `RELEASE`, un `EXPIRE` y un `SELL`
- **THEN** solo el `SELL` crea un movimiento en el historial de la variante

### Requirement: The queue status reports retained reservations
El estado de la cola (`GET /inventory/queue`) SHALL incluir `overdueReservations`: las reservas `ACTIVE` o `FROZEN` vencidas hace 60 s o más y las `ACTIVE` o `FROZEN` cuyo `RELEASE` quedó `REJECTED` con `PROCESSING_FAILED`. Lo ve todo el personal que ya consulta el estado de la cola: Gerente, Despacho y Atención.

#### Scenario: Overdue reservation in the status
- **WHEN** una reserva `ACTIVE` lleva 60 s vencida sin procesar (con un reloj inyectado y el barrido apagado) y Gerente, Despacho y Atención consultan `GET /inventory/queue`
- **THEN** las tres respuestas traen `overdueReservations` igual a 1

### Requirement: Reservation commands are idempotent by reservation
El sistema SHALL dar a cada comando de reserva una clave de idempotencia derivada de la reserva: `RESERVE:<reserva>`, `RELEASE:<reserva>`, `SELL:<reserva>` y `EXPIRE:<reserva>:<vencimiento en epoch ms>`, más `:<n>` desde la generación 1. Pedir dos veces lo mismo MUST NOT crear un segundo comando, y una clave que ya existe no se compara con su contenido. Un vencimiento movido por el congelamiento MUST poder encolarse de nuevo, aunque el vencimiento original ya tuviera un `EXPIRE`.

#### Scenario: Same reservation requested twice
- **WHEN** se pide dos veces reservar la misma reserva
- **THEN** existe un solo `RESERVE` y el par se aparta una sola vez

#### Scenario: Reservation key repeated with other content
- **WHEN** ya existe el `RESERVE` de una reserva y se encola otro `RESERVE` con la misma clave y otras unidades (con un repositorio de prueba)
- **THEN** no se crea ningún comando, no se responde conflicto y el `RESERVE` original sigue igual

#### Scenario: Key shapes
- **WHEN** se encolan un `RESERVE`, un `RELEASE`, un `SELL` y las generaciones 0 y 1 de un `EXPIRE` de una reserva que vence en el epoch 1767225600000
- **THEN** sus claves son `RESERVE:<id>`, `RELEASE:<id>`, `SELL:<id>`, `EXPIRE:<id>:1767225600000` y `EXPIRE:<id>:1767225600000:1`

#### Scenario: Expiry after freezing
- **WHEN** con dos relojes inyectados, el del barrido un segundo por delante del de la confirmación, el barrido encola el `EXPIRE` del vencimiento original de una reserva `ACTIVE` justo al vencer, y antes de que la cola lo procese la confirmación de pago la congela con su hora; después la cola procesa ese `EXPIRE` y, al terminar el congelamiento, corre el barrido
- **THEN** el primer `EXPIRE` queda `REJECTED` con `NOT_DUE`, y existe un segundo `EXPIRE` para esa reserva, de generación 0 y con una clave distinta, que la deja `EXPIRED`

### Requirement: Reservation commands stay internal
Los comandos de reserva MUST NOT poder crearse ni consultarse por las rutas de comandos de inventario: esas rutas solo aceptan y devuelven ingresos, salidas y ajustes. Una clave de idempotencia ya usada por un comando de reserva MUST responder conflicto.

#### Scenario: Query a reservation command by id
- **WHEN** el personal consulta por la ruta de comandos el id de un comando de reserva
- **THEN** el sistema responde no encontrado

#### Scenario: Staff key collides with a reservation key
- **WHEN** el panel envía una salida con una clave igual a la de un comando de reserva existente
- **THEN** el sistema responde conflicto y no crea el comando
