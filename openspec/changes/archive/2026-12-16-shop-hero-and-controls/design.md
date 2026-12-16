## Context

La tienda es móvil primero y debe seguir en 95 o más de Lighthouse móvil. Los filtros deben funcionar sin JavaScript, conservar la URL y ser accesibles por teclado y lector.

## Decisions

- **Banner con texto real.** El texto, el botón y los adornos son HTML, CSS y SVG; la foto no lleva letras. El `h1` lleva la marca como antetítulo y «Nueva tienda online»; el lema (rubro y ciudad) va justo debajo. No se repite el logo: ya está en la cabecera.
- **Foto.** Se parte de las dos fotos originales del dueño (2720×1530 y 1530×2720) y se recorta donde ya no hay texto: escritorio desde x = 1110 (1610×1530, en 800, 1200 y 1610 px); teléfono desde debajo de las rayas (1530×1280, en 480 a 1280 px); AVIF y WebP con `<picture>`. Todo, también los textos fijos, está en `src/lib/hero.ts` y `scripts/hero-images.mjs` para cambiar la foto por una real. Ancho y alto declarados y contenedor con proporción o alto fijo: CLS 0. `fetchpriority="high"` sin `loading="lazy"`.
- **Filtros con casillas, sin desplegables.** Por decisión del dueño, ningún filtro usa un desplegable: Categoría, Talla, Color y Precio son grupos de casillas con su cantidad. Un único campo de orden («Ordenar por») no es un filtro y se queda como un campo de lista: es una elección única entre tres valores.
- **Aviso de fallo dentro del panel.** En el teléfono el panel de filtros es un `<dialog>` modal y deja inerte la página; por eso, mientras está abierto, el aviso «No pudimos actualizar» y su botón «Reintentar» se mueven adentro del panel.
- **Una familia de controles.** `components/ui/styles.ts` y `global.css` fijan el borde `control` (3,9:1), el radio `xl`, los 48 px de alto y el foco de la marca; las clases `btn` y `ui-checkbox`/`ui-radio` viven en un solo lugar.

## Risks / Trade-offs

- Sin JavaScript los filtros son un formulario GET con «Aplicar filtros»; el campo de orden usa el `<select>` nativo.
