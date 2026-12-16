## MODIFIED Requirements

### Requirement: The home page is a bento of tiles and groups
La portada SHALL abrir con un banner a todo el ancho del contenido, seguido de los grupos «Novedades» y «Categorías» (hasta 4 cada uno), el recuadro «Cómo comprar» y los recuadros de recojo y WhatsApp. El banner MUST traer el único enlace principal («Comprar ahora», hacia `/catalogo`); el recojo, WhatsApp y cada elemento de un grupo MUST ser un solo enlace; «Cómo comprar» MUST ser informativo (`section` con nombre, sin enlaces), y el orden del documento MUST coincidir con el orden visual.

#### Scenario: Home on a phone
- **WHEN** se abre la portada a 360 px con 9 productos y 5 categorías
- **THEN** el banner ocupa la primera fila a todo el ancho, no hay desplazamiento horizontal y cada enlace mide al menos 48 px de alto

#### Scenario: One link per tile
- **WHEN** se lee el HTML de la portada
- **THEN** el recojo, WhatsApp y cada elemento de un grupo es un `a` que no contiene otro `a` ni un `button`, y «Cómo comprar» es un `section` con `aria-labelledby` que no contiene enlaces

#### Scenario: One primary action
- **WHEN** se abre la portada a 360 px
- **THEN** «Comprar ahora» es el único elemento con el color de acción, se ve sin desplazar la pantalla y mide al menos 48 px de alto

#### Scenario: Reading order
- **WHEN** se recorre la portada con el tabulador a 360 px y a 1280 px
- **THEN** el foco pasa por el banner, las novedades, las categorías, recojo y WhatsApp (sin detenerse en «Cómo comprar»), y en cada ancho ese es el orden de sus esquinas superiores izquierdas

### Requirement: The bento survives missing data
La portada SHALL responder 200 aunque el catálogo no responda o no tenga productos, sin recuadros vacíos. Una categoría sin foto MUST mostrarse con el color suave de la marca y su nombre. Sin WhatsApp configurado, MUST NOT mostrar su recuadro. Sin dirección u horario de recojo, el recuadro MUST invitar a escribir para coordinar.

#### Scenario: Catalog down
- **WHEN** se abre la portada y el catálogo no responde
- **THEN** responde 200 con el banner, «Cómo comprar» y el recojo, sin novedades ni categorías

#### Scenario: Category without a photo
- **WHEN** una categoría no tiene ningún producto entre los 24 más nuevos
- **THEN** su elemento muestra su nombre sobre el color suave de la marca

#### Scenario: Pickup without address
- **WHEN** la configuración no tiene dirección de recojo
- **THEN** el recuadro de recojo dice «Escríbenos para coordinar el recojo»

## ADDED Requirements

### Requirement: The hero banner is real text over a fast photo
El banner SHALL llevar el texto como HTML (el `h1` con la marca y «Nueva colección», el lema y el botón «Comprar ahora»), con los adornos en CSS o SVG, y la foto sin letras ni logo. La foto MUST servirse en AVIF y WebP en varios anchos con `srcset`, con otro recorte en teléfono (texto arriba, zapatos debajo), con ancho y alto declarados para que no mueva el diseño (CLS 0), `fetchpriority="high"` y sin `loading="lazy"`, y con un `alt` que describa los zapatos.

#### Scenario: Phone composition
- **WHEN** se abre la portada a 360 px
- **THEN** el texto y el botón quedan arriba y la foto debajo, sin desplazamiento horizontal, y el botón se ve sin desplazar la pantalla

#### Scenario: Wide composition
- **WHEN** se abre la portada a 1280 px y a 1920 px
- **THEN** el texto queda a la izquierda y la foto a la derecha fundida con el fondo, sin letras dentro de la imagen

#### Scenario: Stable layout
- **WHEN** se mide la portada con Lighthouse móvil
- **THEN** el CLS es 0 y el rendimiento, 95 o más

#### Scenario: Heading for search engines
- **WHEN** se lee el `h1` de la portada
- **THEN** dice la marca y «Nueva colección», y el lema con el rubro y la ciudad aparece justo debajo

### Requirement: Form controls share one visual family
Los campos de texto, el campo de pares del carrito, los desplegables, las casillas, los botones de radio y los botones SHALL compartir radio, borde (contraste de 3:1 o más con el fondo), alto mínimo de 48 px y el foco de la marca, definidos en un solo lugar (`src/components/ui/`), sin que las páginas repitan esas clases.

#### Scenario: Same look in every form
- **WHEN** se comparan el campo de búsqueda, el desplegable cerrado, el campo de pares y el botón secundario
- **THEN** tienen el mismo radio, el mismo borde y al menos 48 px de alto

#### Scenario: Focus is visible
- **WHEN** el foco llega a un campo, desplegable, casilla o radio con el teclado
- **THEN** se ve el contorno de la marca
