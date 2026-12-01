## MODIFIED Requirements

### Requirement: Stock changes are restricted by role
Gerente y Despacho SHALL poder registrar ingresos, salidas y ajustes y cambiar ubicación y umbral. Atención SHALL poder consultar stock, movimientos y stock bajo, pero MUST NOT modificar nada por las rutas de inventario (403). La venta de un par reservado que resulta de confirmar el pago de un pedido SHALL descontar la existencia aunque la confirme Atención, y su movimiento MUST registrar como operador a quien confirmó.

#### Scenario: Attention tries to adjust
- **WHEN** un usuario con rol Atención intenta ajustar el stock
- **THEN** el sistema responde prohibido y no encola ni cambia nada

#### Scenario: Attention confirms a payment
- **WHEN** un usuario con rol Atención confirma el pago de un pedido apartado de 1 par
- **THEN** la existencia baja en 1 con un movimiento de salida «Venta» cuyo operador es ese usuario
