# ux-check — dispatch-board (tablero de Despacho y página del pedido)

- **Date**: 2026-12-18 · **Skill**: ux-check · **Standard version**: 0.8.0
- **Apps / platforms**: admin / web (Chromium 360 px, WebKit iPhone 15, 900 px y 1280 px) · **Stack**: astro + react + tailwind-v4
- **Method**: scan.mjs (`--platform mobile`) sobre los 38 archivos de pantalla del cambio · contrast.mjs · lectura del código · lista de ux-laws · 105 capturas con datos sembrados (contenido largo inventado: producto de 60 letras, nombre y dirección largos, conteos de tres cifras) · Candidates: 4 confirmados y resueltos / 0 reclasificados / 1 descartado

## Verdict: READY

| ❌ Blocker | 🟠 Major | 🟡 Minor | 💡 Suggestion | ❔ Unverifiable |
|---|---|---|---|---|
| 0 | 0 | 0 | 0 | 0 |

## Summary
Sin hallazgos abiertos. A 360 px y en el iPhone, las tres pestañas muestran el rótulo entero con números de tres cifras, el botón «Abrir chat» ya no tapa el nombre de la clienta y la barra de la acción no esconde nada. A 1280 px las tres columnas, el filtro y el aviso caben sin desbordes; una columna vacía con filtro muestra el icono de búsqueda.

## Cambios de esta revisión (resueltos)
### [r1] Rótulos de las pestañas cortados con tres cifras — resuelto (era minor: legibilidad)
A 360 px salían «Prepa… 103» y «En ca… 101». `DispatchTabs.tsx` reparte el ancho según el texto (`flex` + `flex-auto`, `gap-1`): ahora dice «Preparar 103 | Listos 102 | En camino 101». El corte con «…» sigue disponible y el número nunca se corta (design.md).

### [r2] Icono de flecha sin botón en la columna vacía — resuelto (era minor: affordance)
En computadora, una columna vacía bajo un filtro mostraba la flecha de «ir a la pestaña», pero ese botón solo existe en el teléfono. `DispatchBoard.tsx` (`emptyIcon`) usa la flecha solo en el teléfono; en computadora, búsqueda o visto.

### [r3] «Abrir chat» tapaba el nombre largo — resuelto (era major: contenido tapado)
A 360 px el botón se montaba sobre «María Fernanda Gutiérrez Villarroel». En `OrderSummary.tsx` la fila se parte (`flex-wrap`) y el botón baja debajo de los datos en un teléfono angosto; en 900 y 1280 px sigue al lado.

### [r4] «par» solo en otra línea — resuelto (minor: lectura)
«Talla 37 · Café · 1 / par» se partía entre el número y la palabra. `detailOf` une número y «par/pares» con un espacio sin corte.

## Candidato descartado
- Color suelto `#faf9f5` en el `<meta name="theme-color">` del layout: no acepta variables CSS y vale lo mismo que el token `bg`.

## ✅ What passes
- fitts: «Listo», «Salió», «Entregado», «Ver» y las pestañas miden 44 px o más; la acción principal de la página va abajo, en la zona del pulgar, sin tapar el último botón.
- hick: una acción principal por tarjeta y por página; el filtro tiene tres casillas.
- jakob: casillas, hojas y botones de `components/ui/`; sin controles nativos.
- miller: cada tarjeta muestra pedido, modalidad, un producto, la clienta y una acción.
- Textos largos: nombres, productos y notas se cortan con «…» en las tarjetas y se ven enteros en la página del pedido; nada se sale a 360 px (medido en cada captura).
- Estados: tres columnas, con filtro, con el aviso «1 necesita atención», vacío («No hay pedidos por entregar»), pestañas del teléfono, y la página en por pagar, por preparar, listo, en camino, con problema y cerrado.
- Contraste (contrast.mjs): `warning` sobre `warning-soft` 4,84:1, `link` sobre `surface` 5,87:1, `action` sobre `tint` 11,64:1, borde sobre `surface` 3,82:1; todos AA.

## ❔ To verify
Ninguno.

## Standard drift
Ninguno.

## Next step
Ninguno.
