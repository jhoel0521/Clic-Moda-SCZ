# Spec Delta

## ADDED Requirements

### Requirement: The sales of an order being cancelled are blocked
Al cancelar un pedido cuya venta no se aplicó, inventario SHALL registrar para cada reserva `FROZEN` indicada un `SELL` ya `REJECTED` con `NOT_APPLICABLE` y su clave `SELL:<reserva>`, todos en una transacción. Si alguna clave ya existe `PENDING`, MUST NOT registrar ninguno y responde que la venta sigue en curso. Una clave que ya existe `APPLIED` o `REJECTED` no cambia. Un `SELL` posterior de esas reservas no crea ningún comando.

#### Scenario: Sales blocked
- **WHEN** se bloquean las ventas de un titular con una reserva `FROZEN` sin `SELL` y otra cuyo `SELL` quedó `REJECTED` con `PROCESSING_FAILED`, y después se encola el `SELL` de la primera
- **THEN** se informa que se bloquearon, la primera tiene un solo `SELL`, `REJECTED` con `NOT_APPLICABLE`, el de la segunda no cambia, y el stock no cambia

#### Scenario: A sale still in the queue
- **WHEN** se bloquean las ventas de un titular con dos reservas `FROZEN`, la segunda con su `SELL` `PENDING`
- **THEN** se informa que la venta sigue en curso y no se crea ningún comando

### Requirement: An exhausted release can be reopened
Cuando el pedido vuelve a pedir la liberación de una reserva viva, inventario SHALL encolar su `RELEASE:<reserva>` si no existe y, si existe `REJECTED` con `PROCESSING_FAILED`, MUST volverlo a `PENDING` con 0 intentos y sin motivo. Un `RELEASE` `PENDING` o `APPLIED` no cambia.

#### Scenario: Exhausted release reopened
- **WHEN** el `RELEASE` de una reserva `FROZEN` quedó `REJECTED` con `PROCESSING_FAILED` y el pedido vuelve a pedir su liberación
- **THEN** ese mismo comando queda `PENDING` con 0 intentos, la cola lo aplica y la reserva queda `RELEASED`

#### Scenario: Release requested again
- **WHEN** el pedido pide dos veces la liberación de una reserva `FROZEN` sin `RELEASE`
- **THEN** existe un solo `RELEASE` para ella

## MODIFIED Requirements

### Requirement: Failures are retried without double application
Si el procesamiento de un comando falla por un error transitorio, el sistema SHALL reintentarlo sin aplicar el cambio dos veces: 5 intentos, o 12 para `SELL` y `RELEASE` (espera creciente con tope de 5 minutos). Agotados, el comando MUST quedar `REJECTED` con `PROCESSING_FAILED` y registrarse para revisión. Un `RESERVE` o `SELL` agotado MUST registrarse en su reserva y avisar como dice «An exhausted reservation is recorded once». Un `RELEASE` o `EXPIRE` agotado no publica nada.

#### Scenario: Transient failure
- **WHEN** el procesamiento se interrumpe a mitad de un comando (caída del proceso o de la conexión)
- **THEN** ni el stock ni el comando cambian, el comando sigue PENDING, se reintenta y el stock se aplica una sola vez

#### Scenario: Retries exhausted
- **WHEN** un comando `RECEIVE` falla en todos sus intentos
- **THEN** queda REJECTED con PROCESSING_FAILED tras 5 intentos y el stock no cambia

#### Scenario: Reservation retries exhausted
- **WHEN** un comando `RESERVE` falla en todos sus intentos (con un decisor de prueba que siempre falla)
- **THEN** queda REJECTED con PROCESSING_FAILED, la reserva queda `REJECTED` y se publica `reservation.rejected` con ese motivo, de modo que el pedido que la espera sale de `RESERVING`

#### Scenario: Sale retries exhausted
- **WHEN** un comando `SELL` falla en todos sus intentos (con un decisor de prueba que siempre falla)
- **THEN** queda REJECTED con PROCESSING_FAILED tras 12 intentos, el stock no cambia, la reserva queda marcada con la venta fallida y se publica `reservation.sale_rejected` con ese motivo; el pedido, al conciliar, sigue `CONFIRMING` con `SALE_NOT_APPLIED`

#### Scenario: A sale survives a short failure
- **WHEN** con un reloj inyectado, el `SELL` de una reserva `FROZEN` falla durante sus primeros 9 intentos (unos 4 minutos) y el décimo se procesa sin error
- **THEN** la reserva queda `SOLD`, el comando `APPLIED` y no se publica `reservation.sale_rejected`

#### Scenario: Patient budget
- **WHEN** se piden las esperas de los reintentos de un `SELL` y de un `RELEASE`
- **THEN** son 0,5 s, 1 s, 2 s, 4 s, 8 s, 16 s, 32 s, 64 s, 128 s, 256 s y 300 s, con 12 intentos; las de un `RESERVE` siguen siendo 0,5 s, 1 s, 2 s y 4 s, con 5

### Requirement: The queue status reports retained reservations
El estado de la cola (`GET /inventory/queue`) SHALL incluir `overdueReservations`: las reservas `ACTIVE` vencidas hace 60 s o más y las `ACTIVE` o `FROZEN` cuyo `RELEASE` quedó `REJECTED` con `PROCESSING_FAILED`. Una `FROZEN` MUST NOT contarse por su hora. Lo ve todo el personal que ya consulta el estado de la cola: Gerente, Despacho y Atención.

#### Scenario: Overdue reservation in the status
- **WHEN** una reserva `ACTIVE` lleva 60 s vencida sin procesar (con un reloj inyectado y el barrido apagado) y Gerente, Despacho y Atención consultan `GET /inventory/queue`
- **THEN** las tres respuestas traen `overdueReservations` igual a 1

#### Scenario: A held reservation is not overdue
- **WHEN** una reserva `FROZEN` lleva 7 días congelada sin `RELEASE`, y otra `FROZEN` de una variante distinta tiene su `RELEASE` agotado
- **THEN** `overdueReservations` es 1

### Requirement: Reservation commands are idempotent by reservation
El sistema SHALL dar a cada comando de reserva una clave de idempotencia derivada de la reserva: `RESERVE:<reserva>`, `RELEASE:<reserva>`, `SELL:<reserva>` y `EXPIRE:<reserva>:<vencimiento en epoch ms>`, más `:<n>` desde la generación 1. Pedir dos veces lo mismo MUST NOT crear un segundo comando, y una clave que ya existe no se compara con su contenido. Una reserva congelada MUST NOT recibir otro `EXPIRE`.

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
- **WHEN** con dos relojes inyectados, el del barrido un segundo por delante del de la confirmación, el barrido encola el `EXPIRE` del vencimiento original de una reserva `ACTIVE` justo al vencer, y antes de que la cola lo procese la confirmación de pago la congela con su hora; después la cola procesa ese `EXPIRE`, el reloj avanza 7 días y corre el barrido
- **THEN** el primer `EXPIRE` queda `REJECTED` con `NOT_DUE` sin avanzar la generación, no existe un segundo `EXPIRE` para esa reserva y la reserva sigue `FROZEN`
