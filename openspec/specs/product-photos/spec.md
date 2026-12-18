# product-photos Specification

## Purpose
Define cómo se asocian, ordenan y gestionan las fotos de un producto (hasta 8, tomadas del módulo de imágenes) para que el Gerente pueda elegir la foto principal sin que borrar una imagen rompa el producto.

## Requirements

### Requirement: A product has ordered photos chosen from the media module
El sistema SHALL permitir asociar a un producto hasta 8 fotos del modulo de imagenes, en un orden definido, donde la primera es la foto principal. MUST guardar solo la referencia a cada imagen (no copiarla) y rechazar una imagen que no exista o no este publicada.

#### Scenario: Photos in order
- **WHEN** el Gerente guarda las fotos A, B y C de un producto
- **THEN** el producto devuelve A, B y C en ese orden y A es la principal

#### Scenario: Unknown image
- **WHEN** el Gerente intenta guardar una foto que no existe o no esta publicada
- **THEN** el sistema rechaza el cambio indicando que imagen falla y no modifica las fotos del producto

#### Scenario: Too many photos
- **WHEN** el Gerente intenta guardar 9 fotos
- **THEN** el sistema lo rechaza indicando el maximo de 8

### Requirement: Photos are replaced as a whole and never repeated
El sistema SHALL reemplazar la lista completa de fotos en cada guardado, MUST rechazar la misma imagen dos veces en un producto y permitir dejar el producto sin fotos.

#### Scenario: Reorder
- **WHEN** el Gerente guarda las fotos en el orden C, A
- **THEN** el producto queda con C como principal y B ya no aparece

#### Scenario: Duplicate photo
- **WHEN** la lista trae la misma imagen dos veces
- **THEN** el sistema la rechaza indicando la repeticion

### Requirement: Only the Manager manages product photos
El sistema SHALL permitir cambiar las fotos de un producto solo al Gerente y MUST permitir verlas a todo el personal con el detalle del producto.

#### Scenario: Another role
- **WHEN** Despacho o Atencion intenta cambiar las fotos
- **THEN** el sistema responde 403 y no cambia nada

### Requirement: Deleting an image does not break the product
El sistema SHALL omitir de un producto la foto cuya imagen se borro del modulo de imagenes, sin error, y MUST pasar a ser principal la siguiente foto restante.

#### Scenario: Main photo deleted
- **WHEN** se borra la imagen principal de un producto que tiene otra foto
- **THEN** el producto sigue disponible y la siguiente foto pasa a ser la principal

### Requirement: The photo editor is clear and announces changes
El panel de administracion SHALL marcar la foto principal con la etiqueta "Principal", anunciar cada cambio de orden (por ejemplo "Foto movida a la posicion 2"), mostrar "Guardando..." sin permitir doble envio, aclarar que quitar una foto del producto no borra la imagen del modulo de imagenes y mostrar el error de la imagen que falla.

#### Scenario: Reordering
- **WHEN** el Gerente mueve una foto con los botones
- **THEN** el panel anuncia su nueva posicion y la etiqueta "Principal" sigue a la primera foto

#### Scenario: Removing a photo
- **WHEN** el Gerente quita una foto del producto
- **THEN** la imagen sigue existiendo en el modulo de imagenes y se puede volver a elegir

#### Scenario: Opposite actions are separated
- **WHEN** el Gerente ve los botones de una foto (subir, bajar, quitar)
- **THEN** cada boton mide al menos 44 px, hay al menos 8 px entre ellos y 16 px entre mover y quitar

#### Scenario: How the flow ends
- **WHEN** el Gerente guarda las fotos
- **THEN** el panel anuncia que se guardaron y que las fotos quitadas siguen disponibles en el modulo de imagenes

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
