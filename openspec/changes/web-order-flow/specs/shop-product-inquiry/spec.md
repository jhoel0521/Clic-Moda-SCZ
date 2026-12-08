# Spec Delta

## MODIFIED Requirements

### Requirement: Tracking stores no personal data
La tienda MUST NOT guardar nombre, telefono, direccion IP ni identificadores de persona para medir ventas. La referencia SHALL guardarse en el navegador solo en una cookie de sesion del visitante (sin enviarla a terceros) y SHALL viajar en el mensaje de consulta y en el pedido que la clienta confirma; la medicion consiste en contar los chats y los pedidos por codigo de referencia.

#### Scenario: What is stored
- **WHEN** el visitante entra con un codigo de referencia
- **THEN** lo unico que se recuerda en su navegador es ese codigo, sin datos de la persona

#### Scenario: Reference reaches the web order
- **WHEN** la clienta entra por `/p/bota-andes?ref=live-nov`, agrega un par y confirma el pedido
- **THEN** el pedido queda con `ref` `live-nov` y la cookie del carrito no guarda la referencia ni datos de la persona
