LEÍDO: `proposal.md`, `design.md`, `tasks.md`, `specs/admin-orders/spec.md`, `specs/order-refunds/spec.md`, `instrucciones.md`, la norma de preparación para construir y `.ux/standard/components.md`. Del código leí `apps/admin/src/components/pedidos/` (OrderPage, ReturnDialog, useOrderActions, OrdersBoard, ActionBar, OrderSummary, RestockNote, OrderHistory, OrderProblem, order-fixtures, ReturnDialog.test, OrderPage.test), `components/ui/` (dialog, option, checkbox), `lib/` (orders, delivery-steps, dispatch, modal, client-api) y `components/despacho/card-text.ts`. No comprobado: `OrderSteps`, `DeliverySection`, `OrdersBoard.test`, `useListPlace` y los e2e.

VEREDICTO: Los estados de carga, error y sin conexión del panel casi todos están. Pero un supuesto sobre el código es falso, dos casos de red y de conflicto con dinero real los decidiría quien construya, y la pantalla con dos devoluciones y la ventana de dinero con el teclado abierto no tienen forma definida.

### [MAYOR] D7 construye un `radio-group` que ya existe como `Option` y `OptionGroup`
- Dónde: `design.md:13` («no tiene un control para elegir una opción entre pocas»), `design.md:257`, `tasks.md:95-97` (tarea 5.2).
- Qué falla: Existen `ui/option.tsx` con `Option` y `OptionGroup`, hechos para 2 a 5 opciones exclusivas. `OrderProblem.tsx` y `DeliveryForm.tsx` ya los usan en esta misma página. La tarea 5.2 crea una pieza duplicada con otro estilo y otra manera de tocar. También edita `components.md` para documentarla, y ahí ya está la fila «Opción» (`components.md:15`).
- Prueba: `option.tsx:19-46`; `OrderProblem.tsx:69-92`, que ya tiene el error con `role="alert"` bajo el grupo; `@base-ui/react` ya está en `package.json:26`, pero eso no justifica otra pieza.
- Arreglo: Quitar 5.2 y la línea de `design.md:13`. Motivo y medio usan `Option` dentro de `OptionGroup`, con el error como en `OrderProblem.tsx:84-89`. Si se quiere el error unido al grupo por `aria-describedby`, la tarea 5.2 pasa a ser «agregar `error` a `OptionGroup`», sin pieza nueva. Los pasos de 5.1 y 6.x no dependen de 5.2.

### [MAYOR] El número `no` de una devolución abierta no se fija: reintentar tras perder la respuesta puede duplicar un `EXTRA`
- Dónde: `design.md:143` y `design.md:104`, `spec order-refunds:119-123`, `design.md:320`. El panel no dice cuándo calcula `no`.
- Qué falla: Atención abre «Otro motivo» de Bs 280 por «Pagó dos veces» y la respuesta no llega. El corte a los 10 s lo trata como falta de conexión y la ventana queda abierta con «No se pudo guardar». En el servidor sí se guardó. A los 15 s la lectura automática trae la devolución nº 1. Atención toca otra vez. Si el panel calcula `no` al enviar, manda 2, que es «el siguiente», y se abre una segunda `EXTRA` de Bs 280. La idempotencia por `no` solo sirve si `no` se fija al abrir la ventana. Si Atención cambia el monto antes de reintentar, la respuesta es `REFUND_CONFLICT`, también sin texto.
- Prueba: `useOrderActions.ts:234-242` (corte a 10 s), `:281-282` (cualquier fallo sin respuesta pasa a red), `:541` (`usePolling` cada 15 s).
- Arreglo: Añadir a D7: «`OpenRefundDialog` calcula `no` al abrirse (el mayor `no` de `refunds` más 1, contando las `VOID`) y lo conserva hasta cerrarse, aunque la lectura automática traiga otras devoluciones. Un reintento manda el mismo `no`.» Añadir la prueba a 6.3: «tras una respuesta perdida y una lectura con la devolución nº 1, el reintento sigue enviando `no` 1».

### [MAYOR] Los 409 de devoluciones no tienen texto ni forma de elegirlo, y el panel no sabe quién es «otra persona»
- Dónde: `design.md:273` («lo explica en la página»), `tasks.md:101`, `admin-orders/spec.md:105-107`.
- Qué falla: Solo hay un texto: «Otra persona ya registró esta devolución…». Faltan los de estos casos, y quien construya tendría que inventarlos:
  - abrir con `no` saltado u ocupado por otra persona;
  - corregir con otra hora (`reopen`, «Late correction»);
  - quitar una `DONE` («primero se corrige»);
  - abrir `PAIRS` con el pedido en camino (`ORDER_TRANSITION_CONFLICT`);
  - quitar una `PAIRS` con el pedido ya enviado («el pedido salió sin ese par y hay que devolver su dinero»);
  - «Volver a…» desde un entregado con un par devuelto.
- Además `explain()` solo mira `status === 409` y elige el texto con `CONFLICTS[scope]`, que depende del pedido y no del código. `ORDER_REFUND_CONFLICT` y `ORDER_TRANSITION_CONFLICT` quedan iguales. `PageFailure` solo pinta los scopes `page`, `step` y `pay`.
- «Otra persona ya registró» sería falso cuando fue la misma persona con otro monto, tras una respuesta perdida. Para distinguirlo hay que comparar `doneBy` con quien opera. D4 manda ids (`design.md:167`), pero `OrderPage` solo recibe `canOperate` y no sabe su propio id.
- Prueba: `useOrderActions.ts:57` (`Scope`), `:217-226`, `:280-291`, `:117-118`; `OrderPage.tsx:287-290`; `client-api.ts:9-15` (el código llega en `ApiError.code`, sin usarse en `explain`).
- Arreglo: Escribir en D7 una tabla «ruta y código y texto» con los seis textos. Fijar que `explain` lee `thrown.code`. Fijar que el texto de «ya registrada» dice «Ya estaba registrada» cuando coinciden persona y monto, y «Otra persona ya registró…» si no, con el id de quien opera añadido al contrato (`viewerId` en `OrderPage`, como `CaseCard`). Añadir los scopes `refund-*` a `Scope`, `CONFLICTS` y `PageFailure`.

### [MAYOR] Con dos devoluciones a la vez no se sabe cuál se registra, y la pantalla rompe «una acción principal por bloque»
- Dónde: `design.md:268`, `design.md:278-279`, `design.md:323` («Cada una con su botón»), `design.md:238-251` (el dibujo muestra una sola), `tasks.md:150`.
- Qué falla: Un pedido de Bs 480 con un par apartado de Bs 200 y un cierre de Bs 280 tiene dos `DUE`. D7 pone «Registrar devolución» ancho completo dentro del bloque, más «Pedirle su QR» y «No hay nada que devolver» por cada una: seis controles en un bloque, dos botones principales. La hoja «Registrar devolución» no dice qué devolución es. Solo el monto del botón («Ya devolví Bs 200,00») las distingue. Con «Pedirle su QR» pasa lo mismo: el mismo texto sale dos veces. `admin-orders/spec.md` no tiene ningún escenario de dos devoluciones; solo se pide una captura en 9.3.
- Arreglo: Fijar en D7: «Cada devolución es su propia `Card` dentro del bloque, con su motivo como título. «Registrar devolución» es `primary` solo en la más antigua y `secondary` en las demás. La hoja repite el motivo y el número («Devolución 2 · 1 de 2 · Mocasín 37 café»). «Pedirle su QR» sale una sola vez por bloque. «No hay nada que devolver» es el enlace de cada tarjeta.» Añadir el escenario «Two refunds at once» a `admin-orders`, con su prueba en 6.1.

### [MAYOR] «Devolver dinero» no dice cómo elegir cuántos pares, y los pares que quedan se calculan mal en cinco sitios
- Dónde: `admin-orders/spec.md:114` («los pares, cuántos y si vuelven a la venta»), `design.md:244-247` (solo casilla y «Vuelve a la venta»), `tasks.md:101,108,113`.
- Qué falla:
  - **Cuántos.** Para devolver 1 de una línea de 2 pares no hay control en el dibujo ni pieza en la lista de tareas (un selector o un contador). El implementador decide, y es una pieza nueva sin norma.
  - **Pares que quedan.** Con `outUnits`, la cuenta de pares sale mal en estos sitios, y 6.4 solo nombra `ReturnDialog`:
    - la ayuda «Marca solo si vuelven los N» (`ReturnDialog.tsx:63`);
    - `pairsBack` y `backText` (`RestockNote.tsx:7-20`);
    - `returnedSummary`, que dice «1 de 2 pares vuelve» cuando el pedido solo lleva 1 (`useOrderActions.ts:204-207`);
    - el importe de la línea `priceCents * units` (`OrderSummary.tsx:43`);
    - `RestockNote`, que solo mira `returnedLines` y solo si el pedido está `RETURNED` (`RestockNote.tsx:52`). Un par apartado por devolución con `restock` no se verá en un pedido cerrado después.
  - **Un solo motivo.** En «pedido en camino» y «una sola línea» la hoja ofrece solo «Otro motivo». No se dice si la pregunta se muestra con una única opción marcada. «Devolver dinero» tampoco tiene texto para un pedido `RETURNED`, que sigue `PAID`, donde `PAIRS` da 409 y `EXTRA` vale.
- Arreglo:
  - Añadir a D7 la pieza para elegir 1 a N (un `Select` de 1 a `unitsLeft`, o dos botones − y +) y su prueba.
  - Crear en `lib/refunds.ts` un solo `unitsLeft(line)` igual a `units - outUnits` y usarlo en los cinco sitios, nombrándolos en 6.1 y 6.4.
  - Con un solo motivo, la hoja muestra el título «Otro motivo» sin radio.
  - Escribir el texto de `RETURNED` («El pedido ya se cerró: solo puedes devolver dinero por otro motivo»).

### [MAYOR] La hoja «Registrar devolución» con el teclado abierto en 360 px: la decisión queda a una prueba manual
- Dónde: `design.md:238-251` (botones lado a lado), `design.md:258` (`parseMoney`), `tasks.md:91-93,151`, `ui/dialog.tsx:11-12`, `lib/modal.ts:5-6`.
- Qué falla:
  - **Botones.** Los dibujos ponen «Volver» y «Ya devolví Bs 280,00» en una fila. Todas las hojas de hoy los apilan a todo el ancho (`ReturnDialog.tsx:136-141`). Con «Ya devolví Bs 1250,00» (cuatro cifras) en 328 px la fila no cabe y se parte en dos líneas.
  - **Teclado.** La hoja es `max-h-[90dvh]` con scroll. En iPhone el teclado no cambia `dvh`. Con el teclado decimal de iPhone (sin tecla «Listo») el botón de confirmar queda debajo y hay que deslizar la hoja. Además `openModal` pone el foco en `data-safe` («Volver», al fondo) y la hoja abre ya deslizada al final, con el monto oculto.
  - **Sin definir.** No se dice `inputMode` del monto ni si el valor ya puesto se selecciona entero al tocar.
  - **`parseMoney`.** En 5.1 la prueba nombra «1.250,00» sin decir el resultado. La regla «más de dos decimales no vale» da ambigüedad con el punto como separador de miles. Un monto mal leído mueve dinero.
  - **Solo manual.** 9.3 pide «A mano … sin tapar el botón», sin arreglo previsto si falla.
- Arreglo:
  - Botones apilados, `block`, con el principal primero y «Volver» con `data-safe` debajo, como `ReturnDialog`.
  - Campo del monto con `inputMode="decimal"`, `enterKeyHint="done"` y `onFocus` que selecciona el texto.
  - Foco inicial en el monto, no en «Volver».
  - `parseMoney`: «1.250,00» y «1250,00» valen 125000; «1.250» sin coma vale 125000; «250.50» vale 25050; lo demás inválido. Cada caso lleva su resultado en la prueba de 5.1.
  - La hoja `sheet` lleva `pb` de zona segura y su contenedor se vuelve `overflow-y-auto` con el botón principal pegado abajo (`sticky bottom-0`).

### [MAYOR] D4 no da la hora del servidor para «desde hoy / hace N días», y quitar un par con ingreso pendiente dice algo falso
- Dónde: `design.md:162,258`, `admin-orders/spec.md:53-65,155-157`, `design.md:178`.
- Qué falla:
  - **Reloj.** `refundDue.since` y `openedAt` son horas, pero `GET /orders` no trae la hora del servidor. `sinceText` usará `Date.now()` del teléfono, como hace `OrdersBoard` hoy. El resto del panel ya fijó lo contrario: «Horas: salen del reloj del servidor, no del teléfono» (`dispatch.ts:273-283`, con `serverNow` en el tablero). Un teléfono con la hora corrida muestra «desde ayer» y el aviso de otro día cuando es de hoy, o al revés. Eso es lo que decide a quién se le recuerda primero.
  - **Ingreso pendiente.** El escenario «Pair already back on sale» solo cubre el ingreso `APPLIED`: «Ya se sumó a Inventario: descuéntalo ahí». Con `PENDING` (aún no entra) o `FAILED` el texto es falso. Si se quita la devolución, el par vuelve al pedido y el ingreso pendiente igual se aplica después. Queda stock de más, sin aviso.
- Arreglo:
  - Añadir `serverNow` a la respuesta de `GET /orders` y a la de la página (D4), y que `sinceText(since, serverNow)` lo use. Añadir en 5.1 una prueba con el reloj del teléfono corrido.
  - Para el ingreso, escribir tres textos en D7: `APPLIED` como hoy; `PENDING`, «Todavía se está sumando a Inventario. Espera a que termine y descuéntalo ahí»; `FAILED`, «No llegó a Inventario: no hay nada que descontar». Añadir los escenarios «Pair still being added» y «Pair not added».
