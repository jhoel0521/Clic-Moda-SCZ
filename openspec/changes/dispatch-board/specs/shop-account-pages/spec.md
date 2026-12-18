# Spec Delta

## MODIFIED Requirements

### Requirement: The privacy policy is public and linked
La tienda SHALL publicar `/privacidad` con qué guarda (correo, nombre, WhatsApp, lo de Google, pedidos, dirección, carrito, lista y chats con la tienda), para qué, quién lo ve (el equipo), que no se vende ni se comparte, salvo con quien lleva el paquete, cómo pedir el borrado (por WhatsApp; la cuenta se borra en 7 días), qué queda (los pedidos pagados, sin la cuenta) y que lo no pagado y los chats de quien no compró se borran por plazo. El pie de toda página MUST enlazar a ella.

#### Scenario: Privacy page content
- **WHEN** una visita abre `/privacidad`
- **THEN** lee qué se guarda, también la dirección de entrega y los chats con la tienda, para qué, quién lo ve, que no se vende, que solo se comparte con quien lleva el paquete, cómo pedir el borrado en 7 días, que los pedidos pagados quedan sin la cuenta, con el nombre, el WhatsApp y los datos de entrega, y que los pedidos que nunca se pagaron y los chats de quien no compró se borran por plazo

#### Scenario: Footer link
- **WHEN** una visita mira el pie de cualquier página
- **THEN** encuentra un enlace «Privacidad» a `/privacidad`

## ADDED Requirements

### Requirement: The privacy page names the shipping data
`/privacidad` SHALL decir que, para entregar un pedido, la tienda guarda la dirección o la ciudad, el nombre y el teléfono de quien recibe, la cita del recojo y notas del equipo, y que a quien lleva el paquete se le da solo el nombre, el teléfono y la dirección o la ciudad.

#### Scenario: Shipping data in the privacy page
- **WHEN** una visita abre `/privacidad`
- **THEN** lee esos datos, cuáles recibe quien lleva el paquete y que quedan con el pedido pagado
