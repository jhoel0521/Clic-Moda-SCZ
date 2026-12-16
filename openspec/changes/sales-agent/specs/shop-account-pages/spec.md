# Spec Delta

## MODIFIED Requirements

### Requirement: The privacy policy is public and linked
La tienda SHALL publicar `/privacidad` con qué guarda (correo, nombre, WhatsApp, datos de Google, pedidos, dirección, carrito, lista y chats), para qué, quién lo ve (el equipo), que no se vende, que el texto de los chats va sin WhatsApp ni nombre a una empresa fuera de Bolivia que responde sola, cómo pedir el borrado (por WhatsApp, 7 días), qué queda (pedidos pagados, sin cuenta) y que lo no pagado y los chats de quien no compró se borran por plazo. El pie de toda página MUST enlazar a ella.

#### Scenario: Privacy page content
- **WHEN** una visita abre `/privacidad`
- **THEN** lee qué se guarda, también la dirección de entrega y los chats, para qué, quién lo ve, que no se vende, que el texto de los chats va sin su WhatsApp ni su nombre a DeepSeek, una empresa fuera de Bolivia, para responder solo, cómo pedir el borrado en 7 días, que los pedidos pagados quedan sin la cuenta y que lo no pagado y los chats de quien no compró se borran por plazo

#### Scenario: Footer link
- **WHEN** una visita mira el pie de cualquier página
- **THEN** encuentra un enlace «Privacidad» a `/privacidad`
