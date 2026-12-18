# ux-check — live-order (pedido en vivo: shop y editor de fotos del panel)

- **Date**: 2026-12-16 · **Skill**: ux-check · **Standard version**: 0.5.0
- **Apps / platforms**: shop y admin / web (teléfono a 360 y 390 px) · **Stack**: astro + react + tailwind-v4
- **Method**: scan.mjs sobre los 36 archivos cambiados (0 hallazgos en líneas nuevas; 3 previos en líneas sin cambios, no listados) · lectura del código · lista de ux-laws · capturas del stack local de producción a 390 px

## Verdict: READY

| ❌ Blocker | 🟠 Major | 🟡 Minor | 💡 Suggestion | ❔ Unverifiable |
|---|---|---|---|---|
| 0 | 0 | 0 | 1 | — |

## Summary
Sin bloqueantes, mayores ni menores. En el pedido hay una sola acción principal («Pagar por WhatsApp»); «Actualizar estado» y «Agregar a mi cuenta» miden 48 px de alto. El estado va en palabras y se anuncia con `role="status"`; el texto de actualización queda fuera de la región viva, así que no se repite en cada lectura. El foco y la posición de la página no cambian al actualizarse (probado en navegador). Única sugerencia: el nombre de la foto en el editor del panel a 390 px se recorta, pero la miniatura y el número la identifican.

## Pantallas revisadas
- Pedido (`/pedido/<código>`) en la tienda.
- Carrito.
- Detalle del producto.
- Privacidad.
- Editor de fotos del producto en el panel.

## Findings
### [s1] Nombre de la foto recortado en el editor a 390 px — suggestion
En el editor de fotos del panel a 390 px el nombre de cada foto asignada se recorta a una o dos letras. Es anterior a este cambio y no se toca. La miniatura y el número identifican la foto.

## Cambios de esta revisión
- Resuelto: el selector «Color de la foto» ya dice de qué foto es a un lector de pantalla. Cada fila lo envuelve en un grupo «Foto N»; la etiqueta visible no cambia.

## ✅ What passes
- fitts (touch-target-platform): «Actualizar estado» y «Agregar a mi cuenta» de 48 px de alto.
- hick (primary-action-competition): una sola acción principal en el pedido («Pagar por WhatsApp»).
- Estado en vivo: el estado va en palabras y se anuncia con `role="status"`; el texto «Esta página se actualiza sola» / «Sin conexión. Seguimos intentando» va fuera de la región viva.
- Foco y posición: no cambian al actualizarse (probado en navegador).
- Movimiento: la galería respeta «menos movimiento».
- Imágenes: el carrito y el pedido muestran la foto del color pedido.
- Sin JavaScript: queda «Actualizar estado».
- Tokens: solo tokens del tema, sin valores sueltos.
- Estados cubiertos: en vivo, sin conexión, entregado (sin texto de actualización), pedido inexistente, API caída, pedido ajeno a la cuenta (no ofrece nada).

## ❔ To verify
Ninguno indicado en esta revisión.

## Standard drift
Ninguno: solo tokens del tema, sin valores repetidos fuera de `tokens.json`.

## Next step
Ninguno bloqueante. Decidir si se corrige el recorte del nombre de la foto en el editor (s1).
