# Spec Delta

## ADDED Requirements

### Requirement: An order with the payment noted and no sale applied stands out
Un pedido `CONFIRMING` con `SALE_NOT_APPLIED` SHALL llevar en su fila el aviso «Pago anotado, sin descontar del inventario. No le des el par a la clienta todavía: abre el pedido para ver qué hacer.». El detalle MUST mostrar uno de los tres avisos de «Notice of each case» y MUST NOT mostrar «Confirmar pago». El motivo se lee «La venta no se descontó del inventario».

#### Scenario: Paid order with the sale not applied
- **WHEN** Atención abre la pestaña «Atención» y ve un pedido `CONFIRMING` con `SALE_NOT_APPLIED` cuya venta agotó sus reintentos
- **THEN** su fila muestra el aviso de la fila y «La venta no se descontó del inventario», y su detalle muestra el aviso de la venta fallida, sin «Confirmar pago» ni «Confirmando…», con «Cancelar pedido» como única acción que cambia el estado del pedido

#### Scenario: Confirming order without a case
- **WHEN** Atención abre un pedido `CONFIRMING` sin motivo de atención
- **THEN** el detalle muestra «Pago recibido, lo estamos confirmando», sin aviso destacado, sin «Confirmando…» y sin «Confirmar pago» ni «Cancelar pedido»

#### Scenario: The case appears while confirming
- **WHEN** Atención confirma el pago, la API responde 202 con el pedido `CONFIRMING`, y una lectura del sondeo trae el pedido con `SALE_NOT_APPLIED` y la venta fallida
- **THEN** el detalle deja de mostrar «Confirmando…», muestra el aviso de la venta fallida y ofrece «Cancelar pedido», sin cerrar el detalle

### Requirement: Notice of each case
El detalle de un pedido `CONFIRMING` con `SALE_NOT_APPLIED` SHALL elegir su aviso por sus líneas no vendidas: alguna con la venta pendiente, alguna con la venta fallida o, si no, el evento perdido, con los textos de sus escenarios. Cada aviso empieza por «El pago está anotado y el par sigue apartado». Con una venta pendiente MUST NOT ofrecer «Cancelar pedido».

#### Scenario: Sale still retrying
- **WHEN** Atención abre un pedido `CONFIRMING` con `SALE_NOT_APPLIED` cuya línea tiene la venta pendiente
- **THEN** el detalle muestra «El pago está anotado y el par sigue apartado. La venta se sigue intentando: no le des el par a la clienta todavía y espera.» y no ofrece «Cancelar pedido»

#### Scenario: Sale failed
- **WHEN** Atención abre un pedido `CONFIRMING` con `SALE_NOT_APPLIED` cuya línea tiene la venta fallida
- **THEN** el detalle muestra «El pago está anotado y el par sigue apartado, pero la venta no se pudo descontar del inventario. No le des el par a la clienta. Devuelve el dinero y cancela el pedido.» y ofrece «Cancelar pedido»

#### Scenario: Sale event lost
- **WHEN** Atención abre un pedido `CONFIRMING` con `SALE_NOT_APPLIED` cuya línea no tiene la venta fallida ni pendiente
- **THEN** el detalle muestra «El pago está anotado y el par sigue apartado, pero la venta no llegó al inventario. No le des el par a la clienta todavía. Pide al Gerente que reenvíe la venta, o devuelve el dinero y cancela el pedido.» y ofrece «Cancelar pedido»

#### Scenario: Cancel answered with a sale in progress
- **WHEN** Atención cancela un pedido con la venta fallida, la API responde 409, y la nueva lectura trae una línea con la venta pendiente
- **THEN** el detalle dice «La venta se sigue intentando. Espera y vuelve a abrir el pedido» y muestra el aviso de la venta pendiente

## MODIFIED Requirements

### Requirement: An order is cancelled from the detail
«Cancelar pedido» SHALL pedir confirmación, enviar una sola petición y mostrar el pedido cancelado, o el motivo en palabras si la API responde 409. El botón MUST aparecer solo cuando la API deja cancelar: `RESERVING`, `RESERVED`, `EXPIRED`, y `CONFIRMING` con `SALE_NOT_APPLIED` sin ninguna venta pendiente. Con el pago anotado, el diálogo MUST recordar devolver el dinero y decir qué pares vuelven a la venta, con los textos de «Cancel an order whose sale was not applied».

#### Scenario: Cancel a reserved order
- **WHEN** Atención cancela un pedido `RESERVED` y acepta el diálogo
- **THEN** el detalle muestra «Cancelado» y la fila sale de «Esperando pago»

#### Scenario: Paid order cannot be cancelled
- **WHEN** Atención abre un pedido `PAID`
- **THEN** no ve «Cancelar pedido»

#### Scenario: Cancel an order whose sale was not applied
- **WHEN** Atención cancela un pedido `CONFIRMING` con `SALE_NOT_APPLIED`, la línea 1 vendida y la línea 2 con la venta fallida, y acepta el diálogo, que muestra su código, su total, «Devuelve el dinero a la clienta. Los pares sin vender vuelven a la venta.» y «Los vendidos no vuelven solos: si la clienta los devuelve, regístralos como ingreso en Inventario.»
- **THEN** sale una sola petición y el detalle muestra «Cancelado» con «Se canceló con el pago anotado»

#### Scenario: Cancel a reserved order with the payment noted
- **WHEN** Atención pulsa «Cancelar pedido» en un pedido `RESERVED` con el pago anotado y ninguna línea vendida
- **THEN** el diálogo muestra «Devuelve el dinero a la clienta. Los pares sin vender vuelven a la venta.» y no muestra el texto de los vendidos
