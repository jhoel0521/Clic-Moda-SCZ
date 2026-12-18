# public-catalog Specification

## Purpose
Define qué productos y datos se publican sin sesión (solo lo vendible, con disponibilidad como estado y sin datos internos) y cómo se filtran, buscan y ordenan, para que cualquier visitante pueda consultar el catálogo de forma segura.

## Requirements

### Requirement: Only sellable products are public
El sistema SHALL publicar sin sesion unicamente los productos activos que tengan al menos una variante activa, y dentro de cada producto solo las variantes activas. MUST NOT publicar productos inactivos ni sus variantes inactivas.

#### Scenario: Inactive product
- **WHEN** un visitante pide el catalogo y un producto esta inactivo
- **THEN** ese producto no aparece ni en el listado ni por su slug (404)

#### Scenario: Inactive category
- **WHEN** la categoria de un producto esta inactiva
- **THEN** sus productos no se publican (ni en el listado ni por slug) y la categoria no aparece entre los filtros

#### Scenario: Inactive variant
- **WHEN** una variante de un producto activo esta inactiva
- **THEN** la talla y el color de esa variante no se muestran

### Requirement: The public catalog never exposes internal data
El sistema SHALL devolver al visitante solo nombre, slug, descripcion, categoria, fotos, el precio de cada variante, el menor precio del modelo con un indicador de que varia, variantes (talla, color, SKU, precio y disponibilidad) y fechas de actualizacion. MUST NOT devolver costos, ubicaciones del almacen, niveles de reposicion, cantidades exactas de stock, movimientos ni identificadores internos de stock.

#### Scenario: No internal fields
- **WHEN** un visitante consulta el listado o el detalle
- **THEN** la respuesta no contiene ubicacion, nivel de reposicion, cantidad en mano ni reservada

### Requirement: Availability is a status, not a count
El sistema SHALL informar la disponibilidad de cada variante como `in_stock`, `low` (de 1 a 3 unidades) o `out`, calculada con el disponible (en mano menos reservado), y MUST informar el mismo estado agregado por producto (`out` solo si todas sus variantes estan agotadas).

#### Scenario: Low stock
- **WHEN** una variante tiene 2 unidades disponibles
- **THEN** su disponibilidad es `low` y no se informa el numero 2

#### Scenario: Sold out product
- **WHEN** todas las variantes activas de un producto tienen 0 disponibles
- **THEN** el producto sigue publicado con disponibilidad `out`

### Requirement: The catalog can be filtered, searched and sorted
El sistema SHALL listar con paginacion (por omision 12, maximo 48), filtrar por categoria, talla, color, precio (`price=<min>-<max>` en Bs, limites incluidos), texto en el nombre y solo lo disponible, y ordenar por novedad o por precio del modelo. Los filtros de categoria, talla, color y precio SHALL poder repetirse (hasta 20 valores): dentro de un grupo se suma y entre grupos se cruza.

#### Scenario: Filter by size
- **WHEN** el visitante filtra por la talla 38
- **THEN** recibe solo productos con una variante activa de esa talla

#### Scenario: Several sizes
- **WHEN** el visitante pide `size=36&size=37`
- **THEN** recibe los productos que tienen una variante activa de la talla 36 o de la 37

#### Scenario: Unknown value
- **WHEN** el visitante pide una talla o un color que no existe
- **THEN** el sistema responde 200 sin productos

#### Scenario: Only available
- **WHEN** el visitante pide solo lo disponible
- **THEN** no recibe productos con disponibilidad `out`

#### Scenario: Price range
- **WHEN** el visitante pide `price=100-200`
- **THEN** recibe los productos con una variante activa de 100 a 200 Bs, ambos incluidos

#### Scenario: Page size limit
- **WHEN** el visitante pide 500 productos por pagina
- **THEN** el sistema devuelve como maximo 48 e indica el total

### Requirement: The filters can be discovered
El sistema SHALL ofrecer `GET /public/catalog/filters` con los mismos filtros del listado, y devolver `total`, `categories`, `sizes`, `colors`, `prices` y `availableCount`, cada opcion con su `count` de MODELOS. El conteo de una opcion SHALL aplicar los filtros de los otros grupos y no el propio; `total` SHALL coincidir con el del listado. MUST devolver tambien las opciones con conteo 0.

#### Scenario: Empty category
- **WHEN** una categoria no tiene productos publicados
- **THEN** no aparece entre los filtros

#### Scenario: Count ignores its own group
- **WHEN** el visitante marca la talla 36
- **THEN** las demas tallas siguen mostrando cuantos modelos sumarian y las categorias y colores cuentan solo modelos con talla 36

#### Scenario: Option at zero
- **WHEN** ningun modelo cumple los filtros actuales con una opcion
- **THEN** la opcion sigue en la respuesta con conteo 0

#### Scenario: Same total
- **WHEN** se piden el listado y `/filters` con los mismos filtros
- **THEN** ambos informan el mismo `total`

### Requirement: All published slugs can be listed cheaply
El sistema SHALL ofrecer una lectura liviana con todos los slugs publicados y su fecha de actualizacion (para el sitemap), sin paginar por el limite de 48 del listado.

#### Scenario: Large catalog
- **WHEN** hay mas de 48 productos publicados
- **THEN** la lectura liviana devuelve el slug y la fecha de todos

### Requirement: A product is found by its slug
El sistema SHALL devolver el detalle de un producto publicado por su slug, con todas sus fotos y variantes, y responder 404 si el slug no existe o el producto no esta publicado.

#### Scenario: Unknown slug
- **WHEN** el visitante pide un slug que no existe
- **THEN** el sistema responde 404

### Requirement: Public reads are cached briefly
El sistema SHALL responder las lecturas publicas con `ETag` y una cache de 15 segundos como maximo, de modo que un cambio de stock o de precio sea visible en menos de 60 segundos, y responder 304 sin cuerpo cuando el `ETag` coincide. La cache MUST distinguir cada consulta (filtros incluidos): el `ETag` es el del cuerpo de esa respuesta.

#### Scenario: Unchanged
- **WHEN** el visitante repite la peticion con el `ETag` recibido y nada cambio
- **THEN** el sistema responde 304

#### Scenario: Different query
- **WHEN** el visitante pide `/filters` con otro filtro
- **THEN** recibe otro cuerpo y otro `ETag`

#### Scenario: Stock changes
- **WHEN** el personal registra una salida y la cola de stock la procesa
- **THEN** la tienda muestra esa talla como `out` a mas tardar 30 segundos despues de procesada (cache de la API 15 s mas cache de la tienda 15 s)

### Requirement: Every variant carries its own price
El sistema SHALL devolver el precio propio de cada variante (talla y color) y, en cada producto, su menor precio y un indicador `priceVaries` que es verdadero cuando las variantes activas no cuestan lo mismo. MUST NOT dar por hecho un precio unico por modelo.

#### Scenario: Different prices
- **WHEN** la sandalia roja talla 36 cuesta 305 y la talla 37 cuesta 350
- **THEN** cada variante informa su precio y el producto informa 305 con `priceVaries` verdadero

#### Scenario: Same price
- **WHEN** todas las variantes cuestan lo mismo
- **THEN** `priceVaries` es falso

### Requirement: Filter options keep a stable order
El sistema SHALL ordenar las opciones sin depender de los filtros, para que la lista no salte: categorias por nombre, tallas por numero, colores por cantidad en el catalogo y luego nombre, precios de menor a mayor.

#### Scenario: Order does not change
- **WHEN** el visitante marca una talla
- **THEN** las opciones conservan el mismo orden y solo cambian sus conteos

### Requirement: Size, color, price and availability match the same variant
El sistema SHALL exigir que talla, color, precio y disponible se cumplan en la MISMA variante activa, tanto en el listado como en los conteos. Un valor desconocido MUST NOT ser un error y un `price` mal escrito MUST responder 400.

#### Scenario: Same variant
- **WHEN** el visitante pide talla 37 y color negro y un producto tiene un par 36 negro y un par 37 azul
- **THEN** ese producto no aparece

#### Scenario: Only available
- **WHEN** el visitante pide solo lo disponible junto con la talla 36
- **THEN** solo recibe productos con una variante activa talla 36 con unidades disponibles

#### Scenario: Malformed price
- **WHEN** el visitante pide `price=200-100` o `price=abc`
- **THEN** el sistema responde 400

### Requirement: Colors are grouped by family
El sistema SHALL agrupar el color (texto libre) por familia: la primera palabra si es un color base conocido; si no, el texto completo. MUST ignorar mayusculas, tildes y espacios de mas; la clave es un slug sin tildes y el nombre empieza con mayuscula y conserva la tilde. Una variante sin color MUST NOT crear opcion.

#### Scenario: Color family
- **WHEN** hay variantes "negro", "Negro charol" y "café chocolate"
- **THEN** hay una opcion `negro` (nombre "Negro") y una `cafe` (nombre "Café")

#### Scenario: Compound color filter
- **WHEN** el visitante filtra por el color `negro` y un producto tiene una variante "negro charol"
- **THEN** el producto aparece

### Requirement: Price brackets come from the whole catalog
El sistema SHALL calcular los tramos de precio del catalogo publicado completo, sin depender de los filtros: uno por precio si hay 5 distintos o menos y, si hay mas, hasta 5 tramos con limites redondos que no se pisan, cubren todo y no dejan ninguno vacio.

#### Scenario: Few prices
- **WHEN** el catalogo tiene 3 precios distintos
- **THEN** hay 3 tramos con minimo igual a maximo

#### Scenario: Many prices
- **WHEN** el catalogo tiene mas de 5 precios distintos
- **THEN** hay hasta 5 tramos contiguos, sin pisarse y todos con al menos un precio

### Requirement: Public photos carry their color
Cada foto del detalle y la foto de cada tarjeta SHALL traer `color`: el color de la foto tal como está en las variantes, o null si vale para todos.

#### Scenario: Detail with colors
- **WHEN** se pide un producto con una foto «Negro» y otra sin color
- **THEN** la primera trae `color` «Negro» y la segunda `color` null

### Requirement: A color filter shows the photo of that color
En un listado filtrado por color, la foto de cada producto SHALL ser la primera publicada cuyo color pertenece a una de las familias de color pedidas, las mismas que agrupan los colores del filtro. Si no hay ninguna, MUST ser la principal. Sin filtro de color MUST ser la principal.

#### Scenario: Filter by black
- **WHEN** un modelo tiene la foto principal «Vino» y otra «Negro charol», y se listan los productos negros
- **THEN** su tarjeta trae la foto «Negro charol»

#### Scenario: No photo of the filtered color
- **WHEN** un modelo tiene variantes negras pero solo una foto «Vino», y se listan los productos negros
- **THEN** su tarjeta trae la foto «Vino»
