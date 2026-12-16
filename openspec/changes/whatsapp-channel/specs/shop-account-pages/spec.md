# Spec Delta

## MODIFIED Requirements

### Requirement: The privacy policy is public and linked
La tienda SHALL publicar `/privacidad` con qué guarda (correo, nombre, WhatsApp, lo que entrega Google, pedidos, dirección de entrega, carrito, lista y los chats con la tienda), para qué, quién lo ve (el equipo), que no se vende ni se comparte, cómo pedir el borrado (por WhatsApp; la cuenta se borra en 7 días), qué queda (los pedidos pagados, sin la cuenta) y que lo no pagado y los chats de quien no compró se borran por plazo. El pie de toda página MUST enlazar a ella.

#### Scenario: Privacy page content
- **WHEN** una visita abre `/privacidad`
- **THEN** lee qué se guarda, también la dirección de entrega y los chats con la tienda, para qué, quién lo ve, que no se vende ni se comparte, cómo pedir el borrado en 7 días, que los pedidos pagados quedan sin la cuenta y que los pedidos que nunca se pagaron y los chats de quien no compró se borran por plazo

#### Scenario: Footer link
- **WHEN** una visita mira el pie de cualquier página
- **THEN** encuentra un enlace «Privacidad» a `/privacidad`
