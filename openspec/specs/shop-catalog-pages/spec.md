# shop-catalog-pages Specification

## Purpose
Define las páginas públicas de la tienda (listado con filtros, detalle con fotos, tallas y precio, sitemap y navegación) para que el visitante pueda explorar el catálogo y elegir un producto cómodamente, también desde el teléfono.

## Requirements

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

### Requirement: The size and color selector is accessible
La tienda SHALL presentar la talla y el color como grupos con titulo, con opciones de al menos 44 px, con 8 px entre ellas, todas del mismo tamano y estilo (pildoras), y MUST poder usarse solo con teclado con foco visible.

#### Scenario: Sold out option
- **WHEN** todas las tallas del producto estan agotadas
- **THEN** se muestran desactivadas con el texto "Agotada" (no dependen solo del color ni del tachado) y el boton pregunta cuando vuelve

#### Scenario: Keyboard
- **WHEN** el visitante usa solo el teclado
- **THEN** puede recorrer las opciones, elegir una y ver el foco en todo momento

#### Scenario: Selected option is filled
- **WHEN** el visitante elige una talla o un color
- **THEN** la opcion elegida se rellena (no solo cambia de color) y cada color lleva su nombre en texto junto a su circulo

#### Scenario: Status never changes an option
- **WHEN** una talla esta en ultimas unidades
- **THEN** la opcion mantiene su tamano y lo indica con un punto en la esquina y una leyenda "Ultimas unidades"; la disponibilidad de la variante elegida se lee junto al precio

### Requirement: Filters stay out of the way on a phone
La tienda SHALL mostrar en un telefono los filtros dentro de un panel plegable con el resumen "Filtrar (N)", los filtros activos como chips que se quitan con un toque, la cantidad de productos y el orden, y MUST conservar los filtros en los enlaces de paginacion (`rel="prev"` y `rel="next"`).

#### Scenario: Active filters
- **WHEN** hay dos filtros activos
- **THEN** el panel dice "Filtrar (2)" y cada filtro se ve como un chip que se quita con un toque

### Requirement: The gallery has controls and text alternatives
La tienda SHALL ofrecer en la galeria botones "Foto anterior" y "Foto siguiente" ademas de deslizar, miniaturas tocables, el texto alternativo de cada imagen (o "<producto>, foto N de M" si falta) y el anuncio de la posicion de la foto activa.

#### Scenario: Without swiping
- **WHEN** el visitante no puede deslizar
- **THEN** cambia de foto con los botones o las miniaturas

### Requirement: Availability and prices use clear words
La tienda SHALL mostrar "Ultimas unidades" para `low` y "Agotada" para `out`, siempre con texto o icono ademas del color, y los precios como "Bs 349,90" con formato de Bolivia. MUST incluir en el pie un texto que diga que el nombre y el WhatsApp se usan para atender el pedido.

#### Scenario: Low stock wording
- **WHEN** una talla tiene `low`
- **THEN** se lee "Ultimas unidades" y no se muestra ninguna cantidad

#### Scenario: Footer data line
- **WHEN** el visitante mira el pie de cualquier pagina
- **THEN** lee "Usamos tu nombre y tu WhatsApp para atender tu pedido" y ya no lee "No guardamos datos personales."

### Requirement: The fixed bar never hides focus
La tienda SHALL dejar en el detalle un margen inferior igual a la altura de la barra fija y un `scroll-padding-bottom` equivalente para que el elemento enfocado nunca quede detras de ella, y el ancla "Elige tu talla" MUST llevar el foco al selector.

#### Scenario: Tabbing to the end
- **WHEN** el visitante tabula hasta el ultimo elemento del detalle
- **THEN** el elemento enfocado queda visible por encima de la barra

### Requirement: Images are sized to avoid layout shifts
La tienda SHALL declarar ancho y alto en cada imagen, cargar con carga diferida las que estan fuera de la primera pantalla y priorizar la foto principal del detalle, de modo que la pagina no se desplace al cargar.

#### Scenario: Card images
- **WHEN** se carga el catalogo
- **THEN** cada tarjeta reserva el espacio de su foto antes de que cargue

### Requirement: Each product has its own search and share tags
La tienda SHALL emitir para cada producto, en el HTML del servidor, titulo, descripcion, URL canonica (siempre `/p/<slug>`, sin `talla`, `color` ni `ref`), `og:image` con el formato `link` de su foto principal (o la imagen de compartir de la tienda si no tiene fotos), `og:title` y `twitter:title` con el nombre y el precio, y datos estructurados `Product` con nombre, imagenes, descripcion, SKU, precio en BOB y disponibilidad. MUST NOT emitir `noindex` en paginas publicadas.

#### Scenario: Structured data
- **WHEN** un rastreador pide la pagina de un producto
- **THEN** el HTML trae un bloque JSON-LD `Product` con la oferta y la disponibilidad

#### Scenario: Hostile name in structured data
- **WHEN** el nombre del producto contiene `</script>` u otro HTML
- **THEN** el bloque JSON-LD sigue siendo valido y no se sale de su etiqueta

#### Scenario: Description fallback
- **WHEN** el producto no tiene descripcion
- **THEN** la descripcion de busqueda se arma con su nombre, categoria y precio

#### Scenario: Share title with the price
- **WHEN** WhatsApp pide `/p/sandalia-mia` de un producto «Sandalia Mia» con descripcion propia y todas sus variantes a Bs 280
- **THEN** `og:title` y `twitter:title` son «Sandalia Mia · Bs 280,00», y `<title>` sigue siendo «Sandalia Mia · <marca>»

#### Scenario: Prices that vary
- **WHEN** las variantes de un producto cuestan distinto y su precio mas bajo es Bs 305
- **THEN** `og:title` es «<nombre> · Desde Bs 305,00»

### Requirement: The shop publishes a sitemap and robots file
La tienda SHALL publicar `/sitemap.xml` con la portada, el catalogo, contacto y cada producto publicado (con su fecha de actualizacion) y `/robots.txt` que lo referencia con la URL absoluta del sitio y MUST excluir `/carrito`, `/pedido/` y `/cuenta`. El sitemap MUST NOT incluir esas paginas.

#### Scenario: Sitemap content
- **WHEN** un rastreador pide `/sitemap.xml`
- **THEN** recibe una entrada por cada producto publicado y ninguna de uno inactivo

#### Scenario: Private pages excluded
- **WHEN** un rastreador pide `/robots.txt`
- **THEN** recibe `Disallow: /carrito`, `Disallow: /pedido/` y `Disallow: /cuenta` ademas del enlace al sitemap

### Requirement: Browsing is fast and comfortable on a phone
La tienda SHALL poder usarse con una mano en 360 px sin desplazamiento horizontal, con objetivos tactiles de al menos 44 px, texto de al menos 16 px en campos y contraste AA, usando los colores de la marca configurada.

#### Scenario: 360 px
- **WHEN** el visitante abre el catalogo y un producto con nombre de 60 caracteres a 360 px
- **THEN** no hay desplazamiento horizontal

#### Scenario: Call to action always reachable on a phone
- **WHEN** el visitante esta en el detalle en un telefono
- **THEN** una barra fija de una sola fila, encima de la barra de navegacion inferior, muestra el precio con su nota y el boton "Agregar al carrito" (o "Elige tu talla", que lleva al selector, o "Preguntar cuándo vuelve" si todo esta agotado) sin tapar el contenido

### Requirement: Navigation reaches the catalog
La tienda SHALL enlazar el catálogo desde la cabecera, el pie y la portada, y la portada MUST mostrar los productos más nuevos dentro de su bento.

#### Scenario: Home
- **WHEN** el visitante abre la portada
- **THEN** ve los productos más nuevos y un enlace a todo el catálogo

### Requirement: The price always says what it applies to
La tienda SHALL mostrar el precio junto a una nota que diga a que aplica, aunque todas las variantes cuesten lo mismo. MUST mostrar el precio de cada opcion cuando los precios difieren, repetirlo en la barra fija del telefono e incluir en el mensaje de WhatsApp el de la variante elegida; los datos estructurados SHALL llevar el de cada variante.

#### Scenario: Chosen variant
- **WHEN** el visitante elige la talla 37 en rojo y esa variante cuesta 350
- **THEN** ve "Bs 350,00" con la nota "Talla 37 · Rojo" y el mensaje de WhatsApp incluye "Precio: Bs 350,00"

#### Scenario: Not chosen yet, prices differ
- **WHEN** el visitante abre un producto cuyas tallas cuestan distinto y aun no elige
- **THEN** ve "Desde Bs 305,00" y la invitacion a elegir talla y color

#### Scenario: Same price everywhere
- **WHEN** todas las variantes cuestan lo mismo
- **THEN** ve el precio con la nota "El mismo precio en todas las tallas y colores"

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

### Requirement: Choosing a size or color does not reload the page
Con JavaScript, la tienda SHALL aplicar la talla o el color elegidos sin recargar la pagina: actualiza el precio y su nota, el selector y los botones de consulta, y la URL con la eleccion, sin mover el desplazamiento ni perder el foco. Si la actualizacion falla, SHALL navegar a esa URL. Sin JavaScript, la eleccion SHALL aplicarse con el formulario GET. Si al cambiar de talla queda un solo color disponible y el grupo de color se oculta, la tienda MUST conservar el color elegido.

#### Scenario: Change size on a phone
- **WHEN** el visitante toca otra talla con la pagina desplazada hacia abajo
- **THEN** el precio, la nota y el boton se actualizan, la URL cambia a `?talla=…` y la pantalla no salta

#### Scenario: Update fails
- **WHEN** la peticion de actualizacion falla
- **THEN** la pagina navega a la URL de la eleccion (recarga normal)

#### Scenario: Single remaining color
- **WHEN** el color elegido es el unico disponible para la nueva talla
- **THEN** el grupo de color se oculta pero la eleccion se conserva en la URL

### Requirement: Touch targets are large, separated and reachable
La tienda SHALL cumplir Fitts en un telefono: todo control mide al menos 44x44 px, con 8 px entre vecinos y 16 px entre acciones opuestas, y la navegacion principal y la accion principal estan en el tercio inferior.

#### Scenario: Every control is large enough
- **WHEN** se mide cada enlace y boton de las pantallas de inicio, catalogo, producto, contacto, carrito y pedido a 390 px
- **THEN** ninguno mide menos de 44 px de alto ni esta a menos de 8 px de otro

#### Scenario: Primary actions within reach
- **WHEN** el visitante esta en cualquier pantalla en un telefono
- **THEN** la barra de 5 pestanas (Inicio, Catalogo, Carrito, Contacto y WhatsApp) esta abajo y, en el producto, la barra de la accion principal va encima de ella

### Requirement: Each screen offers few options and one primary action
La tienda SHALL cumplir Hick: como maximo 7 opciones principales visibles por nivel (cabecera, barra inferior, filtros, tarjetas) y una sola accion principal dominante por vista.

#### Scenario: Options per level
- **WHEN** se cuentan los controles visibles de cada nivel en una pantalla
- **THEN** ningun nivel pasa de 7 y cada tarjeta ofrece una sola accion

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

### Requirement: The product page saves the product to the list
El detalle SHALL ofrecer «Guardar en mi lista», o «Quitar de mi lista» si ya está guardado, como formulario `POST` con el mismo estilo secundario que «Consultar por WhatsApp». Sin sesión, MUST llevar a `/cuenta/entrar?volver=/p/<slug>` sin guardar nada. El detalle MUST preguntar a la API solo con la cookie de sesión y, con ella, responder `Cache-Control: private, no-store`.

#### Scenario: Save with a session
- **WHEN** una clienta con sesión toca «Guardar en mi lista» en `/p/sandalia-mia`
- **THEN** vuelve al mismo producto con «Quitar de mi lista» y el producto está en `/cuenta/deseos`

#### Scenario: Save without a session
- **WHEN** una visita sin sesión toca «Guardar en mi lista» en `/p/sandalia-mia`
- **THEN** llega a `/cuenta/entrar?volver=/p/sandalia-mia` y, después de entrar, vuelve al producto con «Guardar en mi lista»

#### Scenario: Secondary action
- **WHEN** el detalle muestra «Agregar al carrito» y «Guardar en mi lista»
- **THEN** «Agregar al carrito» es el botón principal y «Guardar en mi lista» usa el estilo de «Consultar por WhatsApp»

#### Scenario: Product page with a session
- **WHEN** se pide `/p/sandalia-mia` con la cookie de sesión
- **THEN** la respuesta trae `Cache-Control: private, no-store`; sin la cookie, la cabecera es la de siempre

#### Scenario: List full on the product page
- **WHEN** la API responde 422 al guardar
- **THEN** el detalle muestra «Tu lista llegó a 100 productos. Quita alguno para guardar otro» junto al botón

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
