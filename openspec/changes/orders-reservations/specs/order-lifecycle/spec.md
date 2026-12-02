# Spec Delta

## Purpose

Llevar cada pedido de una clienta desde que se apartan sus pares hasta que el pago queda confirmado, se cancela, vence o no se pudo apartar, con transiciones explícitas que se pueden repetir sin efectos dobles.

## ADDED Requirements

### Requirement: An order is created with its lines and context
El sistema SHALL crear un pedido con la clienta (por su teléfono), sus líneas (variante, unidades y precio del servidor al crearlo), la modalidad de entrega (domicilio o recojo), su origen (agente o personal), un `ref` y el nombre de quien recibe opcionales, un número correlativo legible y su intento de reserva. Todo pedido nuevo MUST nacer apartando sus pares.

#### Scenario: Order from lines
- **WHEN** Atención crea un pedido con el teléfono de la clienta, 1 par de una variante y recojo en el showroom
- **THEN** el pedido nace con un número correlativo, la clienta registrada, el precio actual de la variante en la línea y estado apartando

#### Scenario: Invalid phone
- **WHEN** se crea un pedido con un teléfono que no está en formato internacional
- **THEN** el sistema lo rechaza como inválido y no crea pedido ni clienta

### Requirement: An order follows an explicit state machine
El pedido SHALL tener uno de estos estados: apartando, apartado, cobrando, pago confirmado, cancelado, vencido o rechazado. Apartado, pago confirmado, cancelado y vencido son los estables; apartando y cobrando esperan la respuesta del stock. Pago confirmado, cancelado y rechazado MUST ser finales. Una acción sobre un estado que no la acepta MUST NOT cambiar nada.

#### Scenario: Pairs reserved
- **WHEN** todas las reservas de un pedido apartando quedan activas
- **THEN** el pedido pasa a apartado

#### Scenario: Sale applied
- **WHEN** todas las ventas de un pedido cobrando quedan aplicadas
- **THEN** el pedido pasa a pago confirmado

### Requirement: A cart is reserved whole or not at all
Si alguna línea de un pedido no se puede apartar, el sistema SHALL dejar el pedido rechazado con su motivo y MUST liberar las líneas que sí se apartaron, de modo que al terminar ninguna quede retenida.

#### Scenario: Multi-variant cart with one sold out
- **WHEN** se crea un pedido de 3 variantes, una de ellas sin disponible, y la cola y los eventos terminan de procesarse
- **THEN** el pedido queda rechazado por stock insuficiente y ninguna de las 3 variantes tiene unidades reservadas por ese pedido

#### Scenario: Multi-variant cart with stock
- **WHEN** se crea un pedido de 3 variantes con disponible en todas
- **THEN** el pedido queda apartado con las 3 reservas activas

### Requirement: Each customer has a cap of reserved pairs
Para pedidos de origen agente, el sistema MUST rechazar con un conflicto y un código propio la creación de un pedido si las unidades de la clienta en pedidos apartando, apartado o cobrando más las del pedido nuevo superan el límite (2 por defecto). Si se rechaza, no se crea nada. Los pedidos de origen personal no tienen ese límite.

#### Scenario: Third simultaneous pair from the same phone
- **WHEN** llegan a la vez tres pedidos de origen agente de 1 par cada uno con el mismo teléfono
- **THEN** exactamente dos se crean y el tercero se rechaza con el código de límite de pares, sin crear pedido ni reserva

#### Scenario: Cart over the limit by itself
- **WHEN** el agente crea un pedido de 3 pares para una clienta sin pedidos activos
- **THEN** se rechaza con el código de límite de pares y el caso queda para una persona

#### Scenario: Staff order is not capped
- **WHEN** Atención crea un pedido de 3 pares para una clienta
- **THEN** el pedido se crea y aparta normalmente

### Requirement: Confirming payment is idempotent
Atención o Gerente SHALL poder confirmar el pago de un pedido apartado: sus reservas se congelan todas y el pedido pasa a cobrando hasta que el stock confirme la venta. Confirmar un pedido cobrando o con pago confirmado MUST devolverlo sin cambios. Confirmar un pedido cancelado o rechazado MUST responder conflicto.

#### Scenario: Confirm twice
- **WHEN** Atención confirma dos veces el pago del mismo pedido apartado de 1 par
- **THEN** el pedido termina con pago confirmado, tiene una sola confirmación de pago y la existencia de la variante bajó una sola vez

#### Scenario: Confirm a cancelled order
- **WHEN** se confirma el pago de un pedido cancelado
- **THEN** el sistema responde conflicto y nada cambia

### Requirement: A late payment reserves again or opens a case
Si se confirma el pago de un pedido vencido, o de uno apartado cuyas reservas ya no se pueden congelar, el sistema SHALL anotar el pago y volver a apartar los mismos pares en un intento nuevo. Si se apartan, MUST seguir solo hasta pago confirmado. Si no hay stock, el pedido MUST quedar vencido con el motivo de atención «pago tardío sin stock» y publicar que requiere atención.

#### Scenario: Late payment with the pair free
- **WHEN** Atención confirma el pago de un pedido vencido cuyo par sigue libre
- **THEN** el pedido vuelve a apartar el par, pasa a cobrando y termina con pago confirmado, con un solo clic

#### Scenario: Late payment without stock
- **WHEN** Atención confirma el pago de un pedido vencido cuyo par ya se vendió a otra clienta
- **THEN** el pedido queda vencido con el motivo «pago tardío sin stock», se publica que requiere atención y el disponible nunca baja de 0

### Requirement: An order can be cancelled
Atención o Gerente SHALL poder cancelar un pedido apartando, apartado o vencido: queda cancelado y sus reservas se liberan. Cancelar un pedido ya cancelado MUST no cambiar nada. Cancelar un pedido cobrando o con pago confirmado MUST responder conflicto.

#### Scenario: Cancel a reserved order
- **WHEN** Atención cancela un pedido apartado de 1 par
- **THEN** el pedido queda cancelado y el par vuelve al disponible

#### Scenario: Cancel a paid order
- **WHEN** se cancela un pedido con pago confirmado
- **THEN** el sistema responde conflicto y nada cambia

### Requirement: An order expires with its reservation
Cuando vence una reserva de un pedido apartado o apartando, el sistema SHALL dejar el pedido vencido y liberar sus demás reservas.

#### Scenario: Reservation expires
- **WHEN** vence una de las dos reservas de un pedido apartado
- **THEN** el pedido queda vencido y la otra reserva se libera

### Requirement: An expired order can be retried
Atención o Gerente SHALL poder reintentar un pedido vencido: vuelve a apartar sus pares en un intento nuevo, sin pago anotado. Reintentar un pedido en otro estado MUST responder conflicto.

#### Scenario: Retry with stock
- **WHEN** Atención reintenta un pedido vencido cuyo par sigue libre
- **THEN** el pedido queda apartado con una reserva nueva

### Requirement: A person can freeze an order's reservations
Atención o Gerente SHALL poder congelar las reservas de un pedido apartado al tomar el caso o al recibir un comprobante. El pedido sigue apartado. Si alguna reserva ya no se puede congelar, ninguna cambia y el sistema responde conflicto.

#### Scenario: Freeze while checking a receipt
- **WHEN** Atención congela un pedido apartado y pasan los 30 minutos de la reserva
- **THEN** el pedido sigue apartado y sus pares siguen retenidos hasta el tope de 24 horas

### Requirement: Stale or repeated stock facts do not move an order
El pedido SHALL reaccionar solo a los hechos de las reservas de su intento vigente. Un hecho repetido o de un intento anterior MUST NOT cambiar el pedido. Una reserva que queda activa para un pedido que ya no la espera MUST liberarse.

#### Scenario: Reservation activated after cancelling
- **WHEN** un pedido se cancela mientras su reserva todavía estaba en la cola y luego la reserva queda activa
- **THEN** el pedido sigue cancelado y la reserva se libera

#### Scenario: Repeated fact
- **WHEN** el mismo hecho de reserva activa llega dos veces
- **THEN** el pedido cambia una sola vez

### Requirement: Cases needing a person are flagged on the order
Cuando un pedido necesita a una persona (pago tardío sin stock, venta no aplicada o pago anotado que no se pudo retener), el sistema SHALL guardar el motivo en el pedido y publicar un evento de atención requerida con el pedido y el motivo, sin datos de la clienta salvo su identificador.

#### Scenario: Sale not applied
- **WHEN** la venta de un pedido cobrando no se aplica porque su reserva ya había vencido
- **THEN** el pedido queda vencido con el motivo «venta no aplicada» y se publica que requiere atención

#### Scenario: Payment claimed but not held
- **WHEN** un pedido con el pago ya anotado termina de apartarse y sus reservas no se pueden congelar
- **THEN** el pedido queda apartado con el motivo «pago no retenido» y se publica que requiere atención

### Requirement: The caller learns the outcome in the same request
Crear un pedido y confirmar su pago SHALL esperar un tiempo acotado (5 s por defecto) a que el pedido salga de apartando o cobrando, y responder con el pedido en su estado. Si la espera se agota, MUST responder aceptado con el pedido en tránsito, y el estado final se consulta después. Un pedido rechazado MUST devolverse con su estado y motivo, no como error.

#### Scenario: Pair reserved within the wait
- **WHEN** Atención crea un pedido de 1 par con stock y la cola y los eventos funcionan
- **THEN** recibe 201 con el pedido apartado y el vencimiento de su reserva

#### Scenario: Wait runs out
- **WHEN** se crea un pedido con la cola de stock detenida
- **THEN** recibe 202 con el pedido apartando y luego puede consultarlo por su id

#### Scenario: Rejected order in the body
- **WHEN** se crea un pedido de un par sin stock
- **THEN** recibe 201 con el pedido rechazado y el motivo stock insuficiente

### Requirement: Order routes are restricted by role
Crear, confirmar el pago, cancelar, congelar y reintentar un pedido SHALL estar permitidos a Atención y Gerente. Consultar un pedido SHALL estar permitido además a Despacho. Cualquier otra combinación MUST responder prohibido.

#### Scenario: Dispatch reads an order
- **WHEN** Despacho consulta un pedido por su id
- **THEN** recibe el pedido con sus líneas, estado y número

#### Scenario: Dispatch tries to confirm
- **WHEN** Despacho intenta confirmar el pago de un pedido
- **THEN** el sistema responde prohibido y nada cambia

### Requirement: The link ref is kept on the order
El pedido SHALL guardar el `ref` del enlace que trajo a la clienta: el del carrito si se crea con un código, o el recibido directamente si se crea sin carrito. Un `ref` con formato inválido MUST rechazarse.

#### Scenario: Ref from the cart
- **WHEN** se crean varios pedidos desde carritos emitidos con un `ref`
- **THEN** el 100 % de esos pedidos conserva el `ref` de su carrito
