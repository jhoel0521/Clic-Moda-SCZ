LEÍDO: instrucciones.md; `design.md` entero, `tasks.md` entero; `proposal.md` y `resolucion.md`; `comprobacion.md`, y de `consolidated_review_report.md` los hallazgos DB-19 a 22 y DB-26; specs `dispatch-board` (líneas 1-235, más 262-280), `admin-orders` (líneas 145-180, más 40-75 y 201-213) y `case-board`. En el código: `AdminLayout.astro`, `global.css`, `button.tsx`, `toast.tsx`, `select.tsx` (cabecera), `playwright.config.ts`, `lib/nav.ts`, `CaseBoard.tsx` (pestañas), `.ux/standard/components.md`, `users.md` y `tokens.json` (parcial). No leí las guías de modern-web-guidance; el comportamiento de Safari sale de lo que sé de memoria y va marcado «no comprobado».

CONFIRMADOS: DB-19, DB-20, DB-22. DB-19 queda con una salvedad nueva, el hallazgo 2 de abajo.
A MEDIAS: DB-21 — a `size: 'card'` le faltan `relative`, `after:absolute` y `after:inset-x-0`, así que la zona de 44 px no existe (hallazgo 3).
A MEDIAS: DB-26 — falta definir cuándo se quita y se pone `inert` (hallazgo 1).
VEREDICTO: Lo del celular está bien resuelto en general y no hay choque entre `h-dvh`, `fixed`, `:has` y `scroll-snap`. Quedan dos fallas Mayores, una en `inert` y una en el selector `:focus`, y una Menor en el botón de la tarjeta. Cero bloqueantes.

**Alturas reales (estimación, no medida)**

Suma a 360 × 740, sin zona segura (Android, o Playwright `movil-360`):

| Pieza | Alto | De dónde sale |
|---|---|---|
| Cabecera del teléfono | 57 px | `min-h-14` + borde (`AdminLayout.astro:81-90`) |
| Fila de título sr-only, buscar y filtro | ~48-64 px | controles de 48 px (`components.md:12`) |
| Pestañas | ~48-52 px | pestañas de 48 px (`components.md:22`) |
| Menú de abajo | 65 px | `min-h-16` + borde (`AdminLayout.astro:34,106`) |
| Franja de avisos | ~0-40 px | solo si hay avisos |
| Zona segura | 0 | Android. En iPhone, con barra visible, suele valer 0 abajo y arriba |

- **Área visible de columna:** 740 − 57 − 64 − 50 − 65 ≈ **504 px**. En iPhone 15 de Playwright (393 × 659) salen ≈ 423 px.
- **Tarjeta con foto:** unos 160-190 px, según haya o no línea de motivo. Es una estimación mía del boceto de D8, porque el plan no fija la altura de la foto.
- **Dos tarjetas completas:** 2 × 162 + 12 = 336 px, y hasta 392 px con motivo. Caben a 360 × 740 con 110 a 170 px de sobra y también a 393 × 659. «Two whole cards» se cumple.
- **Dónde deja de cumplirse:** con el aviso de casos arriba (Atención y Gerente, unos 50 px más) o en un iPhone chico (≈ 375 × 550 útiles) la segunda tarjeta queda cortada. El escenario ya dice «sin aviso de casos». No comprobado: qué modelos de iPhone tiene el equipo.
- **Supuesto:** el filtro a 360 px es un solo botón. Tres casillas con cantidad más el buscador no caben en una fila. D8 solo dibuja «[filtro]» y 6.4 dice «en la misma fila»; lo que se abre al tocarlo no está escrito. Es poco grave porque `components.md:52` ya manda la hoja inferior para los filtros del teléfono.

**Tres pestañas y el botón «Entregado» en una línea a 360 px**

- **Pestañas:** el ancho útil es 328 px (`px-4`), unos 109 px por pestaña. «En camino 12» en `text-sm` (14 px) mide ~90-100 px con `px-2`, así que cabe. Con 3 cifras mide ~114 px y se corta el rótulo con «…», como pide D9 línea 346: sigue en una línea. En `text-base` (16 px) ya no cabe ni con 2 cifras y se corta siempre. El plan no fija el tamaño; lo sensato es `text-sm`, como las pestañas actuales de Casos (`CaseBoard.tsx:116`).
- **Botón «Entregado»:** `text-sm font-semibold px-4` mide ~100 px. La tarjeta tiene ~300 px de ancho útil, y el nombre de la clienta ocupa el resto y se corta con «…». Cabe.

**Choques en Safari de iPhone**

- **Entre sí:** no hay choque entre `h-dvh`, `fixed`, `:has`, `inert` y `scroll-snap`. Con el documento sin desplazarse, la barra del navegador queda fija y `dvh` es estable. Los dos `fixed` (menú y barra de acción) están fuera de la columna, y ninguno tiene un ancestro con `transform` o `filter` que los saque del borde. `.glass` solo está en la cabecera y en el menú.
- **Versiones:** `dvh` y `:has` piden iOS 15.4, `inert` 15.5 y `overscroll-behavior` 16. El plan no dice qué iOS mínimo asume. No comprobado: la versión de los tres iPhone.
- **Fallas reales:** los hallazgos 1 y 2.

### [MAYOR] `inert` sin ciclo de vida: el foco de la pestaña falla y queda puesto al pasar a 1024 px
- Viene de: DB-26 (a medias)
- Dónde: `design.md:347-348,350`; `dispatch-board/spec.md:194-197`; `tasks.md:6.3`
- Qué falla:
  - El plan quita `inert` solo «al empezar a deslizar». Al tocar una pestaña, D9 hace `scrollTo` y enseguida lleva el foco al título de la columna destino. Esa columna sigue `inert` y el navegador no enfoca un elemento `inert`. El foco no se mueve, y falla el escenario «Only the visible column is reachable» (tocar otra pestaña lleva el foco al título). Con VoiceOver, el lector queda en la pestaña.
  - Aunque se quitara `inert`, `focus()` sobre un elemento fuera de vista hace saltar el desplazamiento y pelea con el `scrollTo` y el `snap`.
  - «Desplazamiento detenido» no tiene definición. Safari de iPhone no tuvo `scrollend` hasta versiones recientes (no comprobado), y D10 solo da los 200 ms para el toque.
  - Nadie dice que `inert` se quita al pasar de 1023 a 1024 px. Rotar un iPad o ensanchar la ventana dejaría dos de las tres columnas muertas, aunque D9 diga «sin `inert`».
- Prueba: `design.md:347` («Tocar una pestaña usa `scrollTo`… y lleva el foco»), `design.md:348` («se les quita al empezar a deslizar»), `design.md:350`.
- Arreglo: reemplazar `design.md:347-348` por esto:
  - «`inert` se calcula, no se guarda: lo llevan las columnas no elegidas solo por debajo de 1024 px (`matchMedia`) y con el desplazamiento detenido (150 ms sin `scroll`, o `scrollend` si existe). Se quita al `pointerdown` en la lista, al `scroll` y al cambiar de media.»
  - «Al tocar una pestaña: quitar `inert` de la columna destino, `scrollTo` y `focus({ preventScroll: true })` en su título.»
  - Añadir lo mismo en 6.3.

### [MAYOR] La regla `:focus` esconde el menú y la barra al tocar una casilla
- Viene de: arreglo nuevo (D11 / DB-19)
- Dónde: `design.md:379`; `tasks.md:5.3`
- Qué falla:
  - `:has(main :is(input, textarea):focus)` también coincide con casillas y círculos, no solo con campos de texto. En Android (Chrome enfoca la casilla al tocarla), tocar una casilla de filtro del tablero, una de «Llevar los N» o una opción de modalidad en el formulario hace desaparecer el menú de abajo, y en la página del pedido también la barra, hasta tocar otra cosa. Los dos Android del equipo lo sufren.
  - Con el teclado cerrado desde el botón atrás de Android, el campo de texto sigue enfocado y pasa lo mismo.
- Prueba: `design.md:379`; las casillas del tablero y las opciones de modalidad son `input` dentro de `main` (D10:371, DB «Terminal orders leave together»).
- Arreglo: en `design.md:379`, `:has(main :is(textarea, input:not([type=checkbox], [type=radio], [type=button], [type=submit])):focus-visible)`, y que la regla se pierda al cerrarse el teclado (con `visualViewport` o al `blur`). Mismo texto en 5.3 y en AO «Keyboard open».

### [MENOR] `size: 'card'` sin las clases que dan la zona de 44 px
- Viene de: DB-21 (a medias)
- Dónde: `design.md:355`; `tasks.md:5.2`
- Qué falla:
  - D9 dice `card` con `min-h-9 px-4 text-sm` y «`after:-inset-y-1`». Sin `relative`, `after:absolute` y `after:inset-x-0`, el pseudo-elemento no mide nada: el botón se toca en 36 px, no en 44.
  - El botón tiene que ir `relative z-10` sobre el `after:inset-0` del código, y la base de `button.tsx:9` no trae `relative`.
  - Una prueba con `boundingBox()` verá 36 px.
- Prueba: la propuesta de la ronda 1 llevaba `relative after:absolute after:-inset-y-1 after:inset-x-0`; D9 la acortó.
- Arreglo: en `design.md:355`, `card`: `relative z-10 min-h-9 px-4 text-sm after:absolute after:-inset-y-1 after:inset-x-0`. En 8.1, medir los 44 px con `elementFromPoint` 4 px arriba y abajo del botón, no con `boundingBox()`.

No hay más hallazgos en mi foco. El resto de DB-19 está en el texto de D9, D10 y D11 y en los escenarios: `mode: 'page' | 'board'`, contenedor `h-dvh`, final de columna con zona segura, `fixed` con `data-action-bar`, `--toast-bottom`, `ToastProvider` en las dos pantallas y la comprobación a mano en 11.3. DB-20: «1024 px» está igual en D9 (336, 338, 350) y en la spec (177), y `CaseBoard.tsx:109` ya corta en `lg`. DB-22: la tabla de D8 coincide con las specs de `dispatch-board` y `admin-orders`; no queda «Preparado», «A domicilio» ni «Camino» suelto. No lo revisé en los textos de la tienda. El menú por rol coincide con `nav.ts`: Despacho suma 5 enlaces y Atención 4 más «Más».
