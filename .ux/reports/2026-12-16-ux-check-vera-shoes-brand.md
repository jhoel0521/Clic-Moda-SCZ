# ux-check: marca Vera Shoes (shop y admin)

Estándar: 0.4.0 · Veredicto: sin bloqueantes ni mayores · Hallazgos del escáner: 0 (7 archivos) · Preexistentes no mostrados: 0

Archivos: `StoreBrand.astro`, `BrandMark.astro` (tienda y panel), `BrandMark.tsx`, `StorePreview.tsx`, `AdminLayout.astro`, `login.astro`.

## Revisión manual
- El ícono es decorativo (`aria-hidden`, `focusable=false`): el nombre se anuncia una vez; el enlace de la marca conserva su `aria-label` y su alto mínimo de 44 px.
- Sin saltos de diseño: el ícono tiene alto y ancho fijos y la cabecera conserva su alto mínimo; el nombre se recorta con puntos suspensivos. Comprobado a 360 px y a escritorio, y con letra al 200 % (e2e `text-zoom`).
- Colores: solo variables de la paleta (`text-brand-dark`, `text-ink`) y el degradado de marca existente; sin literales nuevos. El ícono en `brand-dark` sobre blanco supera 3:1.
- Reverse drift: ninguno; los códigos de la lámina coinciden con `tokens.json`.

## Checklist ux-laws
- Fitts (tamaño, alcance, separación): ✅ sin cambios en los controles; el enlace de marca sigue en 44 px o más.
- Hick (opciones, pasos, acción primaria): ✅ sin cambios.
- Jakob, Miller, Peak-End: ✅ (marca arriba a la izquierda, enlazada al inicio).
- Estética: ✅ una familia (Inter), un solo juego de íconos de línea, radios coherentes.

## Notas
- El trazo del ícono se engrosa a tamaños chicos (58 en la cabecera) para que no se pierda; a 16 y 32 px el favicon va sin cursor.
- ❔ Nombre del panel escrito fijo (no sale de la configuración), como antes.
