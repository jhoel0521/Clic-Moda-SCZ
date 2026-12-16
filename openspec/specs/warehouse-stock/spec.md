# warehouse-stock Specification

## Purpose
Llevar el inventario del almacén de la tienda: cuántas unidades hay de cada variante, dónde están y qué movimientos las cambiaron, con historial inmutable que reemplaza al cuaderno y garantiza que el stock nunca sea negativo.

## Requirements

### Requirement: Every variant has a stock level
El sistema SHALL mantener para cada variante un nivel de stock con las unidades físicas (`on_hand`), las unidades reservadas (`reserved`), una ubicación opcional de hasta 40 caracteres (por ejemplo "Estante A-2") y un umbral de reposición. El disponible MUST ser `on_hand - reserved`. Al registrar una variante el stock MUST iniciar en cero.

#### Scenario: New variant starts empty
- **WHEN** se registra una variante
- **THEN** su stock tiene 0 unidades físicas, 0 reservadas y 0 disponibles

#### Scenario: Available is derived
- **WHEN** una variante tiene 10 unidades físicas y 3 reservadas
- **THEN** el sistema informa 7 disponibles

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

### Requirement: Movement history can be consulted
El sistema SHALL permitir a todo el personal consultar el historial de movimientos de una variante, del más reciente al más antiguo y paginado, y filtrar por tipo y rango de fechas.

#### Scenario: History of a variant
- **WHEN** el personal consulta los movimientos de una variante
- **THEN** recibe los movimientos con tipo, cantidad, motivo, operador y fecha, del más reciente al más antiguo

### Requirement: Low stock is reported
El sistema SHALL listar las variantes activas cuyo disponible sea menor o igual a su umbral de reposición, ordenadas de menos a más disponible.

#### Scenario: Below threshold
- **WHEN** una variante activa tiene umbral 3 y 2 disponibles
- **THEN** aparece en el listado de stock bajo

#### Scenario: Inactive variants excluded
- **WHEN** una variante inactiva está por debajo de su umbral
- **THEN** no aparece en el listado de stock bajo

### Requirement: Stock changes are restricted by role
Gerente y Despacho SHALL poder registrar ingresos, salidas y ajustes y cambiar ubicación y umbral. Atención SHALL poder consultar stock, movimientos y stock bajo, pero MUST NOT modificar nada por las rutas de inventario (403). La venta de un par reservado que resulta de confirmar el pago de un pedido SHALL descontar la existencia aunque la confirme Atención, y su movimiento MUST registrar como operador a quien confirmó el pago.

#### Scenario: Attention tries to adjust
- **WHEN** un usuario con rol Atención intenta ajustar el stock
- **THEN** el sistema responde prohibido y no encola ni cambia nada

#### Scenario: Attention confirms a payment
- **WHEN** un usuario con rol Atención confirma el pago de un pedido `RESERVED` de 1 par y el pedido llega a `PAID`
- **THEN** la existencia bajó en 1 con un movimiento `WITHDRAW` de tipo `SALE` cuyo operador es ese usuario

### Requirement: Sold-out variants are listed apart from low stock
El sistema SHALL listar las variantes activas agotadas (disponible 0 o menos, incluidas las que aún no tienen fila de stock), distintas de «stock bajo», que además incluye las que están en el umbral de reposición. Cada producto del listado de productos SHALL informar cuántas de sus variantes activas están agotadas.

#### Scenario: Product with some variants sold out
- **WHEN** un producto tiene 12 variantes, 7 en 0 y 5 con stock
- **THEN** el listado de productos informa «7 de 12 variantes agotadas» con su disponible total, el filtro «alguna agotada» lo incluye, «todo agotado» no, y la matriz del modelo marca esas 7 celdas como agotadas

### Requirement: Sold-out variants can be deactivated
El Gerente SHALL poder desactivar una variante agotada, y el sistema MUST conservar su historial sin borrar nada. Desactivar todas las agotadas de una vez queda diferido.

#### Scenario: Deactivate sold-out variants
- **WHEN** el Gerente desactiva una variante agotada
- **THEN** queda inactiva, conserva su historial y deja de contarse como agotada activa

### Requirement: The inventory summary counts only what is active
El sistema SHALL ofrecer un resumen con la cantidad de modelos con alguna variante activa, las unidades disponibles y las variantes agotadas y con stock bajo, contando solo variantes y modelos activos, y MUST dejarlo accesible a todo el personal.

#### Scenario: Summary ignores inactive items
- **WHEN** existen variantes inactivas con unidades y variantes activas con stock bajo
- **THEN** el resumen no suma las unidades inactivas, no cuenta como modelo al que no tiene variantes activas y cuenta las variantes activas con stock bajo

### Requirement: Each movement records its type code
Todo movimiento SHALL registrar el código de su tipo además de su clase (ingreso, salida o ajuste). Los movimientos anteriores a los tipos MUST quedar con el tipo de sistema de su clase.

#### Scenario: Sale movement
- **WHEN** se aplica una salida con el tipo "Venta"
- **THEN** el movimiento queda con clase salida y el código del tipo "Venta"

### Requirement: Each movement records the balance after it
Todo movimiento SHALL guardar las unidades físicas que quedaron después de aplicarlo, calculadas en la misma transacción que el cambio. El saldo del último movimiento de una variante MUST ser igual a sus unidades físicas.

#### Scenario: Balance after a receive
- **WHEN** una variante con 10 unidades recibe 12
- **THEN** el movimiento guarda 22 como saldo y la variante tiene 22 unidades físicas

#### Scenario: Balance of existing history
- **WHEN** el sistema se actualiza con movimientos anteriores
- **THEN** cada uno recibe su saldo según el orden de sus comandos, y si el último saldo de una variante no coincide con su stock actual la actualización se detiene sin cambiar nada

### Requirement: History shows the type and the balance and can be filtered by type
El historial de una variante SHALL mostrar el nombre del tipo y el saldo de cada movimiento, y MUST poder filtrarse por el código del tipo además de por clase y rango de fechas.

#### Scenario: Filter by type
- **WHEN** el personal filtra el historial por el tipo "Merma o daño"
- **THEN** recibe solo los movimientos de ese tipo con su saldo
