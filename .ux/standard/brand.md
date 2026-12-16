# Brand

> Values for colors, type and spacing live in tokens.json; this file explains how to use them.

## Identity
- **Name**: la tienda se llama **Vera Shoes** («Calzado de moda en Santa Cruz»). «Clic Moda SCZ» es solo el nombre del proyecto y del repositorio; no se muestra a la clienta ni al equipo. Se escribe «Vera Shoes», con mayúscula inicial en cada palabra; en la tienda el nombre sale de la configuración (el Gerente puede cambiarlo).
- **Marca definitiva (dueño, 2026-12-16)**: logo «VERA SHOES» con el monograma «VS» (la V y la S entrelazadas), en azul noche `#1F2A3C`, bronce `#8A5A2B` y beige `#E8E6DA`. Reemplaza al rosa y al tacón con cursor (quedan en el historial de git).
- **Archivos** (`.ux/standard/brand/`, vectorizados a partir de `lamina-vs.jpg`, la lámina original; los códigos de color mandan sobre los píxeles):
  - `monograma-vs.svg` (azul noche), `monograma-un-color.svg` (azul noche) y `monograma-un-color-claro.svg` (beige, para fondos oscuros).
  - `logo-vertical.svg` y `logo-horizontal.svg` (fondo claro: monograma y «SHOES» en azul noche, «VERA» en bronce); `logo-vertical-oscuro.svg` y `logo-horizontal-oscuro.svg` (sobre azul noche: monograma beige, «VERA» en bronce claro `#C9995F`).
  - `nombre-vera-shoes.svg` (solo el nombre), `nueva-coleccion.svg` (banner de ejemplo).
  - `icono-app.svg` (cuadrado redondeado azul noche), `icono-apple.svg` (sin esquinas: el sistema las redondea), `icono-perfil.svg` (círculo, para WhatsApp e Instagram), `favicon.svg`, `favicon.ico` (16, 32, 48) y `apple-touch-icon.png` (180).
  - `paleta.json` (propuesta de colores del vectorizado; los valores finales son los de `tokens.json`), `hoja-de-piezas.png` y `muestra-letra-titulos.png` (vistas de referencia).
- **Qué versión va sobre qué fondo**:
  - Fondo claro (`bg` `#FAF9F5`, blanco) y beige `band`: `logo-*.svg` y `monograma-vs.svg`.
  - Azul noche (`action`, el menú oscuro, el pie): `logo-*-oscuro.svg` y `monograma-un-color-claro.svg`.
  - Fotos y fondos de otro color: `monograma-un-color.svg` o `-claro` según el fondo; nunca el logo de dos colores sobre una foto.
  - Horizontal donde hay poco alto (menú, cabeceras); vertical donde hay sitio (entrada, portada, impresos); monograma solo (menú plegado, íconos, perfiles) cuando el nombre ya está cerca.
- **Espacio libre**: alrededor del logo, como mínimo la altura de la «V» del monograma dividida entre 2 (≈ el ancho de la S). Nada de texto ni bordes dentro de ese margen.
- **Tamaño mínimo**: logo horizontal 24 px de alto; vertical 48 px de alto; monograma 16 px (en 16 y 32 px se usa `favicon.svg`, de trazo más grueso).
- **Qué no hacer**: no estirar ni girar el logo; no cambiar sus colores fuera de estas versiones (nada de rosa, ni «VERA» en azul sobre azul); no ponerle sombras, contornos ni degradados; no separar el monograma del nombre en la versión con nombre; no reescribir el nombre con otra letra.
- **El título del banner es un dibujo**: «VERA», «SHOES» y «NUEVA COLECCIÓN» de la lámina son dibujos (curvas), no una letra disponible. No se pueden teclear; se usan los SVG tal cual. Para títulos escritos se usa **Gilda Display**, la más parecida (ver Typography).
- **En la interfaz**: el logo sale siempre de `BrandMark` (panel: `components/comunes/BrandMark`, con `variant` monograma, horizontal o vertical, claro u oscuro); nadie dibuja la marca a mano. La entrada del panel lleva el logo vertical y el menú el horizontal; si el Gerente sube su propio logo en Configuración (tienda), ese logo reemplaza al de la marca.
- **Personality / voice**: cercana y directa, en español de Bolivia (tuteo, «tú»); sin tecnicismos ni bromas en los errores.

## Color
- **Palette**: azul noche `#1F2A3C` (acción y texto), bronce `#8A5A2B` (acento, enlace y foco), bronce claro `#C9995F` (solo sobre azul noche: el bronce oscuro sobre azul da 2.46:1; el claro 5.64:1) y beige `#E8E6DA` solo para franjas y bloques de marca (`band`). Fondo de trabajo: `#FAF9F5` (limpio, sin tono amarillo); blanco para tarjetas, tablas y campos.
- **Cómo se distinguen** (el color principal ya es oscuro, igual que el texto):
  - **Acción**: botón relleno azul noche (`action`), texto blanco encima (14.4:1).
  - **Enlace**: bronce (`link`) y siempre subrayado.
  - **Seleccionado**: fondo azul pálido (`tint` `#E3E7EE`, azul noche al 10 %), texto en negrita y una marca (check, subrayado o borde `action`); nunca solo color.
  - **Foco**: anillo bronce de 3 px separado 2 px del control (`focus`); la separación es obligatoria: pegado a un botón azul noche el bronce no llega a 3:1.
  - **Aviso**: fondo suave del estado, borde y ícono; advertencia en naranja `#B45309` (no el bronce) para no confundirse con el acento.
  - **Peligro**: rojo `#B91C1C` (`danger`), siempre con texto explícito; el único rojo de la interfaz.
- **Brand color as text?**: el bronce `#8A5A2B` sí (5.6:1 sobre el fondo); el bronce claro nunca sobre fondos claros.
- **Status colors**: success `#166534`, warning `#b45309`, error `#b91c1c` → `success`, `warning`, `danger`; info → no hay color propio: la información neutra usa `surface` con borde `line` y texto `text`.
- **Gradiente**: azul noche a azul noche claro (`brand-gradient`); desaparecen los degradados rosa y violeta.

## Typography
- **Families**: **Inter** variable (texto; subconjunto latino servido por el propio panel, `font-display: swap`, respaldo del sistema) y **Gilda Display** (títulos; paquete `@fontsource/gilda-display`, latino, licencia OFL: se usa el paquete y no el archivo recortado a mano porque la licencia reserva el nombre para archivos modificados). Tokens `font-sans` y `font-title`. Gilda va solo en la entrada y en el título de cada página si mide 24 px o más, sin negrita (tiene un solo peso); tablas, formularios, botones y títulos menores siguen con Inter.
- **Scale**: razón 1.25 redondeada a la rejilla de Tailwind: 12 · 14 · 16 (base, nunca menos en campos y texto) · 18 · 20 · 24 · 30 px. Títulos de pantalla en Gilda Display (peso 400); títulos menores en Inter negrita (700); etiquetas y ayudas en 14 px; el cuerpo en peso 400 y las etiquetas de campo en 600.

## Imagery and icons
- **Icon family**: estilo Lucide (trazo de 2 px, esquinas redondeadas, lienzo 24 x 24) dibujado en línea en `src/lib/icons.ts`; sin paquete ni peticiones de red. Tamaños: 20 px en botones y listas, 16 px junto a texto pequeño, 24 px en la barra inferior, 28 px en estados vacíos. Siempre decorativos (`aria-hidden`); el nombre accesible lo lleva el botón.
- **Illustrations / photos**: fotos reales de producto sobre fondo claro, recortadas a los formatos de Imágenes (cuadrado, 4:5, historia 9:16, vista previa); sin ilustraciones decorativas. El estado vacío usa un ícono en círculo `tint`.

## Themes
- Solo claro (el menú no es azul: va en blanco con el logo claro). No hay modo oscuro (`color-scheme: light`) ni alto contraste propio; los pares verificados cumplen AA. Ninguna pieza usa valores sueltos: todo sale de `tokens.json` y `BrandMark`.
