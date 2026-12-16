# Spec Delta

## MODIFIED Requirements

### Requirement: Stock can never be negative or over-reserved
El sistema MUST garantizar siempre que las unidades físicas y las reservadas no sean negativas y que las reservadas no superen las físicas, incluso con solicitudes simultáneas.

#### Scenario: Withdraw more than available
- **WHEN** se pide retirar 5 unidades de una variante con 3 disponibles
- **THEN** el sistema rechaza el movimiento, el stock queda igual y el motivo queda registrado

#### Scenario: Count adjusted below the reserved units
- **WHEN** Despacho ajusta a 1 unidad física una variante con 2 unidades reservadas
- **THEN** el ajuste queda `REJECTED` con `BELOW_RESERVED` y el stock no cambia

### Requirement: Every stock change is a recorded movement
Todo cambio de las unidades físicas SHALL registrarse como un movimiento inmutable con tipo (ingreso, salida o ajuste), variante, cantidad, motivo obligatorio de 3 a 200 caracteres, operador y fecha y hora del servidor. El sistema MUST NOT permitir editar ni borrar movimientos. Las unidades físicas MUST coincidir siempre con la suma de los movimientos aplicados. Reservar, liberar y vencer una reserva cambian solo las unidades reservadas y no crean movimiento.

#### Scenario: Receive merchandise
- **WHEN** Despacho registra el ingreso de 12 unidades de una variante con motivo "Compra proveedor"
- **THEN** el stock físico sube en 12 y existe un movimiento de ingreso con operador, motivo y hora

#### Scenario: Stock count correction
- **WHEN** Despacho ajusta una variante de 10 a 8 unidades por conteo con motivo "Conteo del sábado"
- **THEN** existe un movimiento de ajuste de −2 y el stock físico es 8

#### Scenario: Reason is required
- **WHEN** se envía un movimiento sin motivo o con menos de 3 caracteres
- **THEN** el sistema lo rechaza como inválido y no cambia el stock

#### Scenario: Ledger matches stock
- **WHEN** se suman todos los movimientos aplicados de una variante
- **THEN** el total es igual a sus unidades físicas

#### Scenario: Reservation without a movement
- **WHEN** se reserva y después se libera 1 par de una variante
- **THEN** las unidades reservadas subieron y volvieron a bajar, y la variante no tiene ningún movimiento nuevo

### Requirement: Stock changes are restricted by role
Gerente y Despacho SHALL poder registrar ingresos, salidas y ajustes y cambiar ubicación y umbral. Atención SHALL poder consultar stock, movimientos y stock bajo, pero MUST NOT modificar nada por las rutas de inventario (403). La venta de un par reservado que resulta de confirmar el pago de un pedido SHALL descontar la existencia aunque la confirme Atención, y su movimiento MUST registrar como operador a quien confirmó el pago.

#### Scenario: Attention tries to adjust
- **WHEN** un usuario con rol Atención intenta ajustar el stock
- **THEN** el sistema responde prohibido y no encola ni cambia nada

#### Scenario: Attention confirms a payment
- **WHEN** un usuario con rol Atención confirma el pago de un pedido `RESERVED` de 1 par y el pedido llega a `PAID`
- **THEN** la existencia bajó en 1 con un movimiento `WITHDRAW` de tipo `SALE` cuyo operador es ese usuario
