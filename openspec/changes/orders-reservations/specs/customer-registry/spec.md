# Spec Delta

## Purpose

Registrar a cada clienta una sola vez por su número de teléfono para que pedidos, canal y panel la reconozcan, sin que su teléfono viaje fuera del contexto que lo guarda.

## ADDED Requirements

### Requirement: A customer is registered by phone
El sistema SHALL registrar a una clienta por su teléfono en formato internacional E.164, con un nombre opcional, o encontrarla si ya existe. Registrar el mismo teléfono varias veces, también a la vez, MUST devolver siempre la misma clienta.

#### Scenario: New customer
- **WHEN** se registra el teléfono +59170000001 con el nombre "Ana"
- **THEN** existe una clienta con ese teléfono y ese nombre

#### Scenario: Same phone twice at the same time
- **WHEN** se registra dos veces a la vez el mismo teléfono
- **THEN** existe una sola clienta y las dos llamadas devuelven su identificador

#### Scenario: Name kept
- **WHEN** se registra otra vez un teléfono que ya tiene nombre, con un nombre distinto
- **THEN** la clienta conserva el nombre que ya tenía

### Requirement: A phone number is validated
El sistema MUST rechazar como inválido un teléfono que no cumpla el formato E.164 después de quitar espacios y guiones.

#### Scenario: Local format
- **WHEN** se registra el teléfono "70000001" sin código de país
- **THEN** el sistema lo rechaza como inválido y no crea ninguna clienta

### Requirement: Events never carry the phone
Los eventos que mencionan a una clienta SHALL llevar solo su identificador y MUST NOT llevar su teléfono ni su nombre.

#### Scenario: Order event
- **WHEN** se publica un evento de un pedido
- **THEN** el evento lleva el identificador de la clienta y no su teléfono ni su nombre
