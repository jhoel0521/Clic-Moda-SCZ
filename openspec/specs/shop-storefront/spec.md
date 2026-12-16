# shop-storefront Specification

## Purpose

Dar a la tienda la portada en bento y el catálogo en masonry que sigue cargando al bajar, que pide la hoja de ruta, con el estilo visual de la demo aprobada, sin perder que funcione sin JavaScript, que cargue rápido en un teléfono y que se encuentre en los buscadores.

## Requirements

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

### Requirement: The bento tells how to buy
El recuadro «Cómo comprar» SHALL decir los tres pasos de la línea de venta: elegir modelo, talla y color; confirmar el pedido para que los pares queden apartados; y pagar por WhatsApp con entrega a domicilio o recojo.

#### Scenario: Steps
- **WHEN** se abre la portada
- **THEN** «Cómo comprar» dice esos tres pasos en ese orden y no dice «Consúltanos por WhatsApp» como forma de comprar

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

### Requirement: The catalog is a masonry without gaps
El catálogo SHALL agrupar las tarjetas en bloques de cuatro de dos alturas que encajan en dos columnas sin huecos: la primera y la cuarta altas, la segunda y la tercera bajas. MUST reservar el alto de cada foto antes de que cargue y mostrar en cada tarjeta, alta o baja, el mismo contenido que exige la tarjeta del catálogo.

#### Scenario: Block of four
- **WHEN** se abre `/catalogo` a 360 px con 8 productos
- **THEN** se ven dos bloques de cuatro tarjetas y las dos columnas de cada bloque terminan a la misma altura, con 2 px de diferencia como máximo

#### Scenario: Wide screen
- **WHEN** se abre `/catalogo` a 768 px y a 1280 px
- **THEN** a 768 px se ve un bloque por fila (dos columnas de tarjetas) y a 1280 px dos bloques por fila (cuatro columnas)

#### Scenario: Last block incomplete
- **WHEN** la última página tiene 2 productos
- **THEN** el último bloque tiene esas 2 tarjetas, alta y baja, y no deja recuadros vacíos

#### Scenario: Card content in both shapes
- **WHEN** una tarjeta alta y una baja muestran un modelo con variante destacada «Rojo · Talla 36» y «2 colores · Tallas 36, 37»
- **THEN** las dos muestran las dos líneas, el nombre, la categoría y el precio

### Requirement: The masonry keeps reading order
El orden del documento de las tarjetas SHALL ser el orden del catálogo, y el recorrido con el tabulador MUST seguir el orden en que se ven: dentro de cada bloque, arriba a la izquierda, arriba a la derecha, abajo a la izquierda y abajo a la derecha.

#### Scenario: Price order
- **WHEN** se abre `/catalogo?orden=precio-asc` y se recorre con el tabulador
- **THEN** las tarjetas reciben el foco de menor a mayor precio

### Requirement: The catalog keeps loading on scroll
Con JavaScript, al acercarse al final de la lista el catálogo SHALL traer la página siguiente con los mismos filtros y agregarla al final. Las tarjetas que ya estaban MUST NOT moverse, y la URL MUST cambiar a la última página cargada.

#### Scenario: Next page appended
- **WHEN** una visita con JavaScript baja hasta el final de la página 1 de un catálogo de 30 productos
- **THEN** aparecen 6 tarjetas más debajo, las 24 primeras siguen en su lugar y la URL pasa a `/catalogo?pagina=2`

#### Scenario: Filters kept
- **WHEN** una visita filtrada por `categoria=botas` baja hasta el final
- **THEN** las tarjetas nuevas son solo botas

#### Scenario: End of catalog
- **WHEN** ya se cargó la última página
- **THEN** no se pide otra, desaparece el control de cargar más y se lee «Viste los N modelos.» con «Volver arriba»

### Requirement: Loading more is announced and never traps the footer
Cada carga SHALL anunciarse en una región de estado («Se agregaron 6 modelos. Ves 30 de 30.») sin mover el foco, con el total del catálogo filtrado. Después de tres cargas automáticas seguidas, la siguiente MUST esperar un toque en «Ver más modelos». Una carga que falla MUST dejar un botón «Reintentar».

#### Scenario: Loading
- **WHEN** la página siguiente tarda en llegar
- **THEN** se lee «Cargando más modelos…» donde va a aparecer y el botón «Ver más modelos», si está, no se puede volver a tocar hasta la respuesta

#### Scenario: Focus after a tap
- **WHEN** se toca «Ver más modelos» con el teclado y llega la página
- **THEN** el foco pasa al enlace de la primera tarjeta nueva; en una carga automática el foco no se mueve

#### Scenario: Announcement
- **WHEN** se agrega una página
- **THEN** la región de estado dice cuántos modelos se agregaron y cuántos se ven del total

#### Scenario: Footer reachable
- **WHEN** una visita ya provocó tres cargas automáticas y sigue bajando
- **THEN** ve el botón «Ver más modelos» y debajo el pie de la tienda

#### Scenario: Failed load
- **WHEN** la página siguiente no llega
- **THEN** aparece «No pudimos cargar más modelos» con un botón «Reintentar», y las tarjetas cargadas siguen ahí

### Requirement: The whole catalog is reachable without JavaScript
Sin JavaScript, la paginación por enlaces SHALL recorrer todas las páginas del catálogo con sus filtros, con «Anterior», «Siguiente» y el número de página, y desde la página 2 MUST ofrecer arriba de la lista «Ver modelos anteriores».

#### Scenario: Walk every page
- **WHEN** se siguen los enlaces «Siguiente» del HTML del servidor desde `/catalogo` en un catálogo de 50 productos
- **THEN** se pasa por 3 páginas, se ven las 50 tarjetas una sola vez y la última página no tiene «Siguiente»

#### Scenario: Earlier models
- **WHEN** se abre `/catalogo?pagina=2`
- **THEN** arriba de la lista hay un enlace «Ver modelos anteriores» a `/catalogo`

### Requirement: The page fragment is not indexed
La ruta que entrega una página del catálogo para la carga continua SHALL devolver solo las tarjetas, el total y el enlace a la página siguiente, con `X-Robots-Tag: noindex`, y `robots.txt` MUST excluirla.

#### Scenario: Fragment headers
- **WHEN** se pide `/catalogo/mas?pagina=2`
- **THEN** responde 200 con `X-Robots-Tag: noindex`, sin cabecera ni pie de la tienda

#### Scenario: Page past the end
- **WHEN** se pide `/catalogo/mas?pagina=99` en un catálogo de 30 productos
- **THEN** responde 200 sin tarjetas y sin enlace a la página siguiente

#### Scenario: Robots excludes the fragment
- **WHEN** un rastreador pide `/robots.txt`
- **THEN** lee `Disallow: /catalogo/mas`

### Requirement: Returning from a product keeps the place
El catálogo MUST NOT impedir que el navegador guarde la página al salir (sin `Cache-Control: no-store` ni manejadores de `unload`), para que volver desde un producto deje la lista y la posición como estaban.

#### Scenario: Back from a product
- **WHEN** una visita con JavaScript carga dos páginas, abre un producto y vuelve atrás
- **THEN** ve las mismas tarjetas y la misma posición, y Lighthouse no informa que la página impida guardarla al volver

### Requirement: The storefront meets its performance budget
Medidas con Lighthouse de Chrome en perfil móvil, mediana de 3 corridas por métrica contra la tienda construida con el catálogo y las fotos de semilla, `/catalogo` y `/p/stiletto-luna` SHALL dar rendimiento 90 o más, accesibilidad 95 o más, SEO 95 o más, LCP de 2,5 s o menos y CLS de 0,1 o menos.

#### Scenario: Budget met
- **WHEN** corre el script de medición con `--puerta`
- **THEN** imprime las cinco medianas de cada página y termina sin error solo si todas cumplen en las dos páginas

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
