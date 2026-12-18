# Spec Delta

## ADDED Requirements

### Requirement: A photo can carry a color of its product
Cada foto de un producto SHALL poder llevar uno de los colores de sus variantes, o ninguno, que significa «todos los colores». El sistema MUST guardar el color tal como está escrito en la variante, sin distinguir mayúsculas ni espacios al borde al recibirlo (las tildes cuentan), y rechazar con 422 en `photos.<posición>.color` un color que el producto no tiene, sin cambiar las fotos. Varias fotos MUST poder llevar el mismo color.

#### Scenario: Photos with colors
- **WHEN** el Gerente guarda las fotos A «Negro», B «Beige» y C sin color de un producto con esos dos colores
- **THEN** el producto devuelve A, B y C en ese orden, cada una con su color, y C sin color

#### Scenario: Color of another product
- **WHEN** el Gerente guarda una foto con el color «Rojo» en un producto que no lo tiene
- **THEN** recibe 422 en `photos.0.color` con «Ese color no es de este producto» y las fotos no cambian

#### Scenario: Photos saved before this change
- **WHEN** se lee un producto cuyas fotos se guardaron antes de existir el color
- **THEN** todas vienen sin color y en su mismo orden

#### Scenario: Color in other case
- **WHEN** el Gerente guarda una foto con «beige» y la variante dice «Beige»
- **THEN** la foto queda con «Beige»

#### Scenario: Two spellings of one color
- **WHEN** una talla dice «Negro» y otra «negro», y el Gerente guarda una foto con «negro»
- **THEN** la foto queda con «negro»

#### Scenario: Old request shape
- **WHEN** se guardan las fotos con la forma anterior, `mediaIds`
- **THEN** recibe 400 y las fotos no cambian

### Requirement: A photo keeps up with a renamed color
Si al cambiar el color de una variante ninguna otra queda con el color anterior, las fotos de ese color SHALL pasar al color nuevo, o quedar sin color si la variante quedó sin él. Mientras otra variante conserve el color anterior, las fotos MUST NOT cambiar.

#### Scenario: Last variant renamed
- **WHEN** un producto tiene dos tallas «Cafe» y una foto «Cafe», y el Gerente cambia las dos a «Café»
- **THEN** después del primer cambio la foto sigue en «Cafe» y después del segundo queda en «Café»

### Requirement: The photo editor sets the color of each photo
El editor de fotos SHALL ofrecer en cada foto la lista «Color de la foto» con «Todos los colores» y los colores del producto, con una opción ya elegida. Cambiarla MUST habilitar «Guardar fotos». Un error de color MUST decir qué foto falla. Un producto sin colores MUST NOT mostrar la lista.

#### Scenario: Set the color from the panel
- **WHEN** el Gerente elige «Beige» en la segunda foto y toca «Guardar fotos»
- **THEN** el panel dice «Fotos guardadas» y al volver a abrir el producto la segunda foto tiene «Beige»

#### Scenario: Product without colors
- **WHEN** el Gerente abre las fotos de un producto cuyas variantes no tienen color
- **THEN** no ve la lista de colores

#### Scenario: Photo editor on a phone
- **WHEN** el Gerente abre el editor en un teléfono de 360 px
- **THEN** la lista de color y los botones de cada foto miden al menos 44 px, no se enciman y la página no se desborda
