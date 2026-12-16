# collection-hold Specification

## Purpose

«En cobro»: cómo una persona alarga la reserva de un pedido mientras cobra, la prórroga única por adjunto y lo que pasa al devolver o cerrar el caso.

## Requirements

### Requirement: Taking a case holds its reservation
Tomar un caso SHALL alargar el vencimiento de las reservas activas de los pedidos `RESERVED` del teléfono del chat hasta 24 horas desde la primera vez que una persona las tomó. Volver a tomar MUST NOT pasar de ese tope. Una reserva ya vencida no cambia.

#### Scenario: Take a case with a held order
- **WHEN** con un reloj en 10:00 y la reserva venciendo a las 10:20, Atención toma el caso de ese chat
- **THEN** la reserva vence al día siguiente a las 10:00 y la tarjeta dice «Vence mañana a las 10:00»

#### Scenario: Taken again later
- **WHEN** el mismo caso se devuelve a las 11:00 y se vuelve a tomar a las 11:10
- **THEN** la reserva vence al día siguiente a las 10:00, no a las 11:10 del día siguiente

#### Scenario: Queue keeps the new time
- **WHEN** un vencimiento ya encolado para las 10:20 se procesa a las 10:21, después de tomar el caso
- **THEN** la reserva sigue activa y el pedido sigue `RESERVED`

### Requirement: Receipt received holds one order
«Comprobante recibido» SHALL alargar las reservas de ese pedido `RESERVED` con la misma regla que tomar el caso. Sobre un pedido en otro estado MUST responder 409 `ORDER_TRANSITION_CONFLICT`. Solo Gerente y Atención.

#### Scenario: Receipt on a reserved order
- **WHEN** Atención toca «Comprobante recibido» en el pedido apartado de un caso
- **THEN** la reserva vence 24 horas después de ese momento

#### Scenario: Dispatch cannot hold
- **WHEN** Despacho pide `POST /orders/:id/collection-hold`
- **THEN** recibe 403

### Requirement: An attachment gives one 30 minute extension
Un adjunto en un chat cuyo teléfono tiene un pedido `RESERVED` SHALL alargar 30 minutos el vencimiento de sus reservas activas, una sola vez por reserva. Un segundo adjunto MUST NOT alargarlo otra vez. En una reserva que una persona ya tomó, el adjunto MUST NOT llevar el vencimiento más allá de 24 horas desde la primera toma (el tope de «en cobro»); si la reserva ya está en el tope, el adjunto MUST NOT cambiar nada ni gastar la prórroga. Un adjunto nunca acorta un vencimiento.

#### Scenario: First attachment
- **WHEN** con la reserva venciendo a las 10:20, la clienta manda su comprobante a las 10:05
- **THEN** la reserva vence a las 10:50 y el caso espera a una persona

#### Scenario: Second attachment
- **WHEN** la clienta manda otra foto a las 10:30
- **THEN** la reserva sigue venciendo a las 10:50

#### Scenario: Attachment at the cap
- **WHEN** Atención tomó el caso a las 10:00 (la reserva vence al día siguiente a las 10:00, el tope) y la clienta manda su comprobante a las 10:05
- **THEN** la reserva sigue venciendo al día siguiente a las 10:00 y la prórroga por adjunto no se gastó

#### Scenario: Attachment after returning
- **WHEN** Atención tomó el caso a las 10:00, lo devolvió a las 10:10 (la reserva vence a las 10:40) y la clienta manda su comprobante a las 10:20
- **THEN** la reserva vence a las 11:10, porque la prórroga seguía sin gastar y no pasa del tope

### Requirement: Returning or closing releases the hold
Devolver al agente o cerrar un caso SHALL dejar las reservas alargadas por una persona con un vencimiento de, como máximo, la duración normal de una reserva desde ese momento (30 minutos por defecto).

#### Scenario: Return after taking
- **WHEN** Atención toma un caso a las 10:00 y lo devuelve a las 10:10
- **THEN** la reserva vence a las 10:40
