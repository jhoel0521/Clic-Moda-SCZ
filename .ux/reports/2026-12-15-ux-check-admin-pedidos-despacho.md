# Revisión UX — panel: avisos de venta retenida y entrega de «Pagados»

- **Fecha**: 2026-12-15 · **Skill**: ux-check (estática, sin render) · **Versión del estándar**: 0.3.1
- **App / plataformas**: admin, web usado en teléfono (360 px) · **Stack**: astro + react + tailwind-v4
- **Archivos**: DeliveryBlock.tsx, DeliveryStep.tsx, OrdersBoard.tsx, OrderDetail.tsx, ConfirmDialog.tsx, ui.tsx
- **Método**: scan.mjs · lectura del código · candidatos: 5 confirmados y corregidos, 2 descartados

## Veredicto: LISTO CON NOTAS

| Bloqueante | Mayor | Menor | Sugerencia | No verificable |
|---|---|---|---|---|
| 0 | 0 | 0 (3 corregidos) | 2 | 3 |

## Hallazgos corregidos
- **[M1] Dos acciones principales antes del pago** (`primary-action-competition`, Hick). `DeliveryForm`: «Guardar» era principal junto a «Confirmar pago» en un pedido apartado. Corregido: «Guardar» es secundaria si el pedido no está `PAID`.
- **[M2] Anillo de foco recortado en los filtros** (`DeliveryFilters`, fila con `overflow-x-auto`). Corregido con `-m-1 p-1`.
- **[M3] Radios con el color por defecto del navegador** (`aesthetic-consistency`). Corregido con `accent-action`.

## Descartados
- `WEB-IMG-DIM` en `OrderDetail.tsx:132` y `OrdersBoard.tsx:317`: miniaturas de 64 px fijadas con `size-16`, código que ya estaba.

## Sugerencias
- Los filtros de paso y las pestañas usan el mismo estilo de «activo» (`bg-action`): dos filas se leen igual. Valorar un estilo más liviano para los filtros.
- El detalle usa cinco tamaños de texto (xs de la insignia, sm, base, lg, xl) (`type-levels`).

## Lista ux-laws
- Fitts: objetivos de 48 px (`min-h-12`) en filtros, acciones, radios y enlace «Volver a Preparados» ✅; separación de 8 px entre filtros y de 16 px entre «Marcar…» y «Editar entrega» y entre botones opuestos del diálogo ✅; zona de alcance ❔.
- Hick: una sola acción principal por vista (pagado: «Marcar…»; apartado: «Confirmar pago») ✅; tres filtros ✅.
- Jakob ✅ (pestañas, enlaces, `dialog` nativo). Miller ✅. Peak-End ✅ (anuncio, foco en la acción siguiente, «Entregado el…», enlace de vuelta).
- Estados: cargando («Guardando…», «Enviando…»), vacío (tres textos), error (campo, banner, «Reintentar»), doble toque ✅.
- Colores y espaciados solo con tokens del tema ✅; contraste de `text-warning` y `text-action` sobre blanco ≥ 5:1 ✅.

## Por verificar
- Que los tres filtros quepan o se desplacen solos a 360 px, y que la página no se desplace a lo ancho (lo prueba `e2e/despacho.spec.ts`).
- Altura real de la acción principal y su ancho completo en el bloque (lo prueba la misma e2e).
- Lectura con lector de pantalla del anuncio y del foco tras marcar.

## Deriva del estándar
Ninguna: no se usan valores literales fuera de los tokens.
