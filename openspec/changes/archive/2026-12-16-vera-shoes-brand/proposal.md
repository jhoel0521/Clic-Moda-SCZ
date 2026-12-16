## Why

El dueno confirmo el nombre real de la tienda, **Vera Shoes** («Clic Moda SC» fue el nombre de su proyecto), y entrego una lamina de marca con el icono (un tacon de perfil con un cursor de clic en el hueco del arco), el logo horizontal, la version de un color, los tamanos y los colores. Hoy la tienda y el panel muestran la marca de semilla «Clic Moda SC» y el favicon de Astro.

## What Changes

- El nombre de semilla de la tienda pasa de «Clic Moda SC» a «Vera Shoes» (nombre, titulo para buscadores y respaldos de la tienda); el panel y la documentacion de la API dicen «Vera Shoes».
- El icono se redibuja en SVG con trazos y entra al estandar `.ux/standard/brand/` junto con el icono de aplicacion, el logo horizontal claro y oscuro, la version de un color y una copia de la lamina; `brand.md` documenta la identidad y el uso del logo.
- La cabecera de la tienda, sin logo subido por el Gerente, muestra el icono junto al nombre; el logo subido sigue mandando. Lo mismo en la vista previa de Configuracion.
- La entrada y el menu del panel usan el icono y el nombre nuevos.
- Favicon (SVG e ICO) e icono de pantalla de inicio propios en la tienda y el panel.
- Fuera de alcance: nombres tecnicos (repositorio, carpetas, paquetes, contenedores, base de datos, variables), documentos historicos y changes archivados, el numero de WhatsApp.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `store-branding`: la semilla es «Vera Shoes» y aparece la identidad visual por defecto (icono junto al nombre cuando no hay logo, favicon e icono de pantalla de inicio).
- `store-settings-delivery`: la semilla de respaldo es «Vera Shoes».

## Impact

- `services/api`: semilla de `StoreSettings`, titulo de la documentacion de la API y sus pruebas.
- `apps/shop`: respaldo de configuracion, `StoreBrand`, `brand.ts`, favicon e icono de pantalla de inicio.
- `apps/admin`: entrada, menu, vista previa de Configuracion y favicon.
- `.ux/standard`: `brand.md`, `brand/` y `CHANGELOG.md` (version 0.4.0).
- Las instalaciones que ya guardaron su propia configuracion no cambian: la semilla solo vale mientras el Gerente no guarde la suya.
