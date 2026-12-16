# Spec Delta

## MODIFIED Requirements

### Requirement: The system ships with its own types
El sistema SHALL incluir tres tipos de sistema, uno por clase, con los códigos `RECEIVE`, `WITHDRAW` y `ADJUST`, y los tipos sugeridos "Ingreso por compra", "Devolución de cliente", "Venta", "Merma o daño", "Regalo o muestra" y "Ajuste por conteo". Los tipos de sistema MUST NOT poder desactivarse ni cambiar de clase. El tipo sugerido "Venta" MUST tener el código `SALE` y la clase `WITHDRAW`, que la venta de un par reservado usa, sin sacarlo del nombre.

#### Scenario: Existing data stays valid
- **WHEN** el sistema se actualiza con comandos y movimientos anteriores a los tipos
- **THEN** cada uno queda asociado al tipo de sistema de su clase y nada se pierde

#### Scenario: Deactivating a system type
- **WHEN** el Gerente intenta desactivar `RECEIVE`
- **THEN** el sistema lo rechaza y el tipo sigue activo

#### Scenario: The sale type
- **WHEN** el personal consulta los tipos
- **THEN** "Venta" figura con el código `SALE` y la clase `WITHDRAW`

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
