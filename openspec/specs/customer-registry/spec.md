# customer-registry Specification

## Purpose

Registrar a cada clienta una sola vez por su número de teléfono para que pedidos, canal y panel la reconozcan, sin que su teléfono ni su nombre viajen en los eventos.

## Requirements

### Requirement: A customer is registered by phone
El sistema SHALL registrar a una clienta por su teléfono en formato internacional E.164, con un nombre opcional, o encontrarla si ya existe. Registrar el mismo teléfono varias veces, también a la vez, MUST devolver siempre la misma clienta.

#### Scenario: New customer
- **WHEN** se registra el teléfono +59170000001 con el nombre "Ana"
- **THEN** existe una clienta con ese teléfono y ese nombre

#### Scenario: Same phone twice at the same time
- **WHEN** se registra dos veces a la vez el mismo teléfono
- **THEN** existe una sola clienta y las dos llamadas devuelven su identificador

### Requirement: A customer's name is kept once known
El sistema SHALL recortar los espacios al inicio y al final del nombre y después validar que tenga de 1 a 80 caracteres. Registrar otra vez un teléfono que ya tiene nombre MUST conservar el nombre que tenía; si no tenía nombre, MUST guardar el nuevo. Un nombre fuera de ese largo MUST rechazarse como inválido.

#### Scenario: Name kept
- **WHEN** se registra otra vez un teléfono que ya tiene nombre, con un nombre distinto
- **THEN** la clienta conserva el nombre que ya tenía

#### Scenario: Missing name completed
- **WHEN** se registra otra vez, con el nombre "Ana", un teléfono que se registró sin nombre
- **THEN** la clienta queda con el nombre "Ana"

#### Scenario: Name trimmed
- **WHEN** se registra un teléfono nuevo con el nombre "  Ana  "
- **THEN** la clienta queda con el nombre "Ana"

#### Scenario: Name of only spaces
- **WHEN** se registra un teléfono con el nombre "   "
- **THEN** el sistema lo rechaza como inválido y no crea ninguna clienta

#### Scenario: Name too long
- **WHEN** se registra un teléfono con un nombre de 81 caracteres
- **THEN** el sistema lo rechaza como inválido y no crea ninguna clienta

### Requirement: A phone number is validated
El sistema MUST quitar espacios y guiones del teléfono y rechazar como inválido el que no cumpla `^\+[1-9][0-9]{7,14}$`.

#### Scenario: Local format
- **WHEN** se registra el teléfono "70000001" sin código de país
- **THEN** el sistema lo rechaza como inválido y no crea ninguna clienta

#### Scenario: Spaces and hyphens
- **WHEN** se registra el teléfono "+591 700-00001"
- **THEN** la clienta queda registrada con el teléfono +59170000001

### Requirement: Events never carry the phone
Los eventos que mencionan a una clienta SHALL llevar solo su identificador y MUST NOT llevar su teléfono ni su nombre.

#### Scenario: Order event
- **WHEN** se publica un evento de un pedido
- **THEN** el evento lleva el identificador de la clienta y no su teléfono ni su nombre

### Requirement: Registering records when the customer was last seen
Registrar una clienta, nueva o ya existente, SHALL anotar la hora de la API como la última vez que se registró, sin cambiar su teléfono ni el nombre que ya tenía. Una clienta que existía antes de este cambio MUST empezar con la fecha de su pedido más nuevo o, sin pedidos, con la de su alta.

#### Scenario: Registering again
- **WHEN** se registra otra vez, con otro nombre, un teléfono que ya tiene nombre y se registró por última vez hace 100 días
- **THEN** la clienta queda registrada ahora y conserva su teléfono y su nombre

#### Scenario: Existing customers on deploy day
- **WHEN** corre la migración sobre una clienta cuyo pedido más nuevo es de hace 40 días
- **THEN** su último registro es de hace 40 días
