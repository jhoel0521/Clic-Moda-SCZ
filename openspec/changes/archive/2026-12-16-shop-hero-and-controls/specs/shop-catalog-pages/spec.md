## ADDED Requirements

### Requirement: Catalog filters are checkboxes with counts that update dynamically
Los filtros del catálogo SHALL ser grupos plegables de casillas reales (Categoría, Talla, Color, Precio) más «Solo disponibles», cada opción con su cantidad («Negro (12)»), sin desplegables. Cada grupo MUST repetir su clave en la URL (`?talla=36&talla=37&color=negro&precio=100-130`), y los enlaces con un solo valor MUST seguir funcionando. Las cantidades MUST venir de `/public/catalog/filters` con los demás grupos aplicados.

#### Scenario: Several sizes in one group

#### Scenario: Several sizes in one group
- **WHEN** se marcan las tallas 36 y 37
- **THEN** la URL lleva `talla=36&talla=37`, el total y las cantidades se actualizan sin recargar y hay un chip por talla más «Quitar todo»

### Requirement: Filter options hide, dim and fold by their counts
Las opciones en 0 SHALL esconderse en Categoría, Color y Precio salvo que estén marcadas, y las tallas en 0 SHALL quedarse atenuadas y sin poder marcarse. Con más de 7 opciones SHALL verse 7 y «Ver más»; una opción marcada MUST NOT quedar escondida. El color SHALL llevar su muestra circular y el precio SHALL decir «Bs 100» si el mínimo y el máximo coinciden o «Bs 100 a 130» si no.

#### Scenario: Option falls to zero
- **WHEN** al marcar una categoría un color queda en 0
- **THEN** ese color se esconde, salvo que estuviera marcado

#### Scenario: More than 7 options
- **WHEN** un grupo tiene 9 opciones y ninguna marcada más allá de la séptima
- **THEN** se ven 7 y «Ver más (2)», que muestra las demás

### Requirement: Filters apply instantly on desktop and in a full-height panel on phone
En computadora los filtros SHALL ir en una columna a la izquierda con los grupos abiertos y aplicarse al instante, sin botón «Aplicar». En el teléfono SHALL haber un botón «Filtrar (N)» que abre un `<dialog>` de alto completo con foco atrapado, cierre con Escape y con el botón Atrás del teléfono, grupos Talla y Categoría abiertos y un pie fijo con «Limpiar» y «Ver N modelos» (N en vivo). 
#### Scenario: Phone panel
- **WHEN** en 390 px se toca «Filtrar», se marca una talla y se toca «Ver N modelos»
- **THEN** el panel se cierra, los resultados y la URL reflejan la talla y el botón dice «Filtrar (1)»

### Requirement: Live filter updates keep the page steady
La actualización MUST cancelar la petición anterior, dejar los resultados visibles mientras carga, no mover la lista ni el foco, anunciar el total a los lectores de pantalla, restaurar el estado con Atrás y Adelante, y ante un fallo de red conservar lo que había y ofrecer reintentar (con el panel abierto, el aviso y su botón se muestran dentro del panel).

#### Scenario: Network failure
- **WHEN** se marca una casilla y la red está cortada
- **THEN** los resultados anteriores siguen, aparece un aviso con «Reintentar» y al reintentar se aplica

### Requirement: Filters work without JavaScript
Sin JavaScript los filtros SHALL ser un formulario GET con un botón «Aplicar filtros», con el mismo resultado que con JavaScript.

#### Scenario: Without JavaScript
- **WHEN** se marcan dos categorías y se pulsa «Aplicar filtros»
- **THEN** la URL repite `categoria=` dos veces y la lista muestra ambas

### Requirement: Sort and search sit above the results
«Ordenar por» (con el desplegable de marca `ui/Select`) y la búsqueda SHALL ir arriba de los resultados, fuera de los filtros, y conservar los filtros marcados. La paginación, la carga continua y los chips MUST conservar todos los filtros. Una página filtrada con más de un valor en algún grupo SHALL llevar `noindex, follow` con canónica a `/catalogo`.

#### Scenario: Noindex
- **WHEN** se abre `/catalogo?talla=36&talla=37`
- **THEN** la página lleva `noindex, follow` y su canónica es `/catalogo`
