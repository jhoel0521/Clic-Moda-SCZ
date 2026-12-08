# Spec Delta

## MODIFIED Requirements

### Requirement: Availability and prices use clear words
La tienda SHALL mostrar "Ultimas unidades" para `low` y "Agotada" para `out`, siempre con texto o icono ademas del color, y los precios como "Bs 349,90" con formato de Bolivia. MUST incluir en el pie un texto que diga que el nombre y el WhatsApp se usan para atender el pedido.

#### Scenario: Low stock wording
- **WHEN** una talla tiene `low`
- **THEN** se lee "Ultimas unidades" y no se muestra ninguna cantidad

#### Scenario: Footer data line
- **WHEN** el visitante mira el pie de cualquier pagina
- **THEN** lee "Usamos tu nombre y tu WhatsApp para atender tu pedido" y ya no lee "No guardamos datos personales."

### Requirement: The shop publishes a sitemap and robots file
La tienda SHALL publicar `/sitemap.xml` con la portada, el catalogo, contacto y cada producto publicado (con su fecha de actualizacion) y `/robots.txt` que lo referencia con la URL absoluta del sitio y MUST excluir `/carrito` y `/pedido/`. El sitemap MUST NOT incluir esas paginas.

#### Scenario: Sitemap content
- **WHEN** un rastreador pide `/sitemap.xml`
- **THEN** recibe una entrada por cada producto publicado y ninguna de uno inactivo

#### Scenario: Private pages excluded
- **WHEN** un rastreador pide `/robots.txt`
- **THEN** recibe `Disallow: /carrito` y `Disallow: /pedido/` ademas del enlace al sitemap

### Requirement: Browsing is fast and comfortable on a phone
La tienda SHALL poder usarse con una mano en 360 px sin desplazamiento horizontal, con objetivos tactiles de al menos 44 px, texto de al menos 16 px en campos y contraste AA, usando los colores de la marca configurada.

#### Scenario: 360 px
- **WHEN** el visitante abre el catalogo y un producto con nombre de 60 caracteres a 360 px
- **THEN** no hay desplazamiento horizontal

#### Scenario: Call to action always reachable on a phone
- **WHEN** el visitante esta en el detalle en un telefono
- **THEN** una barra fija de una sola fila, encima de la barra de navegacion inferior, muestra el precio con su nota y el boton "Agregar al carrito" (o "Elige tu talla", que lleva al selector, o "Preguntar cuándo vuelve" si todo esta agotado) sin tapar el contenido

### Requirement: Touch targets are large, separated and reachable
La tienda SHALL cumplir Fitts en un telefono: todo control mide al menos 44x44 px, con 8 px entre vecinos y 16 px entre acciones opuestas, y la navegacion principal y la accion principal estan en el tercio inferior.

#### Scenario: Every control is large enough
- **WHEN** se mide cada enlace y boton de las pantallas de inicio, catalogo, producto, contacto, carrito y pedido a 390 px
- **THEN** ninguno mide menos de 44 px de alto ni esta a menos de 8 px de otro

#### Scenario: Primary actions within reach
- **WHEN** el visitante esta en cualquier pantalla en un telefono
- **THEN** la barra de 5 pestanas (Inicio, Catalogo, Carrito, Contacto y WhatsApp) esta abajo y, en el producto, la barra de la accion principal va encima de ella

### Requirement: The flow explains how it ends
La tienda SHALL decir, en el detalle del producto y para todos los anchos, que ocurre al pedir: la clienta agrega al carrito, confirma el pedido con su nombre y su WhatsApp, sus pares quedan apartados un tiempo, paga por WhatsApp con el mensaje listo y coordinan la entrega a domicilio o el recojo (cierre del flujo, apogeo y final). Sin reglas de compra, la explicacion MUST omitir el tiempo del apartado.

#### Scenario: Phone product page
- **WHEN** el visitante esta en el detalle en un telefono y hay un numero de WhatsApp valido
- **THEN** ve la explicacion de lo que ocurre al pedir, sin depender del ancho de pantalla

#### Scenario: Hold time from the rules
- **WHEN** las reglas de compra dicen `holdSeconds` 1800
- **THEN** la explicacion dice que los pares quedan apartados 30 minutos

#### Scenario: Rules unavailable on the product page
- **WHEN** las reglas de compra no se pueden leer
- **THEN** la explicacion dice lo que ocurre al pedir sin nombrar un tiempo

## ADDED Requirements

### Requirement: The product page's primary action adds to the cart
En el detalle, la accion principal SHALL ser "Agregar al carrito" con la variante elegida, y "Consultar por WhatsApp" MUST quedar como accion secundaria, menos destacada. Sin talla elegida, la accion principal es "Elige tu talla" y el enlace de consulta no se muestra. Si todo el producto esta agotado, MUST NOT ofrecerse agregar y la accion principal es "Preguntar cuándo vuelve". Al cambiar la eleccion sin recargar, el formulario de agregar MUST tomar la variante nueva.

#### Scenario: Size chosen
- **WHEN** el visitante abre `/p/sandalia-mia?talla=37&color=Beige` con esa variante disponible
- **THEN** ve "Agregar al carrito" como boton principal y "Consultar por WhatsApp" como enlace secundario

#### Scenario: Everything sold out
- **WHEN** todas las tallas del producto estan agotadas
- **THEN** no hay boton de agregar y el boton principal es "Preguntar cuándo vuelve"

#### Scenario: The cart form follows the choice
- **WHEN** el visitante con JavaScript cambia de la talla 37 a la 38 sin recargar y toca "Agregar al carrito"
- **THEN** se agrega el SKU de la talla 38

#### Scenario: No size chosen yet
- **WHEN** el visitante abre `/p/sandalia-mia` sin talla elegida
- **THEN** el boton principal es "Elige tu talla", que lleva al selector, y no se muestra el enlace de consulta
