# Spec Delta

## MODIFIED Requirements

### Requirement: The shop lists products with filters
La tienda SHALL mostrar en `/catalogo` los productos publicados en tarjetas con foto (la principal, o la del color filtrado si hay una), nombre, precio (con «Desde» si las tallas o colores cuestan distinto) y aviso de disponibilidad, en masonry, con filtros por categoría, talla, solo disponibles y orden, y paginación por enlaces de 24 en 24. MUST funcionar sin JavaScript (los filtros son enlaces y un formulario GET) y conservar los filtros en la URL.

#### Scenario: Shareable filters
- **WHEN** el visitante filtra por categoría y talla
- **THEN** la URL contiene esos filtros y al abrirla otra persona ve el mismo resultado

#### Scenario: No results
- **WHEN** ningún producto cumple los filtros
- **THEN** la tienda lo dice con un mensaje claro y ofrece quitar los filtros

#### Scenario: API unavailable
- **WHEN** la API no responde
- **THEN** la tienda muestra un mensaje de reintento y no una página rota

#### Scenario: Page size
- **WHEN** se abre `/catalogo` con 30 productos publicados
- **THEN** la página muestra 24 tarjetas y un enlace «Siguiente» a `/catalogo?pagina=2`

#### Scenario: Photo of the filtered color
- **WHEN** el visitante filtra por negro y un modelo tiene la foto principal «Vino» y otra «Negro»
- **THEN** su tarjeta muestra la foto «Negro»

### Requirement: A product page shows photos, sizes and price
La tienda SHALL mostrar en `/p/<slug>` la galeria de fotos (la principal primero, o la del color elegido si hay uno), el nombre, la descripcion, el precio en bolivianos de la variante elegida, el selector de talla y color con su disponibilidad y las tallas agotadas deshabilitadas. MUST responder 404 si el producto no esta publicado.

#### Scenario: Sold out size
- **WHEN** una talla esta agotada y el producto tiene otras tallas disponibles
- **THEN** esa talla no se muestra (la consulta de reposicion se hace por WhatsApp)

#### Scenario: Product without photos
- **WHEN** el producto no tiene fotos
- **THEN** la pagina muestra un recuadro de reemplazo con el nombre y no una imagen rota

#### Scenario: Selection in the URL
- **WHEN** el visitante elige talla 38 y color Negro
- **THEN** la eleccion queda en la URL (`?talla=38&color=Negro`) y funciona sin JavaScript

#### Scenario: Gallery without JavaScript
- **WHEN** el visitante no tiene JavaScript
- **THEN** ve todas las fotos en columna y puede elegir talla con el formulario

#### Scenario: Color in the URL
- **WHEN** el visitante abre `/p/<slug>?color=Beige` y el producto tiene una foto «Beige» que no es la principal
- **THEN** la foto «Beige» es la primera de la galeria, tambien sin JavaScript

### Requirement: Each card is a single touch target
La tienda SHALL mostrar cada tarjeta como **un solo objetivo táctil** que abre el detalle con la variante mas barata que se pueda comprar ya elegida (entre las de igual precio, la del color de su foto), mostrando su precio, su color y su talla y un resumen en texto de lo disponible. MUST NOT ofrecer tallas ni colores como controles dentro de la tarjeta (se eligen en el detalle).

#### Scenario: Card content
- **WHEN** un modelo tiene la sandalia roja talla 36 a 305 y la talla 37 a 350, y otro color
- **THEN** la tarjeta muestra "Bs 305,00", "Rojo · Talla 36" y "2 colores · Tallas 36, 37", y toda ella lleva a `/p/<slug>?talla=36&color=Rojo`

#### Scenario: Sold out sizes and colors
- **WHEN** una talla o un color esta agotado y quedan otros disponibles
- **THEN** el resumen no los cuenta; si todo el modelo esta agotado, la tarjeta no resume nada y lleva al detalle sin elegir

#### Scenario: Same price in every color
- **WHEN** un modelo cuesta lo mismo en «Negro» y «Vino», los dos se pueden comprar y la foto de la tarjeta es «Vino»
- **THEN** la tarjeta lleva al detalle con «Vino» elegido

#### Scenario: Photo color costs more
- **WHEN** la foto de la tarjeta es «Vino», que cuesta 350, y «Negro» cuesta 305
- **THEN** la tarjeta muestra "Bs 305,00" y lleva al detalle con «Negro» elegido

## ADDED Requirements

### Requirement: The gallery follows the chosen color
Al elegir un color, la galería SHALL mostrar la primera foto de ese color sin recargar ni mover la página. Si ninguna foto tiene ese color, MUST quedarse donde está. La posición de la foto MUST nombrar su color, en minúsculas, si lo tiene («Foto 2 de 5, beige»). Elegir una foto MUST NOT cambiar el color elegido.

#### Scenario: Choose another color
- **WHEN** el visitante ve la foto «Negro» y elige el color «Beige», que tiene foto
- **THEN** la galería muestra la foto «Beige» y dice su posición y «beige»

#### Scenario: Color without a photo
- **WHEN** el visitante elige un color que no tiene foto
- **THEN** la galería no se mueve y el nombre del color de la foto que se ve sigue en el texto de la posición

#### Scenario: Browsing photos keeps the choice
- **WHEN** el visitante eligió «Beige» y pasa a la foto «Negro» con las miniaturas
- **THEN** el color elegido sigue siendo «Beige»

#### Scenario: Reduced motion
- **WHEN** el sistema del visitante pide menos movimiento
- **THEN** la foto cambia sin animación
