# Proposal

## Why

La hoja de ruta pide, para la etapa 3, la portada en bento y el catálogo en masonry que sigue cargando al bajar. La demo aprobada por los socios no tiene esa disposición (es una cuadrícula pareja): de ella se toma el estilo visual, y la disposición la fija este change. Al 2026-12-15, la tienda tiene una portada simple (título, cuatro novedades y «Cómo comprar») y un catálogo en cuadrícula pareja que se recorre por páginas. Este change cambia la disposición sin perder lo que la tienda ya cumple: funciona sin JavaScript, carga rápido en un teléfono y se encuentra en los buscadores. Que los socios confirmen la disposición queda en «Open Questions» del design.

Este change es la **etapa 3 de `openspec/ROADMAP.md`, «La tienda como la demo»**. No frena la apertura; si los socios quieren abrir con este aspecto, se adelanta.

## What Changes

- **Medición antes de construir:** Lighthouse de Chrome en perfil móvil, 3 corridas por página con su mediana, sobre catálogo y producto, contra la tienda construida con el catálogo de semilla y sus fotos. La primera tarea anota la línea base de la tienda actual. Si después de construir una página no cumple, hay hasta tres rondas de ajuste, también en la página del producto (con `sizes` y `srcset` sobre los formatos de foto que ya existen).
- **Portada en bento:** un mosaico con cuatro recuadros (la marca con «Ver el catálogo», «Cómo comprar» con los pasos de la línea de venta, el recojo y WhatsApp) y dos grupos con encabezado (novedades y categorías con foto). Cada recuadro, menos «Cómo comprar», que es informativo, y cada elemento de un grupo es un solo enlace. Solo usa datos que ya existen: configuración y catálogo.
- **Catálogo en masonry:** tarjetas de dos alturas, en bloques de cuatro que encajan sin huecos, hechos solo con CSS. El orden del documento es el orden en que se ven.
- **Carga continua:** con JavaScript, el catálogo trae la página siguiente al acercarse al final, sin mover las tarjetas que ya están, y lo anuncia a los lectores de pantalla. Después de tres cargas seguidas pide un toque en «Ver más modelos», para que el pie siga a mano.
- **Respaldo sin JavaScript:** la paginación por enlaces sigue y recorre el catálogo completo.

## Puerta de salida (copiada de `openspec/ROADMAP.md`)

- Lighthouse móvil con rendimiento 90 o más, accesibilidad 95 o más y SEO 95 o más;
- LCP de 2,5 s o menos y CLS de 0,1 o menos;
- el catálogo se recorre completo sin JavaScript;
- `ux-check` sin bloqueantes.

## Capabilities

### New Capabilities

- `shop-storefront`: la portada en bento, la forma del catálogo en masonry, la carga continua y la medición de rendimiento de la tienda.

### Modified Capabilities

- `shop-catalog-pages`: el listado pasa de cuadrícula pareja a masonry con carga continua y conserva la paginación por enlaces; la portada muestra las novedades dentro del bento.

## Impact

- **Tienda (`apps/shop`):** `index.astro`, `catalogo.astro`, una ruta parcial `catalogo/mas.astro`, componentes nuevos del bento y del masonry, una variante de `ProductCard.astro` con `srcset` y `sizes`, un script de cliente para la carga continua, estilos en `global.css`, `robots.txt`, la línea base y el script de Lighthouse, y la galería del producto solo si la medición lo pide.
- **Raíz:** `ports.json` anota los puertos de las pruebas de navegador de la tienda y `test:flows` las corre.
- **API, panel y datos:** sin cambios. El catálogo se pide de 24 en 24 (la API admite hasta 48). No hay formatos de foto nuevos.
- **Dependencias:** `lighthouse` y Playwright (la misma versión del panel) como dependencias de desarrollo de la tienda; `test:flows` de la raíz corre también las pruebas de navegador de la tienda.

## Out of scope

- Banners administrables, ofertas relámpago, ropa, reseñas, puntuación y descuentos que trae la demo: siguen fuera del plan (hoja de ruta, «Objetivo»).
- Búsqueda en vivo mientras se escribe y la hoja de filtros de la demo: los filtros siguen siendo un formulario `GET`.
- Cambiar lo que muestra el detalle del producto, el carrito o las cuentas; en el detalle solo entran ajustes de rendimiento si la medición los pide.
- Masonry nativo del navegador (`grid-lanes`): al 2026-12-15 lo soporta un solo navegador.
- Analytics y SEO adicional: `growth-seo-analytics`.
