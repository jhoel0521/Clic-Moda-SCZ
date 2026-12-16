# Brand

> Filled by ux-discover. Values for colors, type and spacing live in tokens.json; this file explains how to use them.

## Identity
- **Name**: la tienda se llama **Vera Shoes** («Calzado de moda en Santa Cruz»). «Clic Moda SCZ» es solo el nombre del proyecto y del repositorio; no se muestra a la clienta ni al equipo. Se escribe «Vera Shoes», con mayúscula inicial en cada palabra y sin forzar mayúsculas; en la tienda el nombre sale de la configuración (el Gerente puede cambiarlo).
- **Concept**: un tacón de perfil y, en el hueco del arco, un cursor de clic: calzado que se elige y se compra con un toque.
- **Logo files** (`.ux/standard/brand/`):
  - `icon.svg`: ícono principal, trazo `#c7305a` sobre fondo transparente (lienzo 910 x 765).
  - `icon-app.svg`: ícono de aplicación, cuadrado redondeado de fondo liso `#c7305a` y el ícono en blanco (el dibujo ocupa cerca del 70 % del ancho); `icon-apple.svg` es la misma pieza sin esquinas (el sistema las redondea) y `icon-profile.svg` la versión circular para perfiles de WhatsApp e Instagram.
  - `logo-horizontal.svg` (fondo claro: «Vera» en `#24151c`, «Shoes» en `#c7305a`) y `logo-horizontal-dark.svg` (fondo oscuro: «Vera» en blanco, «Shoes» en `#ff6b96`); llevan debajo «CALZADO DE MODA». El texto es texto vivo en Inter con respaldo del sistema; pendiente convertirlo a curvas cuando se tenga el archivo de la fuente.
  - `icon-mono.svg` (negro `#24151c`) e `icon-app-mono.svg` (blanco sobre negro) para una sola tinta.
  - `favicon.svg`: sin el cursor y con trazo grueso, porque a 16 y 32 px el cursor se empasta. El `favicon.ico` (16, 32 y 48 px) y el `apple-touch-icon.png` (180 px) de la tienda y el panel salen de estas piezas.
  - `lamina-de-marca.png`: la lámina original que entregó el dueño (2000 x 1125). Los códigos de color mandan sobre los píxeles de la imagen.
- **Logo usage**: tamaño mínimo del ícono con cursor, 24 px de alto; por debajo se usa el de `favicon.svg`. Espacio libre alrededor: el ancho del trazo del ícono (~4 % del ancho). Va sobre fondos claros (`#fff9fb`, blanco) en su versión de color y sobre `#24151c` o `#c7305a` en blanco; no se estira, no se gira ni se cambia el color fuera de estas versiones. Si el Gerente sube su propio logo en Configuración, ese logo reemplaza al ícono y al nombre en texto.
- **En la interfaz**: la cabecera de la tienda sin logo subido muestra el ícono (decorativo, `aria-hidden`, color `brand-dark` de la paleta configurada) junto al nombre; el panel usa el ícono en blanco sobre un cuadro liso `action` (`#c7305a`) en su entrada y su menú.
- **Personality / voice**: cercana y directa, en español de Bolivia (tuteo, «tú»); sin tecnicismos ni bromas en los errores.

## Color
- **Action color**: `semantic.light.color.action` (#c7305a) — botones, enlaces y elementos interactivos; el texto blanco encima (`on-action`) da 5.25:1.
- **Brand color as text?**: no. El rosa de marca (#e63f6e, 3.96:1) solo va en lo decorativo (logo, degradados); para texto o botones se usa `action`.
- **Status colors**: success (#15803d) / warning (#92400e) / error (#b91c1c) → `success`, `warning`, `danger`; info → {{por confirmar}}

## Typography
- **Families**: Inter (Bold y Regular, según la lámina) con respaldo del sistema · **Scale ratio**: {{1.25}} · **Base**: {{16px}}

## Imagery and icons
- **Icon family**: {{Lucide / Material Symbols / SF Symbols / Fluent}}
- **Illustrations / photos**: {{style}}

## Themes
- {{light / dark / high contrast}}
