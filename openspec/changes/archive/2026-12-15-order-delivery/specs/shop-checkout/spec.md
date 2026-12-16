# Spec Delta

## MODIFIED Requirements

### Requirement: The order page explains each state
La página SHALL nombrar el estado con texto, no solo con color: `RESERVING` «Estamos apartando tus pares», `RESERVED` «Apartado», `CONFIRMING` «Pago recibido, lo estamos confirmando», `PAID` «Pagado», `EXPIRED` «Venció el apartado», `REJECTED` «No pudimos apartar tus pares» y `CANCELLED` «Cancelado», cada uno con su paso siguiente. Un `PAID` preparado o entregado MUST nombrar ese paso en lugar de «Pagado»; sin el paso en la respuesta, se lee como por preparar.

#### Scenario: Paid order
- **WHEN** el pedido está `PAID` y por preparar
- **THEN** la página dice «Pagado» y que el equipo le escribe por WhatsApp para coordinar la entrega o el recojo

#### Scenario: Ready for pickup
- **WHEN** el pedido de recojo está `PAID` y preparado
- **THEN** la página dice «Listo para recoger» y «Ya puedes recogerlo en el showroom. Muestra tu código al llegar.»

#### Scenario: Ready to send
- **WHEN** el pedido a domicilio está `PAID` y preparado
- **THEN** la página dice «Listo para enviar» y «Te escribimos por WhatsApp cuando salga.»

#### Scenario: Delivered
- **WHEN** el pedido está `PAID` y entregado
- **THEN** la página dice «Entregado» y «Ya tienes tu pedido. Gracias por tu compra. Si algo no está bien, escríbenos por WhatsApp con tu código.», también si fue a domicilio

#### Scenario: Paid order without the step
- **WHEN** la API responde un pedido `PAID` sin `deliveryStatus`
- **THEN** la página dice «Pagado», igual que por preparar

#### Scenario: Expired order
- **WHEN** el pedido está `EXPIRED`
- **THEN** la página dice «Venció el apartado», invita a armar el pedido otra vez y, si ya pagó, a escribir por WhatsApp con su código

#### Scenario: Rejected order
- **WHEN** el pedido está `REJECTED`
- **THEN** la página dice «No pudimos apartar tus pares», que no se le cobró nada y enlaza al catálogo
