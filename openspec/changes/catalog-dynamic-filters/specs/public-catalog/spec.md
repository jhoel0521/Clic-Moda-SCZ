## MODIFIED Requirements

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

## ADDED Requirements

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
