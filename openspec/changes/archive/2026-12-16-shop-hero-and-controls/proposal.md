## Why

El dueño entregó un banner y pidió que la portada lo use: «me gusta mucho ese». La primera versión era rosa («Nueva tienda online»); después entregó la marca definitiva (azul noche, bronce y beige) y dos banners nuevos, uno de computadora y uno de teléfono («Nueva colección»), que reemplazan al rosa. También dijo que los componentes `select` nativos «son horribles» y que le gusta el desplegable de shadcn/ui. Hoy la portada abre con un recuadro de marca que repite lo que ya dice la cabecera, los filtros del catálogo usan listas nativas, y los campos, casillas y botones repiten sus clases en cada página sin ser de una misma familia.

## What Changes

- Banner de portada a todo el ancho del contenido, arriba del todo: texto real en HTML (marca para lectores, «Nueva colección», lema, botón «Comprar ahora» hacia `/catalogo`), adornos finos en CSS y SVG, y la foto del dueño sin letras ni logo, en AVIF y WebP en tres anchos, con otro recorte en teléfono (texto arriba y zapatos debajo).
- Marca definitiva: la semilla del color de la tienda pasa a azul noche `#1F2A3C`; la tienda agrega los tokens de bronce (`#8A5A2B`, claro `#C9995F`) y beige (banner `#E8E6DA`, página `#F7F5EE`), y los tonos neutros pasan de la paleta rosa a una azul y beige. La paleta derivada sigue saliendo del color de Configuración.
- El mosaico de la portada se reacomoda sin repetir el banner: Novedades, Cómo comprar (a todo el ancho, tres pasos en fila), Categorías, recojo y WhatsApp.
- Los filtros del catálogo pasan de listas a casillas con cantidades que se actualizan al instante (el dueño: en un comercio los filtros son casillas, nunca `select`). «Ordenar por» sale de los filtros y usa el desplegable de marca `ui/Select`. Se midieron Starwind (75 KB) y `appearance: base-select` (sin JS pero no universal) antes de decidir mantener el propio de 3,8 KB solo para el orden.
- Piezas reutilizables en `src/components/ui/` (`Input`, `Select`, `Checkbox`, `Radio`, `Button`) y estilos compartidos: mismo radio, borde, foco y alto en campos, número de pares, casillas, radios y botones.
- Fuera de alcance: el panel, `.ux/standard`, la API y la cabecera.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `store-branding`: la semilla es azul noche y hay tokens de acento y beige.
- `shop-storefront`: la portada abre con el banner y el mosaico se reacomoda; los controles son de una familia.
- `shop-catalog-pages`: los filtros son casillas con cantidades, dinámicas, con panel en el teléfono y formulario GET sin JavaScript.

## Impact

- `services/api`: semilla del color de `StoreSettings` y sus pruebas.
- `apps/shop`: respaldos y tokens de color, `lib/hero.ts`, `scripts/hero-images.mjs`, `HomeHero`, `pages/index.astro`, `CatalogFilters`, `FilterForm`, `CatalogFilterGroup`, `CatalogToolbar`, `scripts/catalog-filters.ts`, `components/ui/*`, `scripts/select.ts`, `styles/global.css`, `public/hero/`, formularios del carrito, el pedido y la cuenta, y sus pruebas unitarias y de navegador.
