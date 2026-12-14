# ux-check — admin: pedidos (web-order-flow, tareas 10.1 a 10.4)

- **Date**: 2026-12-14 · **Skill**: ux-check · **Standard version**: 0.3.0
- **Apps / platforms**: apps/admin (web, usado en teléfono y escritorio) · **Stack**: Astro SSR + islas React + Tailwind
- **Method**: scan.mjs (7 archivos) · lectura del código · lista de leyes UX · sin render (Docker no disponible) · Candidatos: 2 descartados, 1 confirmado
- **Archivos**: `OrdersBoard.tsx`, `OrderDetail.tsx`, `ConfirmDialog.tsx`, `pedidos.astro`, `AdminLayout.astro`, `icons.ts`, `orders.ts`

## Verdict: READY WITH NOTES

| Blocker | Major | Minor | Suggestion | Unverifiable |
|---|---|---|---|---|
| 1 (corregido) | 0 | 1 | 1 | 2 |

## Summary
Hallazgo bloqueante: «Confirmar pago» y «Cancelar pedido» estaban a 8 px (acciones opuestas, regla de 16 px); corregido a 16 px con prueba. El resto cumple: objetivos de 48 px, nombres accesibles, estados de carga, vacío y error con «Reintentar», diálogos nativos con foco y Escape, confirmación antes de cancelar, colores solo de tokens.

## Findings
### [F1] Acciones opuestas a 8 px — Blocker (corregido)
- **Where**: `apps/admin/src/components/OrderDetail.tsx` (`Actions`) · **Rule**: `fitts-spacing` · Fitts
- **Evidence**: `flex flex-col gap-2` entre «Confirmar pago» y «Cancelar pedido».
- **Fix**: `gap-4`. Prueba en `OrderDetail.test.tsx`.

### [F2] Pestañas con `role="tab"` sin navegación por flechas — Minor
- **Where**: `OrdersBoard.tsx` (`Tabs`) · **Rule**: Jakob · patrón ARIA de pestañas
- **Fix sugerido**: flechas izquierda/derecha y `tabindex` móvil, o quitar `role="tab"` y usar enlaces con `aria-current`. No bloquea: cada pestaña se alcanza con Tab.

### [F3] `<img>` sin `width`/`height` (candidatos del scan) — Descartado
Las miniaturas tienen tamaño fijo con `size-16`; no hay desplazamiento de diseño.

## ✅ What passes (leyes)
- Fitts: pestañas, filas, buscador, paginación y botones con 48 px; ≥8 px entre filas y pestañas; confirmar/volver del diálogo a 16 px.
- Hick: 4 pestañas, 2 acciones por pedido, un solo botón primario por pantalla.
- Jakob: diálogo modal nativo, hoja inferior en móvil, enlace «Abrir chat» a wa.me en pestaña nueva.
- Miller: pedidos en filas con código, total y estado agrupados; paginación de 20.
- Peak-End: confirmar pago termina en el estado «Pagado» visible; 202 muestra «Confirmando…».
- Aesthetic: 4 tamaños de texto, un solo juego de iconos, radios coherentes.
- Tokens: sin colores literales nuevos (`bg-amber-50` ya lo usan `ui.tsx` y `MatrixTable.tsx`).

## ❔ To verify
- Zona de alcance de «Confirmar pago» en teléfono real (hoja inferior: se espera en la zona del pulgar).
- Medida de 360 px: la prueba `pedidos.spec.ts` está escrita pero no se pudo correr (Docker apagado).

## Standard drift
Ninguno.

## Next step
Correr `pnpm test:flows` con Docker arriba y marcar 10.5 y 10.6.
