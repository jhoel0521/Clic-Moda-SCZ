# Spec Delta

## MODIFIED Requirements

### Requirement: Admin access requires sign-in and shows only what the role allows
El panel SHALL exigir iniciar sesión con una cuenta del personal y MUST mostrar solo las acciones que el rol permite: el Gerente ve todo; Despacho mueve el stock y cambia el estante pero no cambia precios ni registra modelos, y en Pedidos solo consulta los pagados; Atención confirma el pago y cancela pedidos, pero no ve acciones que modifican el catálogo ni el stock. Un acceso directo sin sesión MUST llevar a iniciar sesión, y las rutas del panel hacia la API MUST responder 401 sin sesión.

#### Scenario: Not signed in
- **WHEN** alguien abre una pantalla del panel sin sesión
- **THEN** es llevado a iniciar sesión y, tras hacerlo, vuelve a la pantalla pedida

#### Scenario: Role limits
- **WHEN** un usuario Atención abre un modelo del inventario
- **THEN** ve el stock y los movimientos pero no los botones de ingreso, retiro ni ajuste, ni el precio ni el estante editables

#### Scenario: Attention operates orders
- **WHEN** un usuario Atención abre un pedido apartado en Pedidos
- **THEN** ve «Confirmar pago» y «Cancelar pedido»

#### Scenario: Dispatch only reads paid orders
- **WHEN** un usuario Despacho abre Pedidos
- **THEN** ve solo los pedidos pagados y ninguna acción que los cambie

#### Scenario: Orders proxy without session
- **WHEN** alguien llama sin sesión a la ruta del panel que reenvía `orders` a la API
- **THEN** recibe 401
