# Spec Delta

## Purpose

Apartar pares para un pedido sin vender nunca el mismo par dos veces: cada reserva entra por la cola de stock en el carril de su variante, tiene su vencimiento según el reloj del servidor y termina vendida, liberada o vencida.

## ADDED Requirements

### Requirement: A reservation is decided in the variant's queue lane
El sistema SHALL tratar reservar, liberar, vencer y vender un par reservado como comandos de la cola de stock, en el carril y el orden de llegada de los demás comandos de esa variante. Cada comando MUST resolverse en una sola transacción junto con su efecto sobre la reserva y el stock. `RESERVE` y `SELL` MUST llevar el titular y la línea, y la base MUST rechazar uno que no los lleve; `RELEASE`, `EXPIRE` y `SELL` MUST tomar las unidades de la fila de la reserva, no del comando.

#### Scenario: Reservation behind a pending withdraw
- **WHEN** una variante con 1 disponible tiene pendiente una salida de 1 unidad y después llega una reserva de 1 par
- **THEN** la salida se aplica primero y la reserva queda `REJECTED` con `INSUFFICIENT_STOCK`

#### Scenario: Units come from the reservation row
- **WHEN** llegan, en tres pruebas, un `RELEASE`, un `EXPIRE` vencido y un `SELL` cuyos comandos piden 2 unidades para una reserva `ACTIVE` de 1 par, en una variante con 3 físicas y 1 reservada
- **THEN** en las tres las reservadas bajan en 1, y con el `SELL` las físicas quedan en 2 y el movimiento es de −1

#### Scenario: Reservation command without holder or line
- **WHEN** se intenta guardar directamente en la base, en cuatro pruebas, un `RESERVE` sin titular, un `RESERVE` sin línea, un `SELL` sin titular y un `SELL` sin línea
- **THEN** la base rechaza cada inserción por su CHECK y no queda ningún comando

### Requirement: Reserving holds units only when they are available
Al procesar `RESERVE`, el sistema SHALL apartar las unidades si no superan el disponible: la reserva queda `ACTIVE` con su vencimiento (30 minutos por defecto, configurable) y las unidades reservadas suben. Si no alcanzan, la reserva MUST quedar `REJECTED` con `INSUFFICIENT_STOCK` sin cambiar el stock. El disponible MUST NOT bajar nunca de 0.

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
- **WHEN** llegan 50 reservas simultáneas de 1 par para una variante con 1 disponible y la cola termina de procesarlas
- **THEN** exactamente 1 reserva queda `ACTIVE` y 49 quedan `REJECTED` con `INSUFFICIENT_STOCK`; el disponible de cada uno de los 50 eventos de reserva publicados es 0 o más; y al final el disponible es exactamente 0, con 1 física y 1 reservada

### Requirement: A reservation follows an explicit state machine
Una reserva SHALL estar en `ACTIVE`, `FROZEN`, `SOLD`, `RELEASED`, `EXPIRED` o `REJECTED`. Solo una `ACTIVE` o `FROZEN` MAY pasar a `SOLD`, `RELEASED` o `EXPIRED`; las otras cuatro MUST ser finales. Un comando que llega a un estado que no lo acepta MUST NOT cambiar la reserva ni el stock y queda `REJECTED` con `NOT_APPLICABLE`, sin publicar, salvo el cierre previo de un `RELEASE` sin fila y el aviso `reservation.sale_rejected` de un `SELL` que no vende.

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
- **WHEN** se procesa un `EXPIRE`, con un reloj inyectado, para una reserva sin fila y para reservas en cada estado, con las `ACTIVE` y `FROZEN` una vez vencidas y otra sin vencer
- **THEN** los resultados son estos:
  - sin fila: sigue sin fila, el comando queda `REJECTED` con `NOT_APPLICABLE` y no se publica ningún evento;
  - `ACTIVE` con `expires_at` alcanzado y `FROZEN` con `frozen_until` alcanzado: la reserva queda `EXPIRED`, las reservadas bajan en sus unidades, el comando queda `APPLIED` y se publica `reservation.expired`;
  - `ACTIVE` y `FROZEN` que todavía no vencen: la reserva sigue en su estado, el stock no cambia, el comando queda `REJECTED` con `NOT_DUE` y no se publica ningún evento;
  - `SOLD`, `RELEASED`, `EXPIRED` y `REJECTED`: la reserva sigue igual, el comando queda `REJECTED` con `NOT_APPLICABLE` y no se publica ningún evento.

#### Scenario: SELL in every state
- **WHEN** se procesa un `SELL` para una reserva sin fila y para reservas en cada estado
- **THEN** los resultados son estos:
  - sin fila: el stock no cambia, el comando queda `REJECTED` con `NOT_APPLICABLE` y se publica `reservation.sale_rejected` con el titular y la línea del comando y sin estado de reserva;
  - `ACTIVE` y `FROZEN`: la reserva queda `SOLD`, bajan las físicas y las reservadas en sus unidades, se registra un movimiento `WITHDRAW` de tipo `SALE`, el comando queda `APPLIED` y se publican `stock.applied` y `reservation.sold`;
  - `SOLD`: la reserva sigue igual, el comando queda `REJECTED` con `NOT_APPLICABLE` y no se publica ningún evento;
  - `RELEASED`, `EXPIRED` y `REJECTED`: la reserva sigue igual, el stock no cambia, el comando queda `REJECTED` con `NOT_APPLICABLE` y se publica `reservation.sale_rejected`.

#### Scenario: Release that arrives before its reservation
- **WHEN** el `RELEASE` de una reserva se procesa antes que su `RESERVE`, porque la entrega del pedido se reintentó y llegó después de su cancelación
- **THEN** la reserva queda `RELEASED` con 0 unidades, el `RELEASE` queda `APPLIED` sin publicar ningún evento, y el `RESERVE` que llega después queda `REJECTED` con `NOT_APPLICABLE` sin apartar ningún par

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

### Requirement: Selling a reserved pair discounts stock once
Vender una reserva `ACTIVE` o `FROZEN`, aunque su hora ya haya pasado y el barrido no la haya procesado, SHALL bajar en la misma transacción las unidades físicas y las reservadas, registrar un movimiento de clase `WITHDRAW` con el tipo `SALE` y su saldo, y dejarla `SOLD`. Vender dos veces la misma reserva MUST descontar una sola vez. La venta MUST hacerse aunque `SALE` esté desactivado.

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
- **WHEN** con un reloj inyectado, llega la venta de una reserva `ACTIVE` que ya alcanzó su vencimiento, y en otra prueba de una `FROZEN` que ya alcanzó el fin de su congelamiento, antes de que se procese su `EXPIRE`
- **THEN** en las dos la reserva queda `SOLD`, y el `EXPIRE` que llega después queda `REJECTED` con `NOT_APPLICABLE`

### Requirement: A reservation expires on the server clock
Una reserva `ACTIVE` SHALL vencer cuando el reloj del servidor alcanza su vencimiento, y una `FROZEN` cuando alcanza el fin de su congelamiento (la hora o después). Al vencer MUST devolver sus unidades. Un vencimiento que todavía no toca MUST NOT cambiar nada.

#### Scenario: Frozen reservation reaches the end of its hold
- **WHEN** una reserva `FROZEN` alcanza el fin de su congelamiento (con un reloj inyectado que avanza 15 minutos) y corre el barrido
- **THEN** el barrido encola su `EXPIRE`, la cola lo procesa y deja la reserva `EXPIRED`, y el par vuelve al disponible

### Requirement: A periodic sweep expires overdue reservations
El sistema SHALL revisar las reservas vencidas con un periodo de 15 s por defecto, configurable y nunca mayor que 30 s, y MUST encolar un `EXPIRE` por cada una, en orden de vencimiento y sin repetir las que ya tienen uno pendiente. Si una pasada crea 100 comandos nuevos, la siguiente MUST correr sin esperar; una clave que ya existía o un encolado que falló no cuentan. El barrido MUST NOT cambiar estados y SHALL poder apagarse por configuración, junto con la conciliación periódica de pedidos.

#### Scenario: Expired reservation returns the pair
- **WHEN** vence una reserva de 1 par con el barrido activo en su periodo máximo permitido y la cola encendida (en la prueba, `RESERVATION_SWEEP_MS=30000` y `RESERVATION_TTL_SECONDS=1`, puestos con `startApp({ env })`, y un plazo propio de la prueba de 90 s)
- **THEN** el par vuelve al disponible en 60 s o menos, medidos desde el vencimiento

#### Scenario: Sweep in order of due time
- **WHEN** hay 150 reservas vencidas con horas de vencimiento distintas (con un reloj inyectado) y corre una pasada
- **THEN** la pasada encola los `EXPIRE` de las 100 que vencieron primero

#### Scenario: Many overdue reservations at once
- **WHEN** vencen 250 reservas a la vez con el barrido y la cola encendidos (en la prueba, `RESERVATION_TTL_SECONDS=1`, `RESERVATION_SWEEP_MS=30000` y un plazo propio de la prueba de 90 s) y cada pasada encola como mucho 100
- **THEN** tres pasadas seguidas encolan un `EXPIRE` por cada una de las 250 sin repetir ninguna, con la segunda y la tercera empezando sin esperar el periodo (con la ayuda de espera de prueba, no se pide ninguna pausa después de la primera ni de la segunda), y todos los pares vuelven al disponible en 60 s o menos desde su vencimiento

#### Scenario: Reservations waiting after a failure do not block the sweep
- **WHEN** 100 reservas vencidas esperan su generación 4 o posterior tras fallos repetidos (con un reloj inyectado, a menos de 10 minutos de su último fallo) y vence una reserva nueva
- **THEN** la pasada siguiente encola el `EXPIRE` de la reserva nueva, no encola ninguno de las 100 que esperan y, como creó menos de 100, la pasada que sigue espera el periodo del barrido (con la ayuda de espera de prueba, la pausa pedida es igual a `RESERVATION_SWEEP_MS`)

#### Scenario: Sweep turned off
- **WHEN** la API corre con `RESERVATION_SWEEPER=off`, `RESERVATION_SWEEP_MS=100` y `ORDER_RESERVING_TIMEOUT_SECONDS=5` (puestos con `startApp({ env })`, con la cola encendida y el despachador apagado), hay una reserva `ACTIVE` sembrada con su vencimiento ya pasado y un pedido `RESERVING` sin respuesta, y pasan 7 s (plazo propio de la prueba: 15 s)
- **THEN** no se encola ningún `EXPIRE`, la reserva sigue `ACTIVE`, y el pedido sigue `RESERVING`: la conciliación periódica tampoco corrió

#### Scenario: Existing keys and failed enqueues do not fill the batch
- **WHEN** una pasada recibe 100 reservas vencidas de las que 2 ya tienen su `EXPIRE` con la misma clave (con un repositorio de prueba) y el encolado de 1 falla, con la ayuda de espera de prueba
- **THEN** la pasada crea 97 comandos y la siguiente pide una pausa de `RESERVATION_SWEEP_MS`

#### Scenario: Sweep repeated
- **WHEN** el barrido encuentra dos veces la misma reserva vencida antes de que la cola la procese
- **THEN** existe un solo `EXPIRE` para ese vencimiento

### Requirement: Expiry generations are retried until they apply
El primer `EXPIRE` de un vencimiento es la generación 0, sin sufijo. Mientras la reserva siga vencida, un `EXPIRE` que quedó `NOT_DUE` o `PROCESSING_FAILED` MUST dar paso a la generación siguiente: la 1, la 2 y la 3 en la pasada siguiente a ese resultado y, desde la 4, cuando pasaron 10 minutos o más desde que se resolvió la anterior, sin límite. Cada generación fallida y cada error al encolar MUST registrarse; un error al encolar MUST NOT detener la pasada y aparta esa reserva 10 minutos.

#### Scenario: Expiry not due is enqueued again at the same pace
- **WHEN** los `EXPIRE` de una reserva vencida quedan `REJECTED` con `NOT_DUE` una y otra vez (con un decisor de prueba que decide `NOT_DUE` y un reloj inyectado)
- **THEN** la generación 1 se encola en la pasada siguiente con la clave terminada en `:1`, la 2 y la 3 igual, y desde la 4 una cada 10 minutos

#### Scenario: The ten-minute wait is exact
- **WHEN** la generación 4 de una reserva vencida quedó `REJECTED` con `PROCESSING_FAILED` y corre una pasada a los 599 s de ese resultado y otra a los 600 s, según un reloj inyectado
- **THEN** la primera no encola la generación 5 y la segunda sí

#### Scenario: Expiry that failed is retried until it applies
- **WHEN** los `EXPIRE` de una reserva vencida quedan `REJECTED` con `PROCESSING_FAILED` una y otra vez (con un decisor de prueba que siempre falla y un reloj inyectado), y después se corrige la causa
- **THEN** la generación 0 no lleva sufijo, las generaciones 1, 2 y 3 se encolan en las pasadas siguientes a cada fallo, desde la 4 una cada 10 minutos, el registro de la API tiene un error por cada generación fallida con la reserva y la generación (capturado por un logger de prueba), la reserva cuenta en `overdueReservations` mientras tanto, y la primera generación después de la corrección la deja `EXPIRED` sin intervenir la base a mano

#### Scenario: An enqueue error does not stop the pass
- **WHEN** en una pasada de 3 reservas vencidas el encolado de la segunda falla (con un repositorio de comandos de prueba que lanza para esa reserva)
- **THEN** se encolan los `EXPIRE` de la primera y la tercera, y el registro de la API tiene un error con la segunda (capturado por un logger de prueba)

#### Scenario: A failed enqueue waits ten minutes
- **WHEN** 100 reservas vencidas fallan siempre al encolarse y vence una reserva nueva, con un reloj inyectado
- **THEN** la pasada siguiente a la del fallo encola el `EXPIRE` de la reserva nueva y ninguno de las 100, y las 100 vuelven a intentarse en la primera pasada a los 600 s o más del fallo

### Requirement: Reservation settings are bounded
Cada variable de configuración de las reservas MUST estar dentro de sus límites para que la API arranque: `RESERVATION_TTL_SECONDS` de 1 a 86400, `RESERVATION_CONFIRM_HOLD_SECONDS` de 60 a 3600, `RESERVATION_SWEEP_MS` de 100 a 30000 y `RESERVATION_SWEEPER` `on` u `off`. Un valor fuera de rango, o un número que no es entero, MUST impedir el arranque con un error que nombra la variable.

#### Scenario: Out-of-range reservation settings stop the start
- **WHEN** la API arranca, una vez por cada valor, con `RESERVATION_TTL_SECONDS` en 0, en 86401 y en "treinta", `RESERVATION_CONFIRM_HOLD_SECONDS` en 59 y en 3601, `RESERVATION_SWEEP_MS` en 99 y en 30001, y `RESERVATION_SWEEPER` en `maybe`
- **THEN** en cada caso la API no arranca y el error nombra esa variable

### Requirement: Retained reservations are visible
El estado de la cola, que ve todo el personal que hoy lo consulta, SHALL informar como reservas retenidas las `ACTIVE` o `FROZEN` vencidas hace 60 s o más y las `ACTIVE` o `FROZEN` cuya liberación quedó `REJECTED` con `PROCESSING_FAILED`.

#### Scenario: Release that exhausted its retries
- **WHEN** el `RELEASE` de una reserva `ACTIVE` agota sus reintentos (con un decisor de prueba que siempre falla)
- **THEN** no se publica ningún evento y el estado de la cola cuenta esa reserva en `overdueReservations`

### Requirement: Confirming a payment holds all reservations of the order or none
Al confirmar el pago de un pedido, el sistema MUST congelar todas sus reservas no vendidas o ninguna. Una `ACTIVE` que no venció pasa a `FROZEN` por un plazo corto (15 minutos por defecto, configurable). Una `FROZEN` cuyo plazo no terminó cuenta como congelada y su plazo no se mueve. Los ids repetidos se tratan una vez. Si alguna no tiene fila, es de otro titular, ya alcanzó su vencimiento o el fin de su plazo, o no está `ACTIVE` ni `FROZEN`, ninguna cambia y el pedido sabe que no se pudo.

#### Scenario: Two reservations held for the sale
- **WHEN** se confirma el pago de un pedido con dos reservas `ACTIVE` que no vencieron
- **THEN** las dos quedan `FROZEN` con el mismo fin de congelamiento, 15 minutos después según el reloj inyectado de la prueba

#### Scenario: One of two reservations already overdue
- **WHEN** se congelan las dos reservas de un pedido y una ya alcanzó su vencimiento según el reloj inyectado (exactamente a esa hora), sin que el barrido la procesara
- **THEN** ninguna queda congelada y el pedido sabe que no se pudo

#### Scenario: Freezing again keeps the hold
- **WHEN** se congelan otra vez las reservas `FROZEN` de un pedido antes de que termine su plazo
- **THEN** se informa que están congeladas y su fin de congelamiento no cambia

#### Scenario: Frozen reservation past its hold
- **WHEN** se congelan las reservas de un pedido y una está `FROZEN` con el fin de su plazo ya alcanzado según el reloj inyectado, sin que el barrido la procesara
- **THEN** ninguna cambia y el pedido sabe que no se pudo

#### Scenario: Freezing with a foreign, missing or ended reservation
- **WHEN** se congelan, en cuatro pruebas, una reserva `ACTIVE` del titular junto con: una reserva de otro titular, un id sin fila, una reserva `SOLD` y una reserva `RELEASED`
- **THEN** en las cuatro ninguna reserva cambia y el pedido sabe que no se pudo

#### Scenario: Empty list
- **WHEN** se congela una lista vacía
- **THEN** se informa que se pudo y ninguna reserva cambia

#### Scenario: Repeated ids
- **WHEN** se congela una lista con el mismo id de una reserva `ACTIVE` dos veces
- **THEN** la reserva queda `FROZEN` y se informa que se pudo

### Requirement: A reservation's holder can read all its reservations
El sistema SHALL permitir al pedido leer en una sola lectura todas las reservas de su titular, vigentes o de intentos anteriores, con su línea, su estado, el motivo si está rechazada, su vencimiento, su fin de congelamiento y si su venta falló. Una reserva sin fila todavía, y la fila de un cierre previo, MUST NOT aparecer.

#### Scenario: Holder read
- **WHEN** un titular tiene una reserva `SOLD` de la línea 1 del intento 1, una `REJECTED` con `LINE_ALREADY_HELD` de la línea 1 del intento 2, una `FROZEN` con la venta fallida de la línea 2, una reserva de la línea 3 cuyo `RESERVE` sigue en cola, y la fila de cierre previo de una reserva de la línea 4 (su `RELEASE` llegó antes que su `RESERVE`)
- **THEN** la lectura devuelve las tres primeras con esos datos, y ni la de la línea 3 ni la de cierre previo

### Requirement: Inventory turns order events into reservation commands
Inventario SHALL convertir `order.placed` en un `RELEASE` por cada reserva a liberar y luego un `RESERVE` por cada línea nueva, `order.payment_confirmed` en un `SELL` por cada línea con su titular y su línea, y todo evento con reservas a liberar en `RELEASE`. Los comandos de un mismo evento MUST encolarse juntos, en ese orden, y una entrega repetida MUST NOT duplicarlos.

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
Cuando un `RESERVE` o un `SELL` agota sus reintentos, el sistema SHALL registrarlo en la reserva y publicar el aviso solo si el comando pasó a `REJECTED` en esa misma operación; si otro proceso ya lo resolvió, MUST NOT guardar ni publicar nada. Un `RESERVE` agotado MUST insertar la fila `REJECTED` con `PROCESSING_FAILED` solo si no existe. Un `SELL` agotado MUST marcar la venta fallida en la fila, si existe.

#### Scenario: Exhausted reserve with a pre-closed row
- **WHEN** existe la fila `RELEASED` de 0 unidades de un cierre previo y el `RESERVE` de esa reserva agota sus reintentos (con un decisor de prueba que siempre falla)
- **THEN** el comando queda `REJECTED` con `PROCESSING_FAILED`, la fila sigue `RELEASED` con 0 unidades y se publica un solo `reservation.rejected`

#### Scenario: Exhausted sale marks the reservation
- **WHEN** el `SELL` de una reserva `FROZEN` agota sus reintentos (con un decisor de prueba que siempre falla)
- **THEN** la reserva sigue `FROZEN` con la venta fallida marcada, el stock no cambia y se publica un solo `reservation.sale_rejected` con `PROCESSING_FAILED`

#### Scenario: Exhausted sale without a row
- **WHEN** el `SELL` de una reserva sin fila agota sus reintentos (con un decisor de prueba que siempre falla)
- **THEN** no se crea ninguna fila y se publica un `reservation.sale_rejected` con `PROCESSING_FAILED`, estado nulo y el titular y la línea del comando

#### Scenario: Exhausted expiry publishes nothing
- **WHEN** un `EXPIRE` de generación 2 agota sus reintentos (con un decisor de prueba que siempre falla)
- **THEN** la reserva no cambia, no se publica ningún evento y el registro de la API tiene un error con la reserva y la generación 2 (capturado por un logger de prueba)

#### Scenario: Exhausted command already resolved by another process
- **WHEN** `failed()` corre para un `RESERVE` y para un `SELL` cuyos comandos otro proceso ya dejó `APPLIED`
- **THEN** ninguna reserva cambia y no se publica ningún evento

### Requirement: Reservation facts are published as events
El sistema SHALL publicar, en la misma transacción que el cambio, `reservation.activated`, `reservation.rejected`, `reservation.released`, `reservation.expired`, `reservation.sold` y `reservation.sale_rejected`. Cada evento MUST llevar la reserva, su titular opaco, la línea, la variante, las unidades, el estado resultante (nulo si no hay fila), el disponible resultante, el motivo si es un rechazo y la hora, y MUST NOT llevar datos de personas.

#### Scenario: Activated reservation event
- **WHEN** una reserva queda `ACTIVE`
- **THEN** existe un `reservation.activated` con la reserva, el titular, la línea, la variante, las unidades, el estado `ACTIVE` y el disponible resultante, sin teléfono ni nombre

#### Scenario: Rejected reservation event
- **WHEN** una reserva queda `REJECTED` con `INSUFFICIENT_STOCK`
- **THEN** existe un `reservation.rejected` con ese motivo, el titular y la línea
