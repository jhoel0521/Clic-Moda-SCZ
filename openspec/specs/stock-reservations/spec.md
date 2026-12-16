# stock-reservations Specification

## Purpose

Apartar pares para un pedido sin vender nunca el mismo par dos veces: cada reserva entra por la cola de stock en el carril de su variante, tiene su vencimiento según el reloj del servidor y termina vendida, liberada o vencida.

## Requirements

### Requirement: A reservation is decided in the variant's queue lane
El sistema SHALL tratar reservar, liberar, vencer y vender un par reservado como comandos de la cola de stock, en el carril y el orden de llegada de los demás comandos de esa variante. Cada comando MUST resolverse en una sola transacción junto con su efecto sobre la reserva y el stock. Solo `RESERVE` MUST llevar titular y línea: la base MUST rechazar un `RESERVE` sin ellos y otro comando de reserva con ellos. `RELEASE`, `EXPIRE` y `SELL` MUST tomarlos, con las unidades, de la fila de la reserva.

#### Scenario: Reservation behind a pending withdraw
- **WHEN** una variante con 1 disponible tiene pendiente una salida de 1 unidad y después llega una reserva de 1 par
- **THEN** la salida se aplica primero y la reserva queda `REJECTED` con `INSUFFICIENT_STOCK`

#### Scenario: Units come from the reservation row
- **WHEN** llegan, en tres pruebas, un `RELEASE`, un `EXPIRE` vencido y un `SELL` cuyos comandos piden 2 unidades para una reserva `ACTIVE` de 1 par, en una variante con 3 físicas y 1 reservada (los comandos se insertan directamente en la base, porque el sistema siempre encola las unidades de la fila)
- **THEN** en las tres las reservadas bajan en 1, y con el `SELL` las físicas quedan en 2 y el movimiento es de −1

#### Scenario: Reservation command without holder or line
- **WHEN** se intenta guardar directamente en la base, en tres pruebas, un `RESERVE` sin titular, un `RESERVE` sin línea y un `SELL` con titular y línea
- **THEN** la base rechaza cada inserción por su CHECK y no queda ningún comando

### Requirement: Reserving holds units only when they are available
Al procesar `RESERVE`, el sistema SHALL apartar las unidades si no superan el disponible: la reserva queda `ACTIVE` con su vencimiento (30 minutos por defecto, configurable) y las unidades reservadas suben. Si no alcanzan, la reserva MUST quedar `REJECTED` con `INSUFFICIENT_STOCK` sin cambiar el stock, y se publica el rechazo. Una variante sin nivel de stock MUST quedar con su nivel en 0 antes de decidir. El disponible MUST NOT bajar nunca de 0.

#### Scenario: Reservation accepted
- **WHEN** se reserva 1 par de una variante con 2 disponibles
- **THEN** la reserva queda `ACTIVE` con vencimiento a 30 minutos según el reloj del servidor, las reservadas suben en 1, el disponible queda en 1 y el comando queda `APPLIED` sin movimiento

#### Scenario: Reservation rejected
- **WHEN** se reserva 1 par de una variante con 0 disponibles
- **THEN** la reserva queda `REJECTED` con el motivo `INSUFFICIENT_STOCK` guardado en su fila, el comando queda `REJECTED` con `INSUFFICIENT_STOCK` y el stock no cambia

#### Scenario: Reservation of a variant without a stock level
- **WHEN** se reserva 1 par de una variante que todavía no tiene fila de nivel de stock
- **THEN** la variante queda con su nivel en 0 físicas y 0 reservadas, la reserva queda `REJECTED` con `INSUFFICIENT_STOCK` y se publica `reservation.rejected`

### Requirement: Fifty simultaneous reservations of the last pair
Con muchas reservas simultáneas sobre la última unidad de una variante, el sistema MUST aceptar exactamente una y rechazar todas las demás, y el disponible MUST NOT bajar de 0 en ningún momento.

#### Scenario: Last pair under contention
- **WHEN** contra Postgres, llegan 50 reservas simultáneas de 1 par, de 50 titulares distintos, para una variante con 1 disponible, y la cola termina de procesarlas
- **THEN** exactamente 1 reserva queda `ACTIVE` y 49 quedan `REJECTED` con `INSUFFICIENT_STOCK`; el disponible de cada uno de los 50 eventos de reserva publicados es 0 o más; y al final el disponible es exactamente 0, con 1 física y 1 reservada

### Requirement: A reservation follows an explicit state machine
Una reserva SHALL estar en `ACTIVE`, `FROZEN`, `SOLD`, `RELEASED`, `EXPIRED` o `REJECTED`. Una `ACTIVE` MAY pasar a `FROZEN` al confirmar el pago. Una `ACTIVE` MAY pasar a `SOLD`, `RELEASED` o `EXPIRED`; una `FROZEN`, solo a `SOLD` o `RELEASED`. Las otras cuatro MUST ser finales. Un comando que no aplica MUST NOT cambiar la reserva ni el stock y queda `REJECTED`, sin publicar, salvo las excepciones de «Reservation commands that do not apply».

#### Scenario: RESERVE in every state
- **WHEN** se procesa un `RESERVE` para una reserva sin fila con la línea libre y disponible suficiente, para otra sin fila con disponible insuficiente, y para reservas con fila en cada estado (`ACTIVE`, `FROZEN`, `SOLD`, `RELEASED`, `EXPIRED` y `REJECTED`)
- **THEN** los resultados son estos:
  - sin fila y disponible suficiente: la reserva queda `ACTIVE`, el comando `APPLIED` y se publica `reservation.activated`;
  - sin fila y disponible insuficiente: la reserva queda `REJECTED` con `INSUFFICIENT_STOCK`, el comando `REJECTED` con `INSUFFICIENT_STOCK` y se publica `reservation.rejected`;
  - con fila, en cualquiera de los seis estados: la fila no cambia, el comando queda `REJECTED` con `NOT_APPLICABLE` y no se publica ningún evento.

#### Scenario: RELEASE in every state
- **WHEN** se procesa un `RELEASE` para una reserva sin fila y para reservas en cada estado
- **THEN** los resultados son estos:
  - sin fila: se crea la reserva `RELEASED` con 0 unidades y sin titular (cierre previo), el comando queda `APPLIED` y no se publica ningún evento;
  - `ACTIVE` y `FROZEN`: la reserva queda `RELEASED`, las reservadas bajan en sus unidades, el comando queda `APPLIED` y se publica `reservation.released`;
  - `SOLD`, `RELEASED`, `EXPIRED` y `REJECTED`: la reserva sigue igual, el stock no cambia, el comando queda `REJECTED` con `NOT_APPLICABLE` y no se publica ningún evento.

#### Scenario: EXPIRE in every state
- **WHEN** se procesa un `EXPIRE`, con un reloj inyectado, para una reserva sin fila y para reservas en cada estado, con la `ACTIVE` una vez vencida y otra sin vencer, y con la `FROZEN` congelada 2 horas antes
- **THEN** los resultados son estos:
  - sin fila: sigue sin fila, el comando queda `REJECTED` con `NOT_APPLICABLE` y no se publica ningún evento;
  - `ACTIVE` con `expires_at` alcanzado: la reserva queda `EXPIRED`, las reservadas bajan en sus unidades, el comando queda `APPLIED` y se publica `reservation.expired`;
  - `ACTIVE` que todavía no vence y `FROZEN`: la reserva sigue en su estado, el stock no cambia, el comando queda `REJECTED` con `NOT_DUE` y no se publica ningún evento;
  - `SOLD`, `RELEASED`, `EXPIRED` y `REJECTED`: la reserva sigue igual, el comando queda `REJECTED` con `NOT_APPLICABLE` y no se publica ningún evento.

#### Scenario: SELL in every state
- **WHEN** se procesa un `SELL` para una reserva sin fila y para reservas en cada estado
- **THEN** los resultados son estos:
  - sin fila: no se crea ninguna fila, el stock no cambia, el comando queda `REJECTED` con `NOT_APPLICABLE` y no se publica ningún evento;
  - `ACTIVE` y `FROZEN`: la reserva queda `SOLD`, bajan las físicas y las reservadas en sus unidades, se registra un movimiento `WITHDRAW` de tipo `SALE`, el comando queda `APPLIED` y se publican `stock.applied` y `reservation.sold`;
  - `SOLD`: la reserva sigue igual, el comando queda `REJECTED` con `NOT_APPLICABLE` y no se publica ningún evento;
  - `RELEASED`, `EXPIRED` y `REJECTED`: la reserva sigue igual, el stock no cambia, el comando queda `REJECTED` con `NOT_APPLICABLE` y se publica `reservation.sale_rejected`.

#### Scenario: Release that arrives before its reservation
- **WHEN** el `RELEASE` de una reserva se procesa antes que su `RESERVE`, porque la entrega del pedido se reintentó y llegó después de su cancelación
- **THEN** la reserva queda `RELEASED` con 0 unidades, el `RELEASE` queda `APPLIED` sin publicar ningún evento, y el `RESERVE` que llega después queda `REJECTED` con `NOT_APPLICABLE` sin apartar ningún par

### Requirement: Reservation commands that do not apply
Un comando de reserva que llega a un estado que no lo acepta MUST quedar `REJECTED` con `NOT_APPLICABLE`, o con `NOT_DUE` si es un `EXPIRE` de una reserva viva que aún no vence. Hay dos excepciones: un `RELEASE` sin fila crea la fila de cierre previo y queda `APPLIED`, y un `SELL` sobre una reserva `RELEASED`, `EXPIRED` o `REJECTED` publica `reservation.sale_rejected`. Un `SELL` sin fila, o sobre la fila de un cierre previo (que no tiene titular a quien responder), MUST NOT publicar nada.

#### Scenario: Sale of a reservation without a row
- **WHEN** se procesa un `SELL` de una reserva que no tiene fila (borrada a mano en la prueba)
- **THEN** el comando queda `REJECTED` con `NOT_APPLICABLE`, el stock no cambia y no se publica ningún evento

#### Scenario: Sale of a pre-closed reservation
- **WHEN** se procesa un `SELL` de una reserva cuya fila es la de un cierre previo: `RELEASED` con 0 unidades y sin titular
- **THEN** el comando queda `REJECTED` con `NOT_APPLICABLE` en su primer intento, la fila y el stock no cambian y no se publica ningún evento

### Requirement: An order line is held at most once
El sistema MUST NOT tener a la vez dos reservas `ACTIVE`, `FROZEN` o `SOLD` del mismo titular para la misma línea. Un `RESERVE` para una línea que ya tiene una reserva así MUST quedar `REJECTED` con `LINE_ALREADY_HELD`, guardar ese motivo en su fila y publicar el rechazo.

#### Scenario: New reservation for a held line
- **WHEN** llega `RESERVE` para la línea 1 de un titular cuya línea 1 ya tiene otra reserva, en tres pruebas: `ACTIVE`, `FROZEN` y `SOLD`
- **THEN** en las tres la reserva nueva queda `REJECTED` con `LINE_ALREADY_HELD`, el stock no cambia y se publica `reservation.rejected`

### Requirement: Releasing returns the units
Liberar una reserva `ACTIVE` o `FROZEN` SHALL devolver sus unidades al disponible y dejarla `RELEASED`.

#### Scenario: Cancelled order releases its pair
- **WHEN** se libera una reserva `ACTIVE` de 1 par
- **THEN** la reserva queda `RELEASED`, las reservadas bajan en 1, el comando queda `APPLIED` y se publica `reservation.released`

### Requirement: A stock update without effect fails the command
Si al liberar, vencer o vender una reserva las unidades reservadas de la variante no alcanzan para restar las de la reserva, el comando MUST fallar sin tocar el stock ni la reserva, reintentarse y, agotados los intentos, quedar `REJECTED` con `PROCESSING_FAILED`. El disponible y las reservadas MUST NOT quedar negativos.

#### Scenario: Reserved units out of step
- **WHEN** una reserva `ACTIVE` de 1 par está en una variante cuyas reservadas se pusieron a mano en 0, y se procesan, en tres pruebas, su `RELEASE`, su `EXPIRE` vencido y su `SELL`
- **THEN** en las tres el comando se reintenta y queda `REJECTED` con `PROCESSING_FAILED`, las reservadas siguen en 0, las físicas no cambian y la reserva sigue `ACTIVE`

### Requirement: Selling a reserved pair discounts stock once
Vender una reserva `ACTIVE` o `FROZEN`, también una `ACTIVE` cuya hora ya pasó y que el barrido no procesó, SHALL bajar en la misma transacción las unidades físicas y las reservadas, registrar un movimiento de clase `WITHDRAW` con el tipo `SALE` y su saldo, y dejarla `SOLD`. Vender dos veces la misma reserva MUST descontar una sola vez, y la segunda venta queda `REJECTED` sin publicar. La venta MUST hacerse aunque `SALE` esté desactivado.

#### Scenario: Sale of a frozen reservation
- **WHEN** se vende una reserva `FROZEN` de 1 par de una variante con 3 físicas y 1 reservada
- **THEN** quedan 2 físicas y 0 reservadas, existe un movimiento `WITHDRAW` con tipo `SALE` y saldo 2, y la reserva queda `SOLD`

#### Scenario: Sale of the last reserved pair
- **WHEN** se vende una reserva de 1 par de una variante con 1 física y 1 reservada
- **THEN** quedan 0 físicas y 0 reservadas y la reserva queda `SOLD`

#### Scenario: Sale requested twice
- **WHEN** llega dos veces la venta de la misma reserva
- **THEN** existe un solo movimiento, la existencia baja una sola vez y la segunda venta queda `REJECTED` con `NOT_APPLICABLE` sin publicar ningún evento

#### Scenario: Sale with the type deactivated
- **WHEN** el Gerente desactivó el tipo `SALE` y se vende una reserva `ACTIVE`
- **THEN** la venta se aplica con el tipo `SALE` igual que con el tipo activo

#### Scenario: Sale of an overdue reservation not yet swept
- **WHEN** con un reloj inyectado, llega la venta de una reserva `ACTIVE` que ya alcanzó su vencimiento, antes de que se procese su `EXPIRE`
- **THEN** la reserva queda `SOLD`, y el `EXPIRE` que llega después queda `REJECTED` con `NOT_APPLICABLE`

#### Scenario: Sale of a reservation frozen long ago
- **WHEN** con un reloj inyectado, llega la venta de una reserva `FROZEN` congelada 3 días antes
- **THEN** la reserva queda `SOLD` y la existencia baja una vez

### Requirement: A reservation expires on the server clock
Una reserva `ACTIVE` SHALL vencer cuando el reloj del servidor alcanza su vencimiento (la hora o después). Al vencer MUST devolver sus unidades. Una reserva `FROZEN` MUST NOT vencer: retiene sus unidades hasta que se vende o se libera. Un vencimiento que todavía no toca MUST NOT cambiar el estado de la reserva ni el stock.

#### Scenario: Frozen reservation reaches the end of its hold
- **WHEN** una reserva queda `FROZEN`, el reloj inyectado avanza 7 días y corren el barrido y la cola
- **THEN** el barrido no encola ningún `EXPIRE` para ella, la reserva sigue `FROZEN` y las reservadas de su variante no cambian

#### Scenario: Frozen reservations after the migration
- **WHEN** la migración de este cambio corre sobre una base con una reserva `FROZEN` de un pedido `CONFIRMING` cuyo fin de congelamiento ya pasó, otra de un pedido `CONFIRMING` con el fin todavía por delante, y una de un pedido `CANCELLED`
- **THEN** las dos primeras quedan `FROZEN` sin fin de congelamiento, la tercera tiene un `RELEASE` `PENDING` en la cola, y el barrido no vence ninguna

### Requirement: A periodic sweep expires overdue reservations
El sistema SHALL revisar las reservas vencidas con un periodo de 15 s por defecto, configurable hasta 30 s, y MUST encolar un `EXPIRE` por cada una, en orden de vencimiento, hasta 100 por pasada y sin repetir las que ya tienen uno pendiente. Si una pasada crea 100 comandos nuevos, la siguiente MUST correr sin esperar; una clave que ya existía o un encolado que falló no cuentan. El barrido MUST NOT cambiar estados y SHALL apagarse por configuración junto con la conciliación periódica de pedidos.

#### Scenario: Expired reservation returns the pair
- **WHEN** vence una reserva de 1 par con el barrido activo en su periodo máximo permitido y la cola encendida (en la prueba, `RESERVATION_SWEEP_MS=30000`, `RESERVATION_TTL_SECONDS=6` y `ORDER_RESERVING_TIMEOUT_SECONDS=5`, puestos con `startApp({ env })`, y un plazo propio de la prueba de 90 s; es una prueba de tiempo real)
- **THEN** el par vuelve al disponible en 60 s o menos, medidos desde el vencimiento de la reserva

#### Scenario: Sweep in order of due time
- **WHEN** hay 150 reservas vencidas con horas de vencimiento distintas (con un reloj inyectado) y corre una pasada
- **THEN** la pasada encola los `EXPIRE` de las 100 que vencieron primero

#### Scenario: Many overdue reservations at once
- **WHEN** vencen 250 reservas a la vez, con un reloj inyectado y la ayuda de espera de prueba, y corren pasadas del barrido, cada una de hasta 100
- **THEN** tres pasadas seguidas encolan un `EXPIRE` por cada una de las 250 sin repetir ninguna; no se pide ninguna pausa después de la primera ni de la segunda, y después de la tercera, que crea 50, se pide una pausa de `RESERVATION_SWEEP_MS`

#### Scenario: Many overdue reservations return within a minute
- **WHEN** vencen a la vez 100 reservas `ACTIVE` sembradas en la base con el mismo vencimiento, unos segundos en el futuro, y con las reservadas de su variante subidas en la misma cantidad, con el barrido y la cola encendidos (en la prueba, `RESERVATION_SWEEP_MS=30000` y un plazo propio de 90 s; es una prueba de tiempo real)
- **THEN** los 100 pares vuelven al disponible en 60 s o menos desde su vencimiento

#### Scenario: Reservations waiting after a failure do not block the sweep
- **WHEN** 100 reservas vencidas esperan su generación siguiente tras un fallo (con un reloj inyectado, a menos de 60 s de ese fallo) y vence una reserva nueva
- **THEN** la pasada siguiente encola el `EXPIRE` de la reserva nueva, no encola ninguno de las 100 que esperan y, como creó menos de 100, pide al terminar una pausa igual a `RESERVATION_SWEEP_MS` (con la ayuda de espera de prueba)

#### Scenario: Sweep turned off
- **WHEN** la API corre con `RESERVATION_SWEEPER=off`, `RESERVATION_SWEEP_MS=100` y `ORDER_RESERVING_TIMEOUT_SECONDS=5` (puestos con `startApp({ env })`, con la cola encendida y el despachador apagado), hay una reserva `ACTIVE` sembrada con su vencimiento ya pasado y un pedido `RESERVING` sin respuesta, y pasan 7 s (plazo propio de la prueba: 15 s; es una prueba de tiempo real)
- **THEN** no se encola ningún `EXPIRE`, la reserva sigue `ACTIVE`, y el pedido sigue `RESERVING`: la conciliación periódica tampoco corrió

#### Scenario: Existing keys and failed enqueues do not fill the batch
- **WHEN** una pasada recibe 100 reservas vencidas de las que 2 ya tienen su `EXPIRE` con la misma clave (con un repositorio de prueba) y el encolado de 1 falla, con la ayuda de espera de prueba
- **THEN** la pasada crea 97 comandos y, al terminar, pide una pausa de `RESERVATION_SWEEP_MS`

#### Scenario: Sweep repeated
- **WHEN** el barrido encuentra dos veces la misma reserva vencida antes de que la cola la procese
- **THEN** existe un solo `EXPIRE` para ese vencimiento

### Requirement: Expiry generations are retried until they apply
El primer `EXPIRE` de un vencimiento es la generación 0, sin sufijo. Mientras la reserva siga vencida con el mismo vencimiento, un `EXPIRE` que quedó `NOT_DUE` o `PROCESSING_FAILED` MUST dar paso a la generación siguiente cuando pasaron 60 s o más desde que se resolvió, sin límite práctico. Un `NOT_DUE` de un vencimiento que ya cambió MUST NOT escribir nada. Cada generación fallida y cada error al encolar MUST registrarse; un error al encolar MUST NOT detener la pasada y aparta esa reserva 60 s.

#### Scenario: Expiry not due is enqueued again at the same pace
- **WHEN** los `EXPIRE` de una reserva vencida quedan `REJECTED` con `NOT_DUE` una y otra vez, sin cambiar su vencimiento (con un decisor de prueba que decide `NOT_DUE` y un reloj inyectado)
- **THEN** la generación 1 se encola con la clave terminada en `:1` en la primera pasada a los 60 s o más de la generación 0, y la 2 y la 3 igual, 60 s después de la anterior

#### Scenario: The one-minute wait is exact
- **WHEN** la generación 4 de una reserva vencida quedó `REJECTED` con `PROCESSING_FAILED` y corre una pasada a los 59 s de ese resultado y otra a los 60 s, según un reloj inyectado
- **THEN** la primera no encola la generación 5 y la segunda sí

#### Scenario: Expiry that failed is retried until it applies
- **WHEN** los `EXPIRE` de una reserva vencida quedan `REJECTED` con `PROCESSING_FAILED` una y otra vez (con un decisor de prueba que siempre falla y un reloj inyectado), y después se corrige la causa
- **THEN** la generación 0 no lleva sufijo, cada generación siguiente se encola 60 s después de la anterior, el registro de la API tiene un error por cada generación fallida con la reserva y la generación (capturado por un logger de prueba), la reserva cuenta en `overdueReservations` mientras tanto, y la primera generación después de la corrección la deja `EXPIRED` sin intervenir la base a mano

#### Scenario: An enqueue error does not stop the pass
- **WHEN** en una pasada de 3 reservas vencidas el encolado de la segunda falla (con un repositorio de comandos de prueba que lanza para esa reserva)
- **THEN** se encolan los `EXPIRE` de la primera y la tercera, y el registro de la API tiene un error con la segunda (capturado por un logger de prueba)

#### Scenario: A failed enqueue waits a minute
- **WHEN** 100 reservas vencidas fallan siempre al encolarse y vence una reserva nueva, con un reloj inyectado
- **THEN** la pasada siguiente a la del fallo encola el `EXPIRE` de la reserva nueva y ninguno de las 100, y las 100 vuelven a intentarse en la primera pasada a los 60 s o más del fallo

### Requirement: Reservation settings are bounded
Cada variable de configuración de las reservas MUST estar dentro de sus límites para que la API arranque: `RESERVATION_TTL_SECONDS` de 6 a 86400 y mayor que `ORDER_RESERVING_TIMEOUT_SECONDS`, `RESERVATION_SWEEP_MS` de 100 a 30000 y `RESERVATION_SWEEPER` `on` u `off` (`on` por defecto). Un valor fuera de rango, o un número que no es entero, MUST impedir el arranque con un error que nombra la variable. `RESERVATION_CONFIRM_HOLD_SECONDS` ya no existe y MUST ignorarse.

#### Scenario: Out-of-range reservation settings stop the start
- **WHEN** la API arranca, una vez por cada valor, con `RESERVATION_TTL_SECONDS` en 5, en 86401 y en "treinta", `RESERVATION_SWEEP_MS` en 99 y en 30001, y `RESERVATION_SWEEPER` en `maybe` (con `ORDER_RESERVING_TIMEOUT_SECONDS=5` en los casos del TTL)
- **THEN** en cada caso la API no arranca y el error nombra esa variable

#### Scenario: TTL not above the reserving deadline
- **WHEN** la API arranca con `RESERVATION_TTL_SECONDS=100` y el plazo de `RESERVING` por defecto (120 s)
- **THEN** la API no arranca y el error nombra `RESERVATION_TTL_SECONDS` y `ORDER_RESERVING_TIMEOUT_SECONDS`

#### Scenario: Shortest settings of the gate tests start
- **WHEN** la API arranca con `RESERVATION_TTL_SECONDS=6` y `ORDER_RESERVING_TIMEOUT_SECONDS=5`
- **THEN** la API arranca

#### Scenario: The old hold setting is ignored
- **WHEN** la API arranca con `RESERVATION_CONFIRM_HOLD_SECONDS=59`
- **THEN** la API arranca y la configuración no trae esa variable

### Requirement: Retained reservations are visible
Una reserva `ACTIVE` o `FROZEN` cuya liberación agotó sus reintentos SHALL contarse entre las reservas retenidas del estado de la cola, como define «The queue status reports retained reservations» en `stock-command-queue`, sin publicar ningún evento.

#### Scenario: Release that exhausted its retries
- **WHEN** el `RELEASE` de una reserva `ACTIVE` agota sus reintentos (con un decisor de prueba que siempre falla)
- **THEN** no se publica ningún evento y el estado de la cola cuenta esa reserva en `overdueReservations`

### Requirement: Confirming a payment holds all reservations of the order or none
Al confirmar el pago de un pedido, el sistema MUST congelar todas sus reservas no vendidas o ninguna. Una `ACTIVE` que no venció pasa a `FROZEN`, sin fin de congelamiento. Una `FROZEN` cuenta como congelada y no cambia. Los ids repetidos cuentan una vez. Si alguna no tiene fila, es de otro titular, ya venció o no está `ACTIVE` ni `FROZEN`, ninguna cambia y el pedido sabe que no se pudo.

#### Scenario: Two reservations held for the sale
- **WHEN** se confirma el pago de un pedido con dos reservas `ACTIVE` que no vencieron
- **THEN** las dos quedan `FROZEN`, sin fin de congelamiento, y la lectura por titular las trae con `frozenUntil` null

#### Scenario: One of two reservations already overdue
- **WHEN** se congelan las dos reservas de un pedido y una ya alcanzó su vencimiento según el reloj inyectado (exactamente a esa hora), sin que el barrido la procesara
- **THEN** ninguna queda congelada y el pedido sabe que no se pudo

#### Scenario: Freezing again keeps the hold
- **WHEN** se congelan otra vez las reservas `FROZEN` de un pedido, 2 días después según el reloj inyectado
- **THEN** se informa que están congeladas y ninguna cambia

#### Scenario: Freezing with a foreign, missing or ended reservation
- **WHEN** se congelan, en seis pruebas, una reserva `ACTIVE` del titular junto con: una reserva de otro titular, un id sin fila, una reserva `SOLD`, una `RELEASED`, una `EXPIRED` y una `REJECTED`
- **THEN** en las seis ninguna reserva cambia y el pedido sabe que no se pudo

#### Scenario: Empty list
- **WHEN** se congela una lista vacía
- **THEN** se informa que se pudo y ninguna reserva cambia

#### Scenario: Repeated ids
- **WHEN** se congela una lista con el mismo id de una reserva `ACTIVE` dos veces
- **THEN** la reserva queda `FROZEN` y se informa que se pudo

#### Scenario: Frozen reservation past its hold
- **WHEN** se congela otra vez una reserva `FROZEN` de antes de este cambio, cuyo fin de congelamiento ya pasó según el reloj inyectado
- **THEN** se informa que está congelada y la reserva no cambia

### Requirement: A reservation's holder can read all its reservations
El sistema SHALL permitir al pedido leer en una sola lectura todas las reservas de su titular, vigentes o de intentos anteriores, con su línea, su estado, el motivo si está rechazada, su vencimiento, su fin de congelamiento, si su venta falló y si tiene un `SELL` pendiente en la cola. Una reserva sin fila todavía, y la fila de un cierre previo, MUST NOT aparecer.

#### Scenario: Holder read
- **WHEN** un titular tiene una reserva `SOLD` de la línea 1 del intento 1, una `REJECTED` con `LINE_ALREADY_HELD` de la línea 1 del intento 2, una `FROZEN` con la venta fallida de la línea 2, una `FROZEN` de la línea 5 con su `SELL` `PENDING`, una reserva de la línea 3 cuyo `RESERVE` sigue en cola, y la fila de cierre previo de una reserva de la línea 4 (su `RELEASE` llegó antes que su `RESERVE`)
- **THEN** la lectura devuelve las cuatro primeras con esos datos, solo la de la línea 5 con la venta pendiente, y ni la de la línea 3 ni la de cierre previo

### Requirement: Inventory turns order events into reservation commands
Inventario SHALL convertir `order.placed` en un `RELEASE` por cada reserva a liberar y luego un `RESERVE` por cada línea nueva, con su titular y su línea; `order.payment_confirmed` en un `SELL` por cada reserva a vender; y todo evento con reservas a liberar en `RELEASE`. Los comandos de un mismo evento MUST encolarse juntos, en ese orden, y una entrega repetida MUST NOT duplicarlos. Un tipo de evento que no maneja MUST ignorarse sin error.

#### Scenario: Release before reserve in a late payment
- **WHEN** un pedido cuyo par era el último y seguía `ACTIVE` recibe un pago tardío, y su `order.placed` libera la reserva vieja y pide una nueva para la misma variante
- **THEN** la cola procesa primero la liberación, la reserva nueva queda `ACTIVE` y el pedido no recibe un rechazo por stock insuficiente

#### Scenario: Repeated delivery of an order event
- **WHEN** la misma entrega de `order.placed` se ejecuta dos veces
- **THEN** existe un solo `RESERVE` por línea y un solo `RELEASE` por reserva a liberar

#### Scenario: Unknown event type
- **WHEN** inventario recibe una entrega de un tipo que no maneja, por ejemplo `stock.applied`
- **THEN** la entrega queda ejecutada sin crear ningún comando

### Requirement: Reservation commands record fixed reasons and operators
Cada comando de reserva SHALL guardar un motivo fijo y su operador: «Reserva» y `system:orders` en `RESERVE`, «Liberación de reserva» y `system:orders` en `RELEASE`, «Vencimiento de reserva» y `system:sweeper` en `EXPIRE`, y «Venta pedido N» con el número del pedido y el id de quien confirmó el pago en `SELL`.

#### Scenario: Reasons and operators of a full cycle
- **WHEN** se crea un pedido y se confirma su pago, se cancela otro pedido `RESERVED`, y vence la reserva de un tercero (con un reloj inyectado)
- **THEN** el `RESERVE` lleva «Reserva» y `system:orders`, el `RELEASE` del pedido cancelado lleva «Liberación de reserva» y `system:orders`, el `EXPIRE` lleva «Vencimiento de reserva» y `system:sweeper`, y el `SELL` lleva «Venta pedido N» con el número del pedido y el id de quien confirmó

### Requirement: An exhausted reservation is recorded once
Cuando un `RESERVE` o un `SELL` agota sus reintentos, el sistema SHALL registrarlo en la reserva y publicar el aviso solo si el comando pasó a `REJECTED` en esa misma operación; si otro proceso ya lo resolvió, MUST NOT guardar ni publicar nada. Un `RESERVE` agotado MUST insertar la fila `REJECTED` con `PROCESSING_FAILED` solo si no existe. Un `SELL` agotado MUST marcar la venta fallida solo si la reserva está `ACTIVE` o `FROZEN`; si no, no guarda ni publica nada.

#### Scenario: Exhausted reserve with a pre-closed row
- **WHEN** existe la fila `RELEASED` de 0 unidades de un cierre previo y el `RESERVE` de esa reserva agota sus reintentos (con un decisor de prueba que siempre falla)
- **THEN** el comando queda `REJECTED` con `PROCESSING_FAILED`, la fila sigue `RELEASED` con 0 unidades y se publica un solo `reservation.rejected`

#### Scenario: Exhausted sale marks the reservation
- **WHEN** el `SELL` de una reserva `FROZEN` agota sus reintentos (con un decisor de prueba que siempre falla)
- **THEN** la reserva sigue `FROZEN` con la venta fallida marcada, el stock no cambia y se publica un solo `reservation.sale_rejected` con `PROCESSING_FAILED`

#### Scenario: Exhausted sale without a row
- **WHEN** el `SELL` de una reserva sin fila agota sus reintentos (con un decisor de prueba que siempre falla)
- **THEN** el comando queda `REJECTED` con `PROCESSING_FAILED`, no se crea ninguna fila y no se publica ningún evento

#### Scenario: Exhausted expiry publishes nothing
- **WHEN** un `EXPIRE` de generación 2 agota sus reintentos (con un decisor de prueba que siempre falla y un reloj inyectado)
- **THEN** la reserva no cambia de estado, no se publica ningún evento, el registro de la API tiene un error con la reserva y la generación 2 (capturado por un logger de prueba), y la generación 3 se encola en la primera pasada a los 60 s o más

#### Scenario: Exhausted command already resolved by another process
- **WHEN** `failed()` corre para un `RESERVE` y para un `SELL` cuyos comandos otro proceso ya dejó `APPLIED`
- **THEN** los comandos siguen `APPLIED`, ninguna reserva cambia y no se publica ningún evento

### Requirement: A failure while recording an exhausted command does not stop the queue
Si registrar el agotamiento de un comando también falla, el comando MUST quedar igual `REJECTED` con `PROCESSING_FAILED`, sin efectos sobre la reserva ni aviso, y la cola MUST seguir con las demás variantes. El error MUST registrarse. Es la excepción a «An exhausted reservation is recorded once» y a «Expiry generations are retried until they apply»: no se crea la fila del `RESERVE`, no se marca la venta fallida y el `EXPIRE` no avanza su generación.

#### Scenario: Recording the exhaustion fails
- **WHEN** un `RESERVE` agota sus reintentos y la transacción que lo registra en la reserva falla siempre (con un repositorio de prueba que lanza), y hay un ingreso pendiente de otra variante
- **THEN** el `RESERVE` queda `REJECTED` con `PROCESSING_FAILED`, no existe su fila de reserva, no se publica ningún evento, el registro de la API tiene el error (capturado por un logger de prueba) y el ingreso de la otra variante queda `APPLIED`

### Requirement: Reservation facts are published as events
El sistema SHALL publicar, en la misma transacción que el cambio, `reservation.activated`, `reservation.rejected`, `reservation.released`, `reservation.expired`, `reservation.sold` y `reservation.sale_rejected`. Cada evento MUST llevar la reserva, su titular opaco, la línea, la variante, las unidades, el estado resultante, el disponible resultante, el motivo si es un rechazo y la hora, y MUST NOT llevar datos de personas.

#### Scenario: Activated reservation event
- **WHEN** una reserva queda `ACTIVE`
- **THEN** existe un `reservation.activated` con la reserva, el titular, la línea, la variante, las unidades, el estado `ACTIVE` y el disponible resultante, sin teléfono ni nombre

#### Scenario: Rejected reservation event
- **WHEN** una reserva queda `REJECTED` con `INSUFFICIENT_STOCK`
- **THEN** existe un `reservation.rejected` con ese motivo, el titular y la línea
