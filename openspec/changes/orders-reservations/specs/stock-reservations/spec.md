# Spec Delta

## Purpose

Apartar pares para un pedido sin vender nunca el mismo par dos veces: cada reserva entra por la cola de stock en el carril de su variante, tiene su vencimiento según el reloj del servidor y termina vendida, liberada o vencida.

## ADDED Requirements

### Requirement: A reservation is decided in the variant's queue lane
El sistema SHALL tratar reservar, liberar, vencer y vender un par reservado como comandos de la cola de stock, en el mismo carril y el mismo orden de llegada que los ingresos, salidas y ajustes de esa variante. Cada comando MUST resolverse en una sola transacción junto con su efecto sobre la reserva y el stock.

#### Scenario: Reservation behind a pending withdraw
- **WHEN** una variante con 1 disponible tiene pendiente una salida de 1 unidad y después llega una reserva de 1 par
- **THEN** la salida se aplica primero y la reserva queda `REJECTED` con `INSUFFICIENT_STOCK`

### Requirement: Reserving holds units only when they are available
Al procesar `RESERVE`, el sistema SHALL apartar las unidades si no superan el disponible: la reserva queda `ACTIVE` con su vencimiento (30 minutos por defecto, configurable) y las unidades reservadas suben. Si no alcanzan, la reserva MUST quedar `REJECTED` con `INSUFFICIENT_STOCK` sin cambiar el stock. El disponible MUST NOT bajar nunca de 0.

#### Scenario: Reservation accepted
- **WHEN** se reserva 1 par de una variante con 2 disponibles
- **THEN** la reserva queda `ACTIVE` con vencimiento a 30 minutos según el reloj del servidor, las reservadas suben en 1, el disponible queda en 1 y el comando queda `APPLIED` sin movimiento

#### Scenario: Reservation rejected
- **WHEN** se reserva 1 par de una variante con 0 disponibles
- **THEN** la reserva queda `REJECTED`, el comando queda `REJECTED` con `INSUFFICIENT_STOCK` y el stock no cambia

### Requirement: Fifty simultaneous reservations of the last pair
Con muchas reservas simultáneas sobre la última unidad de una variante, el sistema MUST aceptar exactamente una y rechazar todas las demás.

#### Scenario: Last pair under contention
- **WHEN** llegan 50 reservas simultáneas de 1 par para una variante con 1 disponible y la cola termina de procesarlas
- **THEN** exactamente 1 reserva queda `ACTIVE`, 49 quedan `REJECTED` con `INSUFFICIENT_STOCK`, y después de cada comando procesado (leyendo el disponible de cada evento de reserva publicado) y al final el disponible es 0 o más, con las reservadas en 1

### Requirement: A reservation follows an explicit state machine
Una reserva SHALL estar en `ACTIVE`, `FROZEN`, `SOLD`, `RELEASED`, `EXPIRED` o `REJECTED`. Solo una `ACTIVE` o `FROZEN` MAY pasar a `SOLD`, `RELEASED` o `EXPIRED`. Las otras cuatro MUST ser finales. Un comando que llega a un estado que no lo acepta MUST NOT cambiar la reserva ni el stock y queda `REJECTED` con `NOT_APPLICABLE`. Hay dos excepciones: el cierre previo crea una fila y una venta no aplicada publica un evento.

#### Scenario: Release of a sold reservation
- **WHEN** llega `RELEASE` de una reserva `SOLD`
- **THEN** la reserva sigue `SOLD`, el comando queda `REJECTED` con `NOT_APPLICABLE`, el stock no cambia y no se publica ningún evento

#### Scenario: Reserve over an existing row
- **WHEN** llega `RESERVE` de una reserva que ya tiene fila
- **THEN** la fila no cambia, el comando queda `REJECTED` con `NOT_APPLICABLE` y no se publica ningún evento

#### Scenario: Release over other final states
- **WHEN** llega `RELEASE` de una reserva `RELEASED`, de una `EXPIRED` y de una `REJECTED`
- **THEN** cada reserva sigue igual, cada comando queda `REJECTED` con `NOT_APPLICABLE` y no se publica ningún evento

#### Scenario: Expiry over a final state or a missing row
- **WHEN** llega `EXPIRE` de una reserva `SOLD`, de una `RELEASED` y de una reserva sin fila
- **THEN** nada cambia, cada comando queda `REJECTED` con `NOT_APPLICABLE` y no se publica ningún evento

#### Scenario: Sale over a released, rejected or missing reservation
- **WHEN** llega `SELL` de una reserva `RELEASED`, de una `REJECTED` y de una reserva sin fila
- **THEN** el stock no cambia, cada comando queda `REJECTED` con `NOT_APPLICABLE` y por cada uno se publica `reservation.sale_rejected`

#### Scenario: Release that arrives before its reservation
- **WHEN** el `RELEASE` de una reserva se procesa antes que su `RESERVE`, porque la entrega del pedido se reintentó y llegó después de su cancelación
- **THEN** la reserva queda `RELEASED` con 0 unidades, el `RELEASE` queda `APPLIED` sin publicar ningún evento, y el `RESERVE` que llega después queda `REJECTED` con `NOT_APPLICABLE` sin apartar ningún par

### Requirement: An order line is held at most once
El sistema MUST NOT tener a la vez dos reservas `ACTIVE`, `FROZEN` o `SOLD` del mismo titular para la misma línea. Un `RESERVE` para una línea que ya tiene una reserva así MUST quedar `REJECTED` con `LINE_ALREADY_HELD` y publicar el rechazo.

#### Scenario: New reservation for a sold line
- **WHEN** llega `RESERVE` para la línea 1 de un pedido cuya línea 1 ya tiene una reserva `SOLD`
- **THEN** la reserva nueva queda `REJECTED` con `LINE_ALREADY_HELD`, el stock no cambia y se publica `reservation.rejected`

### Requirement: Releasing returns the units
Liberar una reserva `ACTIVE` o `FROZEN` SHALL devolver sus unidades al disponible y dejarla `RELEASED`.

#### Scenario: Cancelled order releases its pair
- **WHEN** se libera una reserva `ACTIVE` de 1 par
- **THEN** la reserva queda `RELEASED`, las reservadas bajan en 1, el comando queda `APPLIED` y se publica `reservation.released`

#### Scenario: Release of a frozen reservation
- **WHEN** se libera una reserva `FROZEN` de 1 par
- **THEN** la reserva queda `RELEASED` y las reservadas bajan en 1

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

#### Scenario: Sale of an expired reservation
- **WHEN** llega la venta de una reserva cuya fila ya está `EXPIRED`
- **THEN** el stock no cambia, la venta queda `REJECTED` con `NOT_APPLICABLE` y se publica `reservation.sale_rejected`

#### Scenario: Sale of an overdue reservation not yet swept
- **WHEN** llega la venta de una reserva `ACTIVE` cuyo vencimiento ya pasó y cuyo `EXPIRE` todavía no se procesó
- **THEN** la reserva queda `SOLD`, y el `EXPIRE` que llega después queda `REJECTED` con `NOT_APPLICABLE`

### Requirement: A reservation expires on the server clock
Una reserva `ACTIVE` SHALL vencer cuando el reloj del servidor alcanza su vencimiento, y una `FROZEN` cuando alcanza el fin de su congelamiento. Al vencer MUST devolver sus unidades. Un vencimiento que todavía no toca MUST NOT cambiar nada.

#### Scenario: Due reservation
- **WHEN** se procesa el `EXPIRE` de una reserva `ACTIVE` cuyo vencimiento ya pasó
- **THEN** la reserva queda `EXPIRED`, las reservadas bajan en sus unidades y se publica `reservation.expired`

#### Scenario: Expiry that is not due
- **WHEN** se procesa el `EXPIRE` de una reserva `ACTIVE`, y en otra prueba el de una `FROZEN`, que todavía no vence (con un reloj inyectado)
- **THEN** la reserva sigue en su estado, el stock no cambia y el comando queda `REJECTED` con `NOT_DUE`

#### Scenario: Frozen reservation reaches the end of its hold
- **WHEN** una reserva `FROZEN` alcanza el fin de su congelamiento (con un reloj inyectado que avanza 15 minutos) y corre el barrido
- **THEN** el barrido la vence y el par vuelve al disponible

### Requirement: A periodic sweep expires overdue reservations
El sistema SHALL revisar las reservas vencidas con un periodo de 15 s por defecto, configurable y nunca mayor que 30 s, y MUST encolar un `EXPIRE` por cada una, en orden de vencimiento y sin repetir las que ya tienen uno pendiente. Si una pasada llena su lote de 100, la siguiente MUST correr sin esperar. El barrido MUST NOT cambiar estados por su cuenta y SHALL poder apagarse por configuración.

#### Scenario: Expired reservation returns the pair
- **WHEN** vence una reserva de 1 par con el barrido activo en su periodo máximo permitido y la cola encendida (en la prueba, `RESERVATION_SWEEP_MS=30000`, `RESERVATION_TTL_SECONDS=1` y un plazo propio de la prueba mayor que 60 s)
- **THEN** el par vuelve al disponible en 60 s o menos, medidos desde el vencimiento

#### Scenario: Many overdue reservations at once
- **WHEN** vencen 250 reservas a la vez con el barrido y la cola encendidos (en la prueba, `RESERVATION_TTL_SECONDS=1`, `RESERVATION_SWEEP_MS=30000` y un plazo propio de la prueba mayor que 60 s) y cada pasada encola como mucho 100
- **THEN** tres pasadas seguidas, sin esperar entre ellas, encolan un `EXPIRE` por cada una de las 250 sin repetir ninguna, y todos los pares vuelven al disponible en 60 s o menos desde su vencimiento

#### Scenario: Reservations waiting after a failure do not block the sweep
- **WHEN** 100 reservas vencidas esperan su próxima generación de `EXPIRE` tras fallos repetidos (con un reloj inyectado) y vence una reserva nueva
- **THEN** la pasada siguiente encola el `EXPIRE` de la reserva nueva, no encola ninguno de las 100 que esperan y, como encoló menos de 100, la pasada que sigue espera el periodo del barrido

#### Scenario: Out-of-range period stops the start
- **WHEN** la API arranca con `RESERVATION_SWEEP_MS=31000`
- **THEN** la API no arranca y el error nombra la variable

#### Scenario: Sweep turned off
- **WHEN** la API corre con `RESERVATION_SWEEPER=off` y vence una reserva
- **THEN** no se encola ningún `EXPIRE` y la reserva sigue `ACTIVE`

#### Scenario: Sweep repeated
- **WHEN** el barrido encuentra dos veces la misma reserva vencida antes de que la cola la procese
- **THEN** existe un solo `EXPIRE` para ese vencimiento

#### Scenario: Expiry that failed is retried until it applies
- **WHEN** los `EXPIRE` de una reserva vencida quedan `REJECTED` con `PROCESSING_FAILED` una y otra vez (con un decisor de prueba que siempre falla y un reloj inyectado), y después se corrige la causa
- **THEN** el barrido encola 3 generaciones seguidas y después una cada 10 minutos, registra un error por cada generación fallida, la reserva cuenta entre las retenidas mientras tanto, y la primera generación después de la corrección la deja `EXPIRED` sin intervenir la base a mano

### Requirement: Retained reservations are visible
El estado de la cola SHALL informar como reservas retenidas las `ACTIVE` o `FROZEN` vencidas hace más de 60 s y las `ACTIVE` o `FROZEN` cuya liberación quedó `REJECTED` con `PROCESSING_FAILED`.

#### Scenario: Release that exhausted its retries
- **WHEN** el `RELEASE` de una reserva `ACTIVE` agota sus reintentos (con un decisor de prueba que siempre falla)
- **THEN** no se publica ningún evento y el estado de la cola cuenta esa reserva en `overdueReservations`

### Requirement: Confirming a payment holds all reservations of the order or none
Al confirmar el pago de un pedido, el sistema MUST congelar todas sus reservas no vendidas o ninguna. Una `ACTIVE` que no venció pasa a `FROZEN` por un plazo corto (15 minutos por defecto, configurable). Una `FROZEN` cuyo plazo no terminó cuenta como congelada y su plazo no se mueve. Si alguna ya pasó su vencimiento o su plazo, o no está `ACTIVE` ni `FROZEN`, ninguna cambia.

#### Scenario: Two reservations held for the sale
- **WHEN** se confirma el pago de un pedido con dos reservas `ACTIVE` que no vencieron
- **THEN** las dos quedan `FROZEN` con el mismo fin de congelamiento, 15 minutos después según el reloj inyectado de la prueba

#### Scenario: One of two reservations already overdue
- **WHEN** se congelan las dos reservas de un pedido y una ya pasó su vencimiento sin que el barrido la procesara
- **THEN** ninguna queda congelada y el pedido sabe que no se pudo

#### Scenario: Freezing again keeps the hold
- **WHEN** se congelan otra vez las reservas `FROZEN` de un pedido antes de que termine su plazo
- **THEN** se informa que están congeladas y su fin de congelamiento no cambia

#### Scenario: Frozen reservation past its hold
- **WHEN** se congelan las reservas de un pedido y una está `FROZEN` con su plazo ya pasado sin que el barrido la procesara
- **THEN** ninguna cambia y el pedido sabe que no se pudo

### Requirement: Inventory turns order events into reservation commands
Inventario SHALL convertir `order.placed` en un `RELEASE` por cada reserva a liberar y luego un `RESERVE` por cada línea nueva, `order.payment_confirmed` en un `SELL` por cada línea, y todo evento con reservas a liberar en `RELEASE`. Los comandos de un mismo evento MUST encolarse juntos, en ese orden, y una entrega repetida MUST NOT duplicarlos.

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
- **WHEN** se crea un pedido, se confirma su pago y vence la reserva de otro pedido
- **THEN** el `RESERVE` lleva «Reserva» y `system:orders`, el `EXPIRE` lleva «Vencimiento de reserva» y `system:sweeper`, y el `SELL` lleva «Venta pedido N» con el número del pedido y el id de quien confirmó

### Requirement: An exhausted reservation is recorded once
Cuando un `RESERVE` agota sus reintentos, el sistema SHALL guardar la reserva `REJECTED` y publicar `reservation.rejected` solo si el comando pasó a `REJECTED` en esa misma operación. La fila de la reserva MUST insertarse solo si no existe: una fila de cierre previo ya presente MUST quedar como estaba.

#### Scenario: Exhausted reserve with a pre-closed row
- **WHEN** existe la fila `RELEASED` de 0 unidades de un cierre previo y el `RESERVE` de esa reserva agota sus reintentos (con un decisor de prueba que siempre falla)
- **THEN** el comando queda `REJECTED` con `PROCESSING_FAILED`, la fila sigue `RELEASED` con 0 unidades y se publica un solo `reservation.rejected`

### Requirement: Reservation facts are published as events
El sistema SHALL publicar, en la misma transacción que el cambio, `reservation.activated`, `reservation.rejected`, `reservation.released`, `reservation.expired`, `reservation.sold` y `reservation.sale_rejected`. Cada evento MUST llevar la reserva, su titular opaco, la línea, la variante, las unidades, el estado resultante, el disponible resultante, el motivo si es un rechazo y la hora, y MUST NOT llevar datos de personas.

#### Scenario: Activated reservation event
- **WHEN** una reserva queda `ACTIVE`
- **THEN** existe un `reservation.activated` con la reserva, el titular, la línea, la variante, las unidades, el estado `ACTIVE` y el disponible resultante, sin teléfono ni nombre

#### Scenario: Rejected reservation event
- **WHEN** una reserva queda `REJECTED` con `INSUFFICIENT_STOCK`
- **THEN** existe un `reservation.rejected` con ese motivo, para que el pedido que la espera reciba la respuesta
