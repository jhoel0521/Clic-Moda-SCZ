INFORME: 01-reglas-y-concurrencia
LEÍDO: review/ronda-2/instrucciones.md; design.md (entero); proposal.md; tasks.md (grupos 1 a 2 y las líneas citadas); specs/order-refunds/spec.md; specs/order-lifecycle/spec.md; admin-orders/spec.md (solo las líneas 270-302); review/ronda-1/consolidated_review_report.md (OR-01, 02, 08, 20); código: orders/domain/entities/order-confirm.ts, order-cancel.ts, order-reconcile.ts, order-return.ts, application/support/delivery-refusals.ts. No miré comprobacion.md ni resolucion.md.
CONFIRMADOS: OR-01, OR-02, OR-08, OR-20
A MEDIAS: ninguno
VEREDICTO: Las reglas de D2 y las specs dicen lo mismo y ninguno de los cinco recorridos termina con dinero devuelto dos veces ni con una corrección pisada, salvo lo ya aceptado en Risks. Solo hay dos fallos Menores, ambos en el caso de atención.

Recorrido a mano, todo contra design.md:109-122 y spec.md:138-235:
- **Respuesta perdida.**
  - Registrar con la misma `key` encuentra `DONE` con esa `key` y da `SAME`.
  - Quitar repetido da `VOID` y `SAME`.
  - Abrir repetido da `SAME`, aunque ya sea `VOID`.
  - Corregir repetido da `DUE` y `SAME`.
- **Misma cuenta en dos teléfonos.** El segundo trae otra `key` y encuentra `DONE`, así que da `REFUND_CONFLICT`. Abrir con los mismos datos y la misma persona da `SAME` en los dos teléfonos, y queda una sola devolución.
- **Reintento después de una corrección.** Corregir deja `DUE` con `lastKey` igual a la `key` de Ana. Su reintento da 409. Si Luis vuelve a registrar, el reintento encuentra `DONE` con otra `key` y también da 409.
- **Quitar y reintentar.** Es simétrico al anterior y da 409.
- **Corregir una `VOID`.** Una `UNUSED` o `EXTRA` vuelve a `DUE`. Una `PAIRS` da 409. Las CHECK de `due`, `done` y `void` en design.md:223-227 aceptan que `last_key` se conserve.
- **Fuera de lo aceptado.** Corregir, quitar y corregir otra vez deja entrar un reintento viejo. Es la misma forma que el aviso de design.md:398, pero con tres acciones y no con dos correcciones. No lo cuento como hallazgo.

«Como mucho una `UNUSED`»:
- **Cancelar.** `cancelChange` sale con `DONE` si el pedido ya está `CANCELLED` (order-cancel.ts:41), así que la abre una sola vez.
- **Confirmar un pago de un cerrado.** design.md:130 y order-lifecycle spec.md:75 coinciden. Sin ninguna `UNUSED` la abre y abre el caso; con `DUE` o `DONE` no abre nada; con `VOID` abre solo el caso. `confirmClosed` hoy es order-confirm.ts:66-70. Las dos llamadas pasan por el bloqueo de `modify`, así que no hay carrera.
- **Relleno de la migración.** Es una fila por pedido (design.md:233) y cubre `SALE_AFTER_CLOSE` con pago, que es el único otro caso con pago. Si se vuelve a subir tras deshacer, un pedido con `SALE_AFTER_CLOSE` y `UNUSED` ya registrada recibe otra `DUE`. Design.md:235 lo niega, pero design.md:409 lo reconoce («Una `SALE_AFTER_CLOSE` ya devuelta vuelve a "Por devolver"»). No es hallazgo.

OR-08: design.md:105 y 116-120 usan `REFUND_NOT_FOUND`, design.md:171 y tasks.md:68 lo suman a `DeliveryRefusal`, que hoy solo tiene `NOT_FOUND` (delivery-refusals.ts:9). Resuelto.
OR-20: una `EXTRA` en un pedido cancelado o rechazado con pago (design.md:112) no choca con «como mucho una `UNUSED`». Tampoco choca con el caso de atención, porque este solo mira `UNUSED` `DUE`. El `amount_cents` y `opened_by` de la CHECK se cumplen.

### [MENOR] Una `UNUSED` quitada, con otra devolución viva, no se puede corregir y su caso nadie lo cierra
- Viene de: arreglo nuevo (OR-02 más D7)
- Dónde: design.md:130 y 308; admin-orders/spec.md:274; order-refunds/spec.md:66-67
- Qué falla: Un pedido `CANCELLED` tiene la `UNUSED` en `VOID` («Ya devuelto antes del cambio») y además una `EXTRA`. Alguien confirma un pago más y recibe 409 con el caso `PAYMENT_ON_CLOSED_ORDER` «para que alguien corrija la quitada». Pero la `VOID` sale del bloque, porque solo se muestra la última cuando todas están quitadas, y no hay botón «Corregir» que mostrar. El caso solo se cierra por accidente: si se registra o quita otra devolución, porque design.md:133 no restringe el cierre a la `UNUSED`. Con la `EXTRA` ya `DONE` no queda ninguna acción que lo cierre.
- Prueba: admin-orders/spec.md:274 «Una devolución quitada sale del bloque, salvo que sea la última que queda»; design.md:308 «Con todas quitadas, el bloque muestra la última».
- Arreglo: En admin-orders/spec.md:274 y design.md:308, sumar «o es una `UNUSED` quitada mientras el pedido tenga el motivo `PAYMENT_ON_CLOSED_ORDER`». En design.md:133, cambiar «Al registrar o quitar» por «Al registrar o quitar la `UNUSED`», como ya dice order-lifecycle spec.md:44 y su escenario «Case closed by its refund».

### [MENOR] design.md:133 y order-lifecycle spec.md:44 definen distinto cuándo se limpia el caso
- Viene de: arreglo nuevo
- Dónde: design.md:133; specs/order-lifecycle/spec.md:44
- Qué falla: El diseño limpia el motivo al registrar o quitar cualquier devolución cuando no queda una `UNUSED` `DUE`. La spec lo limpia solo al registrar o quitar la `UNUSED`. Con una `UNUSED` en `VOID` y el caso abierto por confirmar otro pago, quitar una `EXTRA` ajena cierra el caso según el diseño y no según la spec. Quien construya sigue el diseño y las pruebas de la spec fallan o no existen. Se arregla con el mismo texto que el hallazgo anterior.
- Prueba: design.md:133 «Al registrar o quitar, si el motivo es … y no queda ninguna `UNUSED` `DUE`, se limpia»; spec.md:44 «al registrar o quitar la devolución `UNUSED` del pedido».
- Arreglo: Lo mismo que arriba: «Al registrar o quitar la `UNUSED`, si el motivo es … y ya no queda ninguna `UNUSED` `DUE`, se limpia».

Tras el último hallazgo no hay más (sin resumen).
