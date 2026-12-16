# UX check — tienda, order-delivery (tareas 5.1 y 5.2)

- **Fecha**: 2026-12-15 · **Skill**: ux-check (revisión estática) · **Versión del estándar**: 0.3.1
- **Apps / plataformas**: shop / web (móvil primero) · **Stack**: astro + tailwind-v4
- **Método**: `scan.mjs --changed HEAD` sobre `OrderStatusBlock.astro`, `pedido/[id].astro`, `cuenta/pedidos.astro` y `privacidad.astro` (0 candidatos) y lectura del diff. No hubo pase de navegador.

## Veredicto: LISTO

| Bloqueante | Mayor | Menor | Sugerencia | No verificable |
|---|---|---|---|---|
| 0 | 0 | 0 | 0 | 0 |

## Resumen
El cambio es de textos: el estado de un pedido pagado nombra su paso («Listo para recoger», «Listo para enviar», «Entregado») y la política de privacidad suma una línea a la lista. No hay marcado, controles, colores ni tamaños nuevos; el bloque de estado conserva `role="status"` y `aria-live="polite"`, y el estado sigue en palabras, no solo en color. El sondeo no cambia.

## Revisión
- **Textos**: tuteo, frases cortas, cada estado dice qué hacer («Muestra tu código al llegar», «Te escribimos por WhatsApp cuando salga»). El cierre «Entregado» agradece y da una salida si algo falla (Peak-End).
- **Glosario**: «showroom» en la tienda; `users.md` pasa a «Recojo: retirar el pedido en el showroom, que es el almacén» (0.3.1), con lo que se cierra el pendiente M2 del informe de `web-order-flow`.
- **Tokens**: sin valores literales nuevos (scanner: 0).
- **Lista «Mis pedidos»**: el estado usa el mismo texto que la página del pedido.

## Checklist ux-laws
Fitts, Hick, Jakob, Miller, Aesthetic: ✅ sin cambios (no se tocó la estructura). Peak-End: ✅ el estado «Entregado» cierra con agradecimiento.

## Por verificar
- `apps/shop/src/pages/contacto.astro` dice «recojo en el almacén» y «Almacén»; queda fuera del alcance de este carril. Conviene unificarlo con «showroom».
