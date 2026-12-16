# Spec Delta

## MODIFIED Requirements

### Requirement: The inquiry button opens WhatsApp with the chosen product
La tienda SHALL ofrecer en el detalle, como enlace secundario, una consulta que abre WhatsApp al numero de la configuracion con un mensaje que incluye el nombre del producto, la talla, el color, el SKU de la variante y la direccion (URL) de la pagina. Si hay tallas disponibles, MUST NOT mostrar el enlace hasta que se elija una. Con todo el producto agotado, la consulta es la accion principal y dice "Preguntar cuándo vuelve".

#### Scenario: Message content
- **WHEN** el visitante elige talla 38 color Negro y toca el boton
- **THEN** WhatsApp abre con un mensaje que nombra el producto, talla 38, color Negro, el SKU y el enlace

#### Scenario: Selection from the URL
- **WHEN** se abre `/p/bota-andes?talla=38&color=Negro`
- **THEN** el servidor renderiza el boton de WhatsApp con esa talla y ese color ya elegidos, sin necesitar JavaScript

#### Scenario: No size chosen
- **WHEN** el visitante no ha elegido talla
- **THEN** no se muestra el enlace de consulta y la accion principal "Elige tu talla" lleva al selector

#### Scenario: Sold out product
- **WHEN** todas las tallas del producto estan agotadas
- **THEN** el boton principal dice "Preguntar cuándo vuelve" y abre WhatsApp con el producto, sin talla

#### Scenario: Shop without WhatsApp
- **WHEN** la configuracion no tiene un numero de WhatsApp valido
- **THEN** no se muestra el boton de consulta

### Requirement: Tracking stores no personal data
La tienda MUST NOT guardar nombre, telefono, direccion IP ni identificadores de persona para medir ventas. La referencia SHALL guardarse en el navegador solo en una cookie de sesion del visitante (sin enviarla a terceros) y SHALL viajar en el mensaje de consulta y en el pedido que la clienta confirma; la medicion consiste en contar los chats y los pedidos por codigo de referencia.

#### Scenario: What is stored
- **WHEN** el visitante entra con un codigo de referencia
- **THEN** lo unico que se recuerda en su navegador para medir es ese codigo, sin datos de la persona

#### Scenario: Reference reaches the web order
- **WHEN** la clienta entra por `/p/bota-andes?ref=live-nov`, agrega un par y confirma el pedido
- **THEN** el pedido queda con `ref` `live-nov` y la cookie del carrito no guarda la referencia ni datos de la persona
