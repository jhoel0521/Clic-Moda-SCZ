# Spec Delta

## ADDED Requirements

### Requirement: Registering records when the customer was last seen
Registrar una clienta, nueva o ya existente, SHALL anotar la hora de la API como la última vez que se registró, sin cambiar su teléfono ni el nombre que ya tenía. Una clienta que existía antes de este cambio MUST empezar con la fecha de su pedido más nuevo o, sin pedidos, con la de su alta.

#### Scenario: Registering again
- **WHEN** se registra otra vez, con otro nombre, un teléfono que ya tiene nombre y se registró por última vez hace 100 días
- **THEN** la clienta queda registrada ahora y conserva su teléfono y su nombre

#### Scenario: Existing customers on deploy day
- **WHEN** corre la migración sobre una clienta cuyo pedido más nuevo es de hace 40 días
- **THEN** su último registro es de hace 40 días
