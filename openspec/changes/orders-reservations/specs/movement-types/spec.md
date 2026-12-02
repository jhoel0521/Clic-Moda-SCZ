## MODIFIED Requirements

### Requirement: An inactive type cannot be used for new commands
El sistema SHALL rechazar un comando nuevo recibido por las rutas de inventario cuyo tipo esté inactivo, y MUST seguir procesando los comandos ya aceptados con ese tipo. La venta de un par reservado, que encola el propio sistema al confirmar un pago, MUST usar el tipo `SALE` aunque esté inactivo.

#### Scenario: Inactive type on a new command
- **WHEN** se envía un comando con un tipo desactivado
- **THEN** el sistema lo rechaza como inválido y no crea ningún comando

#### Scenario: Pending command keeps its type
- **WHEN** un tipo se desactiva mientras un comando suyo espera en la cola
- **THEN** el comando se procesa con normalidad y el movimiento queda con ese tipo

#### Scenario: Sale of a reserved pair with the type inactive
- **WHEN** el Gerente desactiva `SALE` y luego se confirma el pago de un pedido `RESERVED`
- **THEN** la venta se encola y se aplica con el tipo `SALE`
