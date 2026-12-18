LEÍDO: instrucciones.md, feature-spec-standard.md, proposal.md, design.md, tasks.md, specs order-refunds, order-delivery y order-lifecycle, y el código de order-return, order-cancel, order-confirm, order-delivery, order-delivery-back, order-problem, order-reconcile, order.entity.ts (270-450), cancel-order.use-case.ts y confirm-payment.use-case.ts. No comprobado: la migración, los repositorios y los controladores del plan (aún no existen) y cómo el panel resuelve hoy `SALE_AFTER_CLOSE`.

VEREDICTO: la máquina de estados aguanta casi todos los pares de acciones, porque `modify` serializa por el bloqueo de la fila. Tiene cuatro huecos: dinero que la migración no ve, dinero debido dos veces en un pedido cerrado, un reintento de «registrar» que deshace una corrección, y stock contado dos veces.

### [MAYOR] La migración busca los pedidos cerrados por el motivo de atención y deja fuera a los que ya lo perdieron
- Dónde: `specs/order-refunds/spec.md:234` (requisito «Orders closed before this change owe their money»), `design.md:210`, `tasks.md:38-39`.
- Qué falla: la migración abre `UNUSED` solo a los `CANCELLED` o `REJECTED` con `CANCELLED_WITH_PAYMENT` o `PAYMENT_ON_CLOSED_ORDER`. Ese motivo es una sola columna y cualquier otro caso lo pisa.
  - Caso: Ana cancela un pedido vencido con pago, queda `CANCELLED_WITH_PAYMENT`. Después llega una venta tardía y la conciliación escribe `SALE_AFTER_CLOSE` encima.
  - Ese pedido tiene el pago anotado (`paymentClaimedAt`), pero la migración no le abre devolución. Su dinero queda fuera de «Por devolver» justo donde el cambio promete que nada se pierde.
  - El caso `PAYMENT_ON_CLOSED_ORDER` de un `REJECTED` se pierde igual.
- Prueba: `order-reconcile.ts:144-147` (`flagAttention` reemplaza el motivo) y `order-reconcile.ts:271-272` (`closedRules` lo hace en `CANCELLED` y `REJECTED`). Un grep en `services/api/src` no muestra nada más que limpie ese motivo en un cerrado. `order-cancel.ts:24` y `order-confirm.ts:68` son los que lo ponen.
- Arreglo: usar el pago anotado como condición, no el motivo.
  - Requisito, texto de 330 caracteres: «Al aplicar la migración, todo pedido `RETURNED` SHALL quedar con una devolución `RETURN` `DUE` por su total, y todo `CANCELLED` o `REJECTED` con el pago anotado, sea cual sea su motivo de atención, con una `UNUSED` `DUE`, para que una persona la registre o la quite. Deshacer la migración MUST NOT perder pedidos.»
  - En `design.md:210`, la condición pasa a ser `status IN ('CANCELLED','REJECTED') AND payment_claimed_at IS NOT NULL`.
  - Agregar el escenario «Cancelled with a late sale» a `refunds-migration.e2e-spec.ts`.

### [MAYOR] Un pedido cerrado puede deber el mismo pago dos veces
- Dónde: `design.md:119` (`confirmClosed` abre `UNUSED` «si no hay una `DUE`»), `design.md:110` (corregir sin tope), `specs/order-refunds/spec.md:43` y `specs/order-refunds/spec.md:53-55`, `tasks.md:78-80`.
- Qué falla: la regla de no duplicar solo mira las `DUE`, y hay dos caminos para que salgan dos.
  - Camino 1: un pedido `CANCELLED` ya tiene su `UNUSED` en `DONE`, porque Luis devolvió los Bs 280. Una pestaña vieja de Ana, o un doble toque, vuelve a confirmar el pago. `claim` no cambia nada, pero `confirmClosed` ve que no hay `DUE` y abre otra `UNUSED` de 28000. El pedido debe Bs 280 que ya devolvió. Lo mismo pasa si la primera quedó `VOID`.
  - Camino 2: la `UNUSED` n.º 1 está `DONE` y la n.º 2 está `DUE`. Alguien «corrige» la n.º 1 (`reopen`) y quedan dos `DUE` por el total.
  - También pasa en la carrera de confirmar el pago de un `RESERVED` con cancelar, si el registro llega antes del paso 4 (`confirm-payment.use-case.ts:60-63`). Es una ventana corta.
  - `expectedStatus` solo protege si la pantalla lo manda y solo acepta `RESERVED` (`confirm-payment.use-case.ts:33-40`).
- Prueba: `order-confirm.ts:66-70` y `order-confirm.ts:92-93` (cerrados siempre responden `CONFLICT` y guardan). El plan no tiene ningún escenario con una `UNUSED` `DONE`, y `tasks.md:79` no prueba registrar contra confirmar un cerrado.
- Arreglo:
  - Cambiar el requisito (`spec.md:43`) y D2: confirmar un `CANCELLED` o `REJECTED` abre `UNUSED` solo si el pedido no tiene ninguna `UNUSED` que no sea `VOID`.
  - Corregir una `UNUSED` MUST responder 409 `ORDER_REFUND_CONFLICT` si ya hay otra `UNUSED` `DUE` o `DONE`.
  - Escenarios nuevos: «Payment confirmed again after the refund» y «Reopen with another one alive».
  - Sumar a 3.7 el par «confirmar un cerrado» con «registrar».

### [MAYOR] Un reintento de «registrar» deshace una corrección ajena
- Dónde: `design.md:108` («Registrar»), `specs/order-refunds/spec.md:129-157` y `:159-168`.
- Qué falla: «registrar» no lleva ninguna marca de lo que la persona vio, y «corregir» sí (`at`).
  - Ana registra Bs 280 por QR y la respuesta se pierde.
  - Luis ve «Devuelto por QR», sabe que fue efectivo y corrige: la devolución vuelve a `DUE`.
  - Ana, con red otra vez, repite el toque. Su petición cae sobre una `DUE`, no hay `DONE` que compare, y registra QR de nuevo, pisando la corrección.
  - Luis ahora recibe 409 con el texto «escribe a la clienta si también pagó», que es falso. Eso es un reintento que hace algo distinto, justo lo que el plan ya evitó con `at` en el paso (`order-delivery/spec.md:20-22`).
- Prueba: `design.md:108`. La única guarda es `DONE` con la misma persona, monto y medio. Ni la spec ni 3.7 cubren registrar contra corregir.
- Arreglo:
  - Agregar la columna `due_since timestamptz` (la hora en que quedó `DUE`: apertura o última corrección), con `NOT NULL` en `DUE`.
  - El cuerpo de `done` lleva `since`. Si la devolución está `DUE` con otro `due_since`, responde 409 `ORDER_REFUND_CONFLICT`. El `SAME` de `DONE` queda como está.
  - Escenario «Retry after a correction» y el par «registrar con corregir» en 3.7.

### [MAYOR] Quitar una devolución `PAIRS` con stock devuelto deja el par contado dos veces al cerrar
- Dónde: `design.md:118` (`unitsLeft` en el cierre), `design.md:178` («Quitar… no descuenta el stock»), `specs/order-refunds/spec.md:181-194`, `order-delivery/spec.md:75-77`.
- Qué falla: D5 acepta que quitar no descuente. Pero el par vuelve al pedido, y el cierre siguiente lo trata como par que queda.
  - Atención aparta un par con `restock` verdadero, y el inventario suma 1.
  - Aparece el par y quitan la devolución. El pedido tiene los dos pares y el stock sigue con el +1.
  - Después cierran con devolución y `restockLines` incluye esa línea. `unitsLeft` cuenta el par y el inventario suma otro +1 con la clave `order-return:<id>:<lineNo>`.
  - Un solo par físico queda dos veces en inventario. La ventana de quitar avisa del primer +1 (`design.md:178`), no de este segundo.
- Prueba: `order-return.ts:77-82` hoy devuelve `units` de la línea. El plan lo cambia a `unitsLeft`, que excluye solo las `VOID` (`tasks.md:20`).
- Arreglo: no se puede arreglar sin elegir.
  - Opción mínima: `unitsLeft` para el reingreso del cierre resta también los pares de una `PAIRS` `VOID` que tenía `restock` con estado `APPLIED` o `PENDING`.
  - Escenario en `order-delivery`: «Closed after a voided pair that was restocked».
  - Si el dueño prefiere dejarlo, que la ventana de cierre lo avise.

### [MENOR] D9 dice «el problema se da por resuelto» y la spec lo deja abierto
- Dónde: `design.md:305` contra `specs/order-refunds/spec.md:99-101` («With an open problem»).
- Qué falla: la spec dice que el problema `PAIR_MISSING` sigue abierto hasta que alguien lo resuelve. `advance` responde `PROBLEM_OPEN` mientras haya uno (`order-delivery.ts:55`).
  - Si el equipo lee D9, aparta el par y espera que el almacén pueda marcar «listo». El almacén queda bloqueado hasta que alguien toque «Ya se resolvió», y el plan no dice quién ni dónde.
- Prueba: `design.md:305`, `spec.md:99-101`, `order-delivery.ts:55`.
- Arreglo: cambiar la fila de D9 por «el problema sigue abierto: quien aparta el par toca “Ya se resolvió”». Si lo que se quiere es cerrarlo solo, sería otra cosa: abrir y cerrar el problema en el mismo cambio, con su anotación.

### [MENOR] Abrir de nuevo una devolución ya quitada responde 200 y el cliente cree que está viva
- Dónde: `design.md:101-102` (paso 1 de «Abrir»), `specs/order-refunds/spec.md:118-127`.
- Qué falla: si Ana abre `PAIRS` n.º 1, el Gerente la quita, y la petición de Ana se repite, el paso 1 ve el mismo `no` con los mismos datos y devuelve `SAME` (200). La respuesta trae la devolución en `VOID`.
  - Esto es correcto, pero la spec no dice que un `SAME` sobre una `VOID` devuelve el estado real, ni que la pantalla debe leer `status`. Una pantalla que da por buena cualquier 200 le dice a Ana que el par quedó apartado.
- Prueba: `design.md:101-102`. No hay escenario para este caso.
- Arreglo: agregar al requisito «Opening a refund twice leaves one» la frase «La respuesta trae el estado actual, también `VOID`», y un escenario «Retry after it was voided». En 6.1 y 6.3, el panel debe mirar `status` antes de mostrar «Apartado».
