# Spec Delta

## MODIFIED Requirements

### Requirement: A reservation's holder can read all its reservations
El sistema SHALL permitir al pedido leer en una sola lectura todas las reservas de su titular, vigentes o de intentos anteriores, con su línea, su estado, el motivo si está rechazada, su vencimiento, su fin de congelamiento, si su venta falló y si tiene un `SELL` pendiente en la cola. Una reserva sin fila todavía, y la fila de un cierre previo, MUST NOT aparecer.

#### Scenario: Holder read
- **WHEN** un titular tiene una reserva `SOLD` de la línea 1 del intento 1, una `REJECTED` con `LINE_ALREADY_HELD` de la línea 1 del intento 2, una `FROZEN` con la venta fallida de la línea 2, una `FROZEN` de la línea 5 con su `SELL` `PENDING`, una reserva de la línea 3 cuyo `RESERVE` sigue en cola, y la fila de cierre previo de una reserva de la línea 4 (su `RELEASE` llegó antes que su `RESERVE`)
- **THEN** la lectura devuelve las cuatro primeras con esos datos, solo la de la línea 5 con la venta pendiente, y ni la de la línea 3 ni la de cierre previo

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
