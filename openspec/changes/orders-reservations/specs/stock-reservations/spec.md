# Spec Delta

## Purpose

Apartar pares para un pedido sin vender nunca el mismo par dos veces: cada reserva entra por la cola de stock en el carril de su variante, tiene su vencimiento según el reloj del servidor y termina vendida, liberada o vencida.

## ADDED Requirements

### Requirement: A reservation is decided in the variant's queue lane
El sistema SHALL tratar reservar, liberar, vencer y vender un par reservado como comandos de la cola de stock, en el mismo carril y el mismo orden de llegada que los ingresos, salidas y ajustes de esa variante. Cada comando MUST resolverse en una sola transacción junto con su efecto sobre la reserva y el stock.

#### Scenario: Reservation behind a pending withdraw
- **WHEN** una variante con 1 disponible tiene pendiente una salida de 1 unidad y después llega una reserva de 1 par
- **THEN** la salida se aplica primero y la reserva queda rechazada por stock insuficiente

### Requirement: Reserving holds units only when they are available
Al procesar una reserva, el sistema SHALL apartar las unidades si no superan el disponible: la reserva queda activa con su vencimiento y las unidades reservadas suben. Si no alcanzan, la reserva MUST quedar rechazada por stock insuficiente sin cambiar el stock. El disponible MUST NOT bajar nunca de 0.

#### Scenario: Reservation accepted
- **WHEN** se reserva 1 par de una variante con 2 disponibles
- **THEN** la reserva queda activa con vencimiento a 30 minutos según el reloj del servidor, las reservadas suben en 1 y el disponible queda en 1

#### Scenario: Reservation rejected
- **WHEN** se reserva 1 par de una variante con 0 disponibles
- **THEN** la reserva queda rechazada por stock insuficiente y el stock no cambia

### Requirement: Fifty simultaneous reservations of the last pair
Con muchas reservas simultáneas sobre la última unidad de una variante, el sistema MUST aceptar exactamente una y rechazar todas las demás.

#### Scenario: Last pair under contention
- **WHEN** llegan 50 reservas simultáneas de 1 par para una variante con 1 disponible y la cola termina de procesarlas
- **THEN** exactamente 1 reserva queda activa, 49 quedan rechazadas por stock insuficiente, las reservadas suman 1 y el disponible nunca fue menor que 0

### Requirement: A reservation follows an explicit state machine
Una reserva SHALL estar en uno de estos estados: activa, congelada, vendida, liberada, vencida o rechazada. Solo una activa o congelada MAY pasar a vendida, liberada o vencida. Vendida, liberada, vencida y rechazada MUST ser finales. Una acción que llega a un estado que no la acepta MUST NOT cambiar nada.

#### Scenario: Release of a sold reservation
- **WHEN** llega la liberación de una reserva ya vendida
- **THEN** la reserva sigue vendida, el stock no cambia y no se publica ningún evento

#### Scenario: Release that arrives before its reservation
- **WHEN** la liberación de una reserva se procesa antes que el pedido de reservarla
- **THEN** la reserva queda cerrada como liberada y la reserva que llega después no aparta ningún par

### Requirement: Releasing returns the units
Liberar una reserva activa o congelada SHALL devolver sus unidades al disponible y dejarla liberada.

#### Scenario: Cancelled order releases its pair
- **WHEN** se libera una reserva activa de 1 par
- **THEN** la reserva queda liberada y las reservadas bajan en 1

### Requirement: Selling a reserved pair discounts stock once
Vender una reserva activa o congelada SHALL bajar en la misma transacción las unidades físicas y las reservadas, registrar un movimiento de salida con el tipo «Venta» y su saldo, y dejar la reserva vendida. Vender dos veces la misma reserva MUST descontar una sola vez.

#### Scenario: Sale of a frozen reservation
- **WHEN** se vende una reserva congelada de 1 par de una variante con 3 físicas y 1 reservada
- **THEN** quedan 2 físicas y 0 reservadas, existe un movimiento de salida «Venta» con saldo 2 y la reserva queda vendida

#### Scenario: Sale requested twice
- **WHEN** llega dos veces la venta de la misma reserva
- **THEN** existe un solo movimiento y la existencia baja una sola vez

#### Scenario: Sale of an expired reservation
- **WHEN** llega la venta de una reserva que ya venció
- **THEN** el stock no cambia, la venta queda rechazada como no aplicable y se publica que la venta no se aplicó

### Requirement: A reservation expires on the server clock
Una reserva activa SHALL vencer cuando el reloj del servidor alcanza su vencimiento, y una congelada cuando alcanza su tope de congelamiento. Al vencer MUST devolver sus unidades. Un vencimiento que todavía no toca MUST NOT cambiar nada.

#### Scenario: Due reservation
- **WHEN** se procesa el vencimiento de una reserva activa cuyo vencimiento ya pasó
- **THEN** la reserva queda vencida y las reservadas bajan en sus unidades

#### Scenario: Expiry that is not due
- **WHEN** se procesa el vencimiento de una reserva que fue prorrogada y aún no vence
- **THEN** la reserva sigue activa y el stock no cambia

### Requirement: A periodic sweep expires overdue reservations
El sistema SHALL revisar las reservas vencidas con un periodo configurable de 15 s por defecto y nunca mayor que 30 s, y MUST encolar un vencimiento por cada una. El barrido MUST NOT cambiar estados por su cuenta y SHALL poder apagarse por configuración.

#### Scenario: Expired reservation returns the pair
- **WHEN** vence una reserva de 1 par con el barrido y la cola encendidos
- **THEN** el par vuelve al disponible en 60 s o menos desde su vencimiento

#### Scenario: Sweep repeated
- **WHEN** el barrido encuentra dos veces la misma reserva vencida antes de que la cola la procese
- **THEN** existe un solo comando de vencimiento para ese vencimiento

### Requirement: A reservation can be extended once
El sistema SHALL permitir prorrogar una reserva activa y no vencida una sola vez, sumando 30 minutos a su vencimiento. Una segunda prórroga o la de una reserva en otro estado MUST NOT cambiar nada.

#### Scenario: Second extension
- **WHEN** se prorroga dos veces la misma reserva activa
- **THEN** el vencimiento queda 30 minutos más tarde que el original, no 60

### Requirement: A person can freeze a reservation up to a cap
El sistema SHALL permitir congelar una reserva activa y no vencida: queda congelada con un tope de 24 horas y solo termina vendida, liberada o vencida al cumplirse el tope. Congelar una reserva ya congelada MUST tener éxito sin mover su tope.

#### Scenario: Frozen reservation is not expired by its original deadline
- **WHEN** una reserva congelada pasa su vencimiento original de 30 minutos y corre el barrido
- **THEN** sigue congelada y el par sigue apartado

#### Scenario: Freeze cap reached
- **WHEN** una reserva congelada alcanza su tope de 24 horas
- **THEN** el barrido la vence y el par vuelve al disponible

### Requirement: Freezing all reservations of an order is all or none
Al congelar las reservas de un mismo pedido, el sistema MUST congelarlas todas o ninguna. Si alguna está vencida, ya pasó su vencimiento o no está activa ni congelada, ninguna cambia.

#### Scenario: One of two reservations already expired
- **WHEN** se congelan las dos reservas de un pedido y una ya pasó su vencimiento
- **THEN** ninguna queda congelada y quien lo pidió sabe que no se pudo

### Requirement: Reservation facts are published as events
El sistema SHALL publicar, en la misma transacción que el cambio, un evento cuando una reserva queda activa, rechazada, liberada, vencida o vendida, y cuando una venta no se aplica. Cada evento MUST llevar la reserva, su titular opaco, la variante, las unidades, el estado resultante, el disponible resultante y la hora, y MUST NOT llevar datos de personas.

#### Scenario: Activated reservation event
- **WHEN** una reserva queda activa
- **THEN** existe un evento con la reserva, el titular, la variante, las unidades, el estado activo y el disponible resultante, sin teléfono ni nombre

#### Scenario: Rejected reservation event
- **WHEN** una reserva queda rechazada por stock insuficiente
- **THEN** existe un evento de reserva rechazada con el motivo, para que el pedido que la espera reciba la respuesta
