# Comprobación del informe consolidado, ronda 1

Revisé el bloqueante y los mayores que hablan del código actual contra ese código; los demás, contra el plan. Los 122 hallazgos en bruto están en la trazabilidad. Los 43 hallazgos se aceptan. El plan no cambió mientras se revisaba.

## Dudas del informe que quedan cerradas

- El tipo «Devolución de cliente» existe: `inventory/domain/movement-type-seed.ts:19`.
- La clave `order-return:<orderId>:<lineNo>` cabe: unos 52 caracteres y la columna admite 64 (`1794400000003-CreateStockCommands.ts:12`).
- El panel no define `Referrer-Policy` en el código, así que vale la del navegador: entre páginas del panel llega la dirección completa.
- Solo el encolado mira si la variante está apagada (`enqueue-stock-command.use-case.ts:84`); quien aplica el comando no.

## Correcciones a los arreglos del informe

Van junto con su hallazgo. Sin ellas, el arreglo crea un error nuevo.

- **DB-06, el par podía sumarse dos veces.** La página pide registrarlo a mano, pero una entrega en `needs_review` todavía se puede reintentar por la API (`event-deliveries.controller.ts`). `docs/operacion.md` (10.1) dice: «Antes de reintentar una entrega `order.returned`, mira en Inventario si el par ya se registró a mano». Como los reintentos automáticos terminan en unos 8 segundos (`delivery-policy.ts`), pasados 10 minutos ya no llega solo.
- **DB-11, qué es obligatorio en `PUT /delivery`.** `deliveryMode` sigue obligatorio. Con `DELIVERY` y sin `address`, se conserva la dirección guardada; si no hay ninguna, 422 en `address`. Lo mismo con `TERMINAL` y sus campos `city` y `recipientName`.
- **DB-21, el botón chico no quedaría chico.** `min-h-12 px-5 text-base` están en la clase base (`button.tsx:9`) y `cn` no anula clases. Esas tres pasan a la variante `size: 'default'`, que es la de por defecto, y `size: 'card'` lleva las suyas.
- **DB-24, en la computadora nunca se volvería a ordenar.** Con las tres columnas a la vista nadie cambia de columna. Se suma un momento más: también se ordena cuando pasan 2 minutos sin tocar, sin escribir y sin desplazarse, con los 500 ms en que se ignora el toque.
- **DB-27, «Volver» no haría nada en una pestaña nueva.** Ahí el origen es el tablero, pero no hay página anterior. Solo se usa `history.back()` si además `history.length > 1`; si no, navega al destino.

## Descartado que se recupera

- **13-M2.** Se descartó porque citar un requisito prueba sus escenarios. Pero 8.1 enumera los recorridos y deja fuera cuatro. 8.1 suma: deslizar a «Listos», «Todo preparado» con «Ver listos», Tab y foco tras marcar, y abrir una tarjeta en otra pestaña. Es menor y entra en DB-41.

Los otros 10 descartes están bien.
