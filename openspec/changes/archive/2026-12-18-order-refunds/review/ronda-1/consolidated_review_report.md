# Revisión consolidada, ronda 1: order-refunds

## Resumen

- Los doce informes traen **77 hallazgos en bruto: 56 mayores y 21 menores**, más dos notas del informe 01 que no son hallazgos. Unidos los repetidos y quitados los que no se sostienen, quedan **38: 2 bloqueantes, 25 mayores y 11 menores**. Se descartan enteros 5 y en parte otros 13 (abajo, con su prueba). Uno, 01.4, pasa al dueño (D-1).
- Los más graves:
  - **OR-01 (bloqueante).** Registrar y quitar no saben qué intento llega. Dos teléfonos con la misma cuenta devuelven el dinero dos veces y los dos reciben 200. Un reintento tardío deshace la corrección de otra persona.
  - **OR-02 (bloqueante).** Volver a confirmar el pago de un pedido cancelado cuya devolución ya se registró abre otra deuda por el total.
  - **OR-03.** El relleno de la migración rellena `RETURNED` que en producción no existen. La tienda promete dinero de pedidos viejos antes de que el equipo los revise.
  - **OR-04.** D9 dice que el problema se cierra solo al apartar el par y la spec dice que sigue abierto.
  - **OR-06 a OR-10.** El contrato de D4 no alcanza para construir: no dice de dónde sale `refunds` público ni qué es `cents`, ni dónde viven las devoluciones del personal. Además, un 404 sale con el código equivocado y un escenario de eventos no puede pasar.
  - **OR-11 y OR-12.** Faltan cuatro requisitos MODIFIED de `dispatch-board` y tres descripciones pasan de 500 caracteres.
- Cada arreglo dice el archivo, el texto de hoy y el nuevo, o la instrucción exacta. Las 26 descripciones de requisito que cambian o se agregan se contaron con un script: todas quedan en 500 o menos. La más larga es «Each order keeps its delivery history», con 500.
- Los arreglos dan por buena la opción A de la decisión D-1. Si el dueño elige B, al final de D-1 está la lista de lo que se borra.

## Decisiones que necesitan al dueño

### D-1. Un par que la clienta devuelve en buen estado: ¿vuelve solo al inventario o lo suma una persona?

Hoy el plan lo hace solo: al apartar el par con «Vuelve a la venta», el sistema suma 1 en Inventario (D5). El informe 01 pide quitarlo, porque es la pieza más cara del plan. Cambia cómo trabaja quien recibe el par. Las dos opciones fallan igual en un caso: si después se quita esa devolución, alguien tiene que descontar el par a mano.

- **A. Vuelve solo (como hoy en el plan).** Quien aparta el par marca una casilla, igual que en «Cerrar con devolución». Cuesta el evento `order.pairs_returned`, su clave, el estado del ingreso por línea y la tarea 4.1.
- **B. Lo suma una persona.** La ventana dice «Súmalo en Inventario como Devolución de cliente». El inventario no cambia, pero hay un paso más cada vez que una clienta devuelve un par.

**Recomiendo A.** Es el mismo gesto que el cierre, que ya suma solo. Quitarlo ahorra código, pero no evita ningún error, y agrega trabajo en el caso más común.

Si elige B, se borra:
- D5 entera, y el escenario OR «Given-back pairs return to stock once» con su requisito;
- `lines[].state` de D4 y el cambio de `ReturnRestockPort` en D3;
- la tarea 4.1, y de 2.4 la parte de reingreso;
- OR-05, OR-30 y el punto de `describe-staff-order` de OR-25.

También se quitan:
- en OR-10 y en OR «Refund notes never leave the staff routes», la mención a `order.pairs_returned`;
- los textos de la ventana que hablan de Inventario: en AO «Returned after delivery», «y si volvió a Inventario»; en AO «A refund can be corrected or removed», la frase del ingreso de OR-24 y los escenarios «Pair already back on sale», «Pair still being added» y «Pair not added», que pasan a un solo texto: «El par vuelve al pedido. Si lo sumaron en Inventario, descuéntalo ahí.».

## Hallazgos

### Bloqueantes

#### OR-01 Registrar, corregir, quitar y abrir no saben qué intento llega

- **Dónde:** design.md:101-112 (D2), :144-146 (D4), :189-204 (D6), :270 (D7), :319-320 (D9); specs/order-refunds/spec.md:118-127, :148-179.
- **Qué falla:** la única marca de un registro es «misma persona, mismo monto y medio» (design.md:108). Así fallan tres casos reales:
  - **Misma cuenta en dos teléfonos.** Los Risks admiten cuentas compartidas (design.md:331). Dos personas con la misma cuenta abren la devolución de Bs 280, mandan el QR y tocan «Ya devolví». La segunda recibe 200 `SAME`: la clienta cobra Bs 560 y nadie se entera.
  - **Reintento después de una corrección.** Ana registra QR y se pierde la respuesta. Luis corrige, porque fue en efectivo, y la devolución vuelve a `DUE`. Ana reintenta: su petición cae en una `DUE` y registra QR otra vez, pisando la corrección. Lo mismo pasa con «quitar»: una `VOID` corregida vuelve a quitarse y el dinero deja de verse.
  - **Abrir con `no` calculado al enviar.** Se pierde la respuesta de una `EXTRA` n.º 1, la lectura de 15 s la trae, y el reintento manda `no` 2: se abre una segunda `EXTRA` por el mismo dinero.
  - Además, la spec de corregir se lee de dos formas: «Ya `DUE` MUST responder 200 sin cambios; con otra hora, 409» (spec.md:160). Y un `SAME` sobre una devolución ya quitada responde 200 sin decir que está `VOID`.
- **Prueba:** design.md:108; design.md:331; `useOrderActions.ts:234-242` (corte a 10 s), `:281-282` (sin respuesta = falta de conexión, la ventana queda abierta) y `:541` (lectura cada 15 s); spec.md:160.
- **Severidad:** los informes 04 y 05 lo dieron como mayor. Queda **bloqueante**, porque construido así se devuelve el dinero dos veces sin aviso.
- **Decisión entre los informes:**
  - Se usa una sola marca: `key`, un uuid que la ventana crea al abrirse y repite en cada reintento. Se guarda como `last_key` al registrar o quitar, y **corregir no la borra**. Así cubre los tres casos:
    - respuesta perdida: misma `key`, 200;
    - otra cuenta, otro teléfono u otra persona: otra `key`, 409;
    - reintento tras una corrección: la `DUE` tiene esa misma `last_key`, 409.
  - El `due_since` del informe 04 no ve la cuenta compartida. La clave del informe 05 no ve el reintento tras una corrección si corregir la borra.
  - Se quita la comparación por persona, monto y medio, y el panel no necesita saber quién es (el `viewerId` del informe 09).
  - Se conserva el `at` de corregir. El informe 01 pide quitarlo, pero sin `at` un «Corregir» tardío deshace un registro bueno y deja el dinero otra vez por devolver.
  - `no` se fija al abrir la ventana, como pidieron los informes 09 y 11.
- **Arreglo:**
  - design.md:102, hoy: «1. Ya existe ese `no`: mismos `kind`, líneas (en cualquier orden), monto, nota y persona es `SAME`; si no, `REFUND_CONFLICT`.»
    Nuevo: «1. Ya existe ese `no`: mismos `kind`, líneas (en cualquier orden), monto, nota y persona es `SAME`, y la respuesta trae su estado actual, también `VOID`; si no, `REFUND_CONFLICT`.»
  - design.md:108, nuevo: «**Registrar**, con `key`: no existe, `REFUND_NOT_FOUND`; `DONE` con esa `key`, `SAME`; `DONE` con otra, `VOID`, o `DUE` cuya `lastKey` es la que llega, `REFUND_CONFLICT`; monto o nota inválidos, `INVALID`; registra y guarda la `key` en `lastKey`.»
  - design.md:110, nuevo: «**Corregir**, con `at`: no existe, `REFUND_NOT_FOUND`; `DUE`, `SAME` sin mirar `at`; una `PAIRS` `VOID`, o `at` distinta al milisegundo de `doneAt` (si está `DONE`) o de `voidedAt` (si está `VOID`), `REFUND_CONFLICT`; vuelve a `DUE` y borra lo registrado o la quita, menos `lastKey`.»
  - design.md:112, cambiar el principio a «**Quitar**, con `key`: no existe, `REFUND_NOT_FOUND`; `VOID`, `SAME`; `DONE`, o `DUE` cuya `lastKey` es la que llega, `REFUND_CONFLICT`;» y agregar «quita y guarda la `key`». El resto queda igual.
  - design.md:144, cuerpo: «`{ amountCents, method, note?, key }`». design.md:146, cuerpo: «`{ note, key }`».
  - design.md:193, después de la fila `opened_by…`, fila nueva: «`last_key` | `uuid`: la `key` del último registro o de la última quita; corregir no la borra».
  - design.md:200-202:
    - `due`: «`status = 'DUE'`: todo lo de registrar y de quitar, nulo, menos `last_key`».
    - `done` y `void`: suman «`last_key` no nulo».
  - design.md:270, nuevo: «- «Corregir» y el «Deshacer» del mensaje hacen lo mismo, con la hora que se vio. Cada ventana fija al abrirse su `key` (`crypto.randomUUID()`) y, la de abrir, su `no`: el mayor `no` de `refunds` más 1, contando las `VOID`. Los repite en cada reintento aunque la lectura automática traiga otras devoluciones. Una ventana nueva trae valores nuevos.»
  - design.md:320, nuevo: «| Se pierde la respuesta | Repetir no duplica: la ventana repite su `no` y su `key` |». Agregar después dos filas:
    - «| La misma cuenta en dos teléfonos | La segunda recibe 409, como dos personas |»
    - «| Reintento después de una corrección | 409: el registro se había guardado y alguien lo corrigió |»
  - spec.md:119, nuevo (377 caracteres): «Abrir una devolución SHALL llevar `no`: el mayor número del pedido más 1, contando las `VOID`, fijado al abrir la ventana y repetido en cada reintento. Si ya existe con ese número, los mismos datos y la misma persona, MUST responder 200 sin cambios y con su estado actual, aunque sea `VOID`; con otros datos u otra persona, o si se salta un número, 409 `ORDER_REFUND_CONFLICT`.»
    Escenario nuevo:
    ```
    #### Scenario: Retry after it was voided
    - **WHEN** Atención abre la `PAIRS` número 1, no le llega la respuesta, el Gerente la quita y Atención repite la misma petición
    - **THEN** recibe 200 con la devolución `VOID`, y la página dice «Esa devolución ya se había quitado.»
    ```
  - spec.md:149, nuevo (385 caracteres): «Registrar SHALL llevar `key`, un uuid que la ventana crea al abrirse y repite en cada reintento. Sobre una `DONE` con esa `key` MUST responder 200 sin cambios; con otra, 409 `ORDER_REFUND_CONFLICT` aunque sea la misma persona, porque pudo devolver el dinero otra vez. Sobre una `DUE` cuya última `key` es esa, porque alguien corrigió ese registro, también 409. Una `VOID` MUST dar 409.»
    Escenarios nuevos:
    ```
    #### Scenario: Same account on two phones
    - **WHEN** dos teléfonos con la misma cuenta registran la misma devolución, cada uno con su `key`, con el mismo monto y medio
    - **THEN** uno recibe 200 y el otro 409 `ORDER_REFUND_CONFLICT`

    #### Scenario: Retry after a correction
    - **WHEN** Ana registra por QR y no le llega la respuesta, Luis la corrige, y Ana repite la misma petición con su `key`
    - **THEN** Ana recibe 409 `ORDER_REFUND_CONFLICT` y la devolución sigue `DUE`
    ```
  - spec.md:160, nuevo (409 caracteres): «`POST /orders/:id/refunds/:no/reopen` con `at`, la hora del registro (`doneAt`) o de la quita (`voidedAt`) que se vio, SHALL volver a `DUE` una devolución `DONE` o `VOID`, borrando lo registrado o la quita salvo su `key`. Una ya `DUE` MUST responder 200 sin cambios, sin mirar `at`; con otra hora, 409 `ORDER_REFUND_CONFLICT`; sin `at` válida, 422 en `at`. Una `PAIRS` en `VOID` MUST NOT volver: se abre otra.»
  - spec.md:171, nuevo (277 caracteres): «`POST /orders/:id/refunds/:no/void` con `note` obligatoria y `key` SHALL pasar una devolución `DUE` a `VOID`. Ya `VOID` MUST responder 200 sin cambios; una `DONE`, o una `DUE` cuya última `key` es esa, 409 `ORDER_REFUND_CONFLICT`. Una `VOID` no cuenta como dinero por devolver.»
  - tasks.md:79, a la lista de pares sumar: «registrar con corregir, y registrar desde dos teléfonos de la misma cuenta». A su «Comprueba» (tasks.md:80) sumar: «OR «Same account on two phones»».
  - tasks.md:28 (1.3), en «Comprueba» sumar: «OR «Retry after a correction»». tasks.md:24 (1.2): sumar «OR «Retry after it was voided»».
- **Informes:** 04, 05, 03, 09, 11, 08, 01.

#### OR-02 Confirmar otra vez el pago de un pedido cerrado abre una segunda deuda

- **Dónde:** design.md:120; specs/order-refunds/spec.md:43; openspec/specs/order-lifecycle/spec.md:430-452 («Confirming the payment in other states»).
- **Qué falla:** `confirmClosed` abre una `UNUSED` «si no hay una `DUE`».
  - Un `CANCELLED` con su `UNUSED` ya `DONE`, porque Luis devolvió Bs 280, recibe otra confirmación, de una pestaña vieja o de un doble toque. Se abre otra `UNUSED` de 28000, y el caso de atención vuelve sin nada que lo limpie.
  - La fila reaparece en «Por devolver» y alguien puede pagar otra vez.
  - Si además se corrige la primera, quedan dos `DUE` por el mismo pago.
- **Prueba:** `order-confirm.ts:66-70` (`confirmClosed` anota y abre el caso siempre); `order-confirm.ts:49-52` (`claim` no distingue un segundo pago); `confirm-payment.use-case.ts:33-40` (`expectedStatus` solo protege desde `RESERVED`, no comprobado más allá de lo que citan 04 y 05). El plan no tiene ningún escenario con una `UNUSED` `DONE`.
- **Severidad:** los dos informes lo dieron como mayor. Queda **bloqueante**: construido así, dinero ya devuelto vuelve a «Por devolver».
- **Decisión:** como mucho una `UNUSED` por pedido. Con eso desaparece el segundo camino del informe 04 (corregir con otra viva) y no hace falta su regla de 409 al corregir.
  - Con una `UNUSED` `DUE` o `DONE`, confirmar solo anota el pago (que ya estaba) y responde 409, sin el caso.
  - Con una `VOID`, abre el caso para que alguien corrija la quitada.
  - Sin ninguna, hace lo de hoy y abre la `UNUSED`.
  - Si la clienta de verdad pagó otra vez, se anota con «Otro motivo», que OR-20 permite en un pedido cancelado o rechazado con pago.
- **Arreglo:**
  - design.md:120, nuevo: «| `order-confirm.ts` | `confirmClosed`: sin ninguna `UNUSED`, la abre por el total y abre el caso como hoy; con una `DUE` o `DONE`, solo anota el pago; con una `VOID`, abre el caso sin otra devolución. Un pedido nunca tiene dos `UNUSED`. |»
  - spec.md:43, nuevo (374 caracteres): «Cuando un pedido queda `CANCELLED` con el pago anotado, o alguien confirma un pago de uno `CANCELLED` o `REJECTED`, el sistema SHALL abrir una devolución `UNUSED` en `DUE` por el total. Un pedido MUST NOT tener más de una `UNUSED`: si ya tiene una `DUE` o `DONE`, confirmar no abre otra ni el caso; si está `VOID`, abre el caso `PAYMENT_ON_CLOSED_ORDER` sin otra devolución.»
    Escenarios nuevos:
    ```
    #### Scenario: Payment confirmed again after the refund
    - **WHEN** la devolución `UNUSED` de un pedido `CANCELLED` está `DONE` y Atención confirma otra vez su pago
    - **THEN** recibe 409 `ORDER_TRANSITION_CONFLICT`, el pedido sigue con una sola `UNUSED`, `DONE`, y sin motivo de atención

    #### Scenario: Payment confirmed after the refund was removed
    - **WHEN** la `UNUSED` de un pedido `CANCELLED` está `VOID` y Atención confirma un pago
    - **THEN** recibe 409, no se abre otra devolución y el pedido queda con `PAYMENT_ON_CLOSED_ORDER`, para que alguien corrija la quitada
    ```
  - specs/order-lifecycle/spec.md: bloque MODIFIED nuevo, «Confirming the payment in other states». Copiar entero `openspec/specs/order-lifecycle/spec.md:430-452`, con sus cinco escenarios, y cambiar solo la descripción (492 caracteres): «Tras conciliar, confirmar el pago de un pedido `CONFIRMING` MUST esperar como la primera vez y devolverlo; uno `PAID`, devolverlo enseguida. En uno `CANCELLED` o `REJECTED` MUST anotar el pago y responder 409 `ORDER_TRANSITION_CONFLICT` sin cambiar el estado; sin una `UNUSED` `DUE` o `DONE`, MUST además guardar `PAYMENT_ON_CLOSED_ORDER` y publicar `order.attention_required`. En uno `RESERVING` MUST anotar el pago sin cambiar el estado. En uno `EXPIRED`, anotarlo y empezar un pago tardío.»
  - tasks.md:32 (1.4), en «Comprueba» sumar: «OR «Payment confirmed again after the refund» y «Payment confirmed after the refund was removed»; OL «Confirming the payment in other states»». Agregar a sus archivos `order-confirm.spec.ts` y `src/orders/application/use-cases/confirm-payment.use-case.spec.ts`.
- **Informes:** 04, 05.

### Mayores

#### OR-03 Relleno de la migración: rellena `RETURNED` que no existen y deja fuera casos con pago

- **Dónde:** design.md:210, :212, :325, :339-343; specs/order-refunds/spec.md:233-238; tasks.md:38, :146-147.
- **Qué falla:**
  - **`RETURNED` que no existen.** «Cerrar con devolución» nace en `dispatch-board`, que se publica en el mismo despliegue (proposal.md:7). En producción no hay ningún `RETURNED`, así que ese relleno solo cubre bases de prueba.
    - Con ese relleno, revertir y volver a subir pone otra vez «Por devolver» un `RETURNED` ya pagado (informe 07).
    - Registrarlo pone la fecha de hoy (informe 05).
  - **Casos con pago que quedan fuera.** El relleno de `UNUSED` busca por motivo de atención. Un `CANCELLED_WITH_PAYMENT` al que después llega una venta queda con `SALE_AFTER_CLOSE`, porque el motivo se pisa, y su pago queda fuera.
  - **La tienda promete antes de la revisión.** El orden de publicación saca la tienda antes de que el equipo revise los pedidos de antes. Mientras tanto, cada clienta vieja lee «te lo devolvemos» por un dinero que quizá ya se devolvió.
  - **El total no está escrito.** El relleno no dice cómo se calcula el total. Un `LEFT JOIN` sobre un pedido sin líneas da nulo y rompe `amount_cents > 0`.
- **Prueba:**
  - `order-reconcile.ts:144-147`: `flagAttention` reemplaza el motivo.
  - `order-reconcile.ts:271-272`: `closedRules` lo hace en `CANCELLED` y `REJECTED`.
  - No hay forma de limpiar a mano el motivo de un cerrado. `git grep` en `main` solo lo limpia al confirmar, al pagar y al cancelar sin pago, así que un `CANCELLED_WITH_PAYMENT` de producción sigue abierto, se haya devuelto o no.
  - design.md:212: la reversa borra las tablas.
  - design.md:339-341: la tienda sale antes de la revisión.
- **Decisión:**
  - Se quita el relleno de `RETURNED` (informe 01).
  - Se mantiene la condición por motivo y se le suma `SALE_AFTER_CLOSE` con pago. No se toma la condición de solo «pago anotado» del informe 04. Una `UNUSED` registrada limpia su caso, así que con la condición por motivo la reversa no la vuelve a crear. Con «pago anotado», en cambio, sí la volvería a crear.
  - Para los pedidos viejos se cambia el orden de publicación, sin campo nuevo. No se toman el `doneAt` opcional ni la marca `legacy` del informe 05.
- **Arreglo:**
  - design.md:210, nuevo: «**Lo que ya existe.** Por cada `CANCELLED` o `REJECTED` con `CANCELLED_WITH_PAYMENT` o `PAYMENT_ON_CLOSED_ORDER`, o con `SALE_AFTER_CLOSE` y `payment_claimed_at` no nulo, una `UNUSED` `DUE` por el total, desde `status_since` y a nombre de `payment_claimed_by`, con su `REFUND_DUE` en el historial. El total es `SUM(units * price_cents)` con `JOIN order_lines` (un pedido sin líneas no entra). Los `RETURNED` no se rellenan: nacen con `dispatch-board`, que sale en el mismo despliegue. `opened_by` acepta nulo solo en estas filas.»
  - spec.md:234, nuevo (417 caracteres): «Al aplicar la migración, todo pedido `CANCELLED` o `REJECTED` con el caso `CANCELLED_WITH_PAYMENT` o `PAYMENT_ON_CLOSED_ORDER`, o con `SALE_AFTER_CLOSE` y el pago anotado, SHALL quedar con una devolución `UNUSED` `DUE` por su total, para que una persona la registre o la quite. Un `RETURNED` no recibe ninguna: nacen con `dispatch-board`, que sale junto con este cambio. Deshacer la migración MUST NOT perder pedidos.»
    - Escenario «Orders from before», WHEN nuevo: «se aplica la migración sobre un pedido `CANCELLED_WITH_PAYMENT`, uno `CANCELLED` con `SALE_AFTER_CLOSE` y el pago anotado, uno `CANCELLED` sin pago y uno `RETURNED`».
    - THEN nuevo: «los dos primeros tienen una devolución `UNUSED` `DUE` por su total y los otros dos ninguna».
  - design.md:325, nuevo: «| Pedidos cancelados o rechazados con pago, de antes de este cambio | Aparecen «Por devolver» antes de publicar la tienda; se registran o se quitan con «Ya devuelto antes del cambio» |»
  - design.md:339-341, nuevo:
    «1. En el mismo despliegue que `dispatch-board`: primero la API con sus migraciones y el panel.
    2. El equipo abre «Por devolver» y revisa los pedidos de antes. Registra los que aún debe y quita, con la nota «Ya devuelto antes del cambio», los que ya devolvió.
    3. Ese mismo día, la tienda.
    No se publica sin `dispatch-board`: sus `RETURNED` quedarían sin devolución. Una pestaña vieja del panel sigue funcionando sin mostrar las devoluciones; el equipo la recarga.»
  - design.md:343, después de «…y el almacén los prepararía todos.» sumar: «Al volver a subir, las devoluciones abiertas después del despliegue no vuelven: cada una se anota otra vez con «Otro motivo» y su monto. Una `SALE_AFTER_CLOSE` ya devuelta vuelve «Por devolver» y se quita con «Ya devuelto el <fecha>».» Copiar lo mismo en `docs/operacion.md` (tarea 8.1).
  - tasks.md:38, nuevo «Comprueba»: «OR «Orders closed before this change owe their money» y OR «A refund has its own state» («The database keeps the rule»), un caso por cada regla de D6; bajar y volver a subir no pierde pedidos ni vuelve a abrir una `UNUSED` ya registrada de un caso cerrado, borra las anotaciones `REFUND_*` y deja las demás.»
  - tasks.md:146, cambiar «y los pedidos cerrados de antes en «Por devolver»» por «y los cancelados con pago de antes en «Por devolver», sin ninguna devolución en un `RETURNED` sembrado antes de migrar».
- **Informes:** 01, 04, 05, 07, 10.

#### OR-04 D9 dice que el problema se cierra al apartar el par, y la spec dice que sigue abierto

- **Dónde:** design.md:305 frente a specs/order-refunds/spec.md:99-101.
- **Qué falla:** D9 dice «el problema se da por resuelto», pero el escenario «With an open problem» lo deja abierto. Con la spec, el almacén recibe 409 `DELIVERY_PROBLEM_OPEN` al marcar «Listo» el par que sí sale, y nadie le dice a Atención que cierre el problema.
- **Prueba:** `order-delivery.ts:55` (`advanceBlock` da `PROBLEM_OPEN` mientras haya un problema). D2 no cierra el problema en ningún paso de «Abrir» (design.md:101-106).
- **Severidad:** los informes 03 y 06 lo dieron como mayor, y 04 y 05 como menor. Queda **mayor**: quien construya elige una de dos conductas y el almacén queda trabado sin saber por qué.
- **Decisión:** manda la spec, porque no agrega lógica. La ventana lo recuerda.
- **Arreglo:**
  - design.md:305, nuevo: «| Pagó dos pares y aparece uno | Se aparta el otro. El problema sigue abierto: quien aparta el par toca «Ya se resolvió» y el pedido sale con uno |»
  - specs/admin-orders/spec.md, en «Money is given back without closing the order», escenario nuevo:
    ```
    #### Scenario: With an open problem
    - **WHEN** el pedido tiene un problema abierto y Atención aparta un par
    - **THEN** la ventana dice «Después toca «Ya se resolvió» para que el almacén pueda seguir.» y el problema sigue abierto
    ```
  - tasks.md:110 (6.3), en «Comprueba» sumar ese escenario.
- **Informes:** 03, 04, 05, 06.

#### OR-05 Quitar un par que ya volvió a la venta: el aviso solo cubre el ingreso aplicado

- **Dónde:** design.md:178; specs/admin-orders/spec.md:145-157; specs/order-refunds/spec.md:181-182.
- **Qué falla:**
  - El aviso de la ventana de quitar solo cubre el ingreso `APPLIED`: «Ya se sumó a Inventario: descuéntalo ahí». Si el ingreso está `PENDING`, se aplica después de quitar la devolución y nadie lo descuenta. Si está `FAILED`, el texto es falso.
  - Si nadie descuenta el par, un cierre posterior que lo marque «Vuelve a la venta» lo suma otra vez (informe 04).
- **Prueba:**
  - design.md:177: `restockState` da `PENDING` o `FAILED`.
  - AO :155-157: solo hay texto para el ingreso sumado.
  - `order-return.ts:77-82`: el cierre devuelve las unidades de la línea.
- **Decisión:** se queda la regla de D5 (quitar no descuenta solo) y se escriben los tres textos. Se descartan dos propuestas:
  - **Publicar el ingreso al registrar (informe 02).** El par no se podría vender hasta que alguien registre el dinero, que pueden ser días. Y corregir y después quitar lleva al mismo caso.
  - **Que el cierre no sume una línea con una `PAIRS` quitada (informe 04).** Sería falso si el equipo descontó el par como pide la ventana. Además, `domain` no conoce el estado del ingreso.
- **Arreglo:**
  - design.md:178, nuevo: «- Quitar una devolución no descuenta el stock: el par pudo venderse. La ventana dice qué hacer según el ingreso de cada línea (`APPLIED`, `PENDING` o `FAILED`) y enlaza a Inventario. Si el equipo lo descuenta, un cierre posterior que lo marque «Vuelve a la venta» lo suma bien; si no, queda uno de más (Risks).»
  - design.md, Risks, línea nueva: «- [Se quita la devolución de un par que volvió a la venta y nadie lo descuenta] → La ventana lo pide según el ingreso. Descontarlo solo pediría un evento más, para un error que se ve en el conteo.»
  - specs/admin-orders/spec.md:145: la descripción pasa a la de OR-24 (382 caracteres). Escenarios nuevos después de «Pair already back on sale»:
    ```
    #### Scenario: Pair still being added
    - **WHEN** quita la devolución de un par cuyo ingreso está `PENDING`
    - **THEN** la ventana dice «El par vuelve al pedido. Todavía se está sumando a Inventario: espera un minuto, revisa que esté y descuéntalo ahí.»

    #### Scenario: Pair not added
    - **WHEN** quita la devolución de un par cuyo ingreso está `FAILED`
    - **THEN** la ventana dice «El par vuelve al pedido. No llegó a Inventario: si alguien lo sumó a mano, descuéntalo ahí.»
    ```
  - tasks.md:106 (6.2), en «Comprueba» sumar «Pair still being added» y «Pair not added».
- **Informes:** 02, 04, 09.

#### OR-06 La vista pública: de dónde sale `refunds` y qué son `cents` y `at`

- **Dónde:** design.md:163 y :168; specs/web-checkout/spec.md:6 y :20-22; specs/shop-checkout/spec.md:118; tasks.md:66-68.
- **Qué falla:**
  - D4 arma `refunds` en `publicOrderFrom` desde `AccountOrderRow`. Pero `GET /public/orders/:id` y `POST /public/orders` pasan por `toPublicOrder(OrderResult)`, que arma la fila a mano sin devoluciones.
  - `cents` no dice si es lo debido o lo devuelto. Con una rebaja registrada en 25000 de 28000, la clienta leería «Te devolvimos Bs 280,00» y recibió 250.
  - La descripción dice «`cents` y `at` (null en una `DUE`)», que se lee como si solo `at` fuera nulo.
- **Prueba:**
  - `get-public-order.use-case.ts:33-34`: lee la entidad y llama a `toPublicOrder`.
  - `public-order.ts:54-69`: `toPublicOrder` arma la fila sin `refunds`.
  - `place-web-order.use-case.ts:97`, según el informe 08 (no comprobado).
  - design.md:190: D6 tiene `amount_cents` y `returned_cents`.
- **Arreglo:**
  - design.md:163, nuevo: «| Vista pública: `refunds[]` | Sin las `VOID`: `status` (`DUE` o `DONE`), `cents` (`returnedCents`) y `at` (`doneAt`), los dos null en una `DUE` |»
  - design.md:168, nuevo: «- `toPublicOrder` recibe las devoluciones del pedido y suma `refunds` al resultado de `publicOrderFrom`, que no cambia. `GetPublicOrderUseCase` las toma de la entidad y `POST /public/orders` manda `[]`. `ChatOrderResult` no las lleva.»
  - specs/web-checkout/spec.md:6, nuevo (465 caracteres): «La respuesta pública de un pedido SHALL llevar solo `id`, `code`, `status`, `deliveryMode`, `deliveryStatus`, `totalCents`, `expiresAt`, `createdAt` y las líneas con `lineNo`, `productName`, `slug`, `size`, `color`, `sku`, `units`, `priceCents`, `status` y `photo`, y `refunds` sin las `VOID`, con `status`, `cents` y `at`. MUST NOT llevar teléfono, nombres, dirección, `customerId`, `number`, `ref`, creador, datos del pago ni motivos de atención o de vencimiento.»
  - Escenario «Refund in the public view», nuevo:
    - WHEN: «un pedido tiene una devolución `DUE` de 20000, una `DONE` de 28000 registrada por 25000 por `QR` con nota, y una `VOID`»
    - THEN: «`refunds` trae dos: la `DUE` con `cents` y `at` null, y la `DONE` con `cents` 25000 y `at` la hora del registro, sin `kind`, `method`, notas ni personas»
  - specs/shop-checkout/spec.md:118, nuevo (359 caracteres): «Con una devolución `DUE`, la página de un pedido `RETURNED`, `CANCELLED` o `REJECTED` SHALL decir que su dinero está seguro y se le devuelve, sin el monto. Por cada `DONE`, MUST decir «Te devolvimos Bs <monto> el <día>/<mes>.», con lo devuelto y el día de Bolivia en que se registró. MUST NOT ofrecer saldo a favor ni decir que no se le cobró si hubo un pago.»
  - design.md:288, después del primer párrafo sumar: «La fecha es `dd/mm` en `America/La_Paz`, del `at` de la devolución.»
  - tasks.md:67 (3.4), sumar a los archivos `use-cases/get-public-order.use-case.ts` y `use-cases/place-web-order.use-case.ts`.
- **Informes:** 03, 06, 08, 10.

#### OR-07 Las devoluciones del personal no tienen dónde ir sin romper la lista blanca

- **Dónde:** design.md:148, :159-161, :169; tasks.md:62-64 (3.3).
- **Qué falla:**
  - Lo que es solo del personal viaja en `OrderDispatchData`, nunca en `OrderResult`, y la lista blanca lo vigila.
  - El plan pone `refunds` y `outUnits` en la respuesta del personal, y a la vez suma `outUnits`, `doneNote` y las demás claves a las prohibidas de `OrderResult`.
  - No dice dónde van, y `dispatch-data.ts` y `get-order-contact.use-case.ts`, que arman esa parte, no están en ninguna tarea.
- **Prueba:**
  - `order.dtos.ts:69-70`: «Nunca entra en `OrderResult`».
  - `dispatch-data.ts:13-20`: `dispatchDataOf`.
  - `describe-staff-order.use-case.ts:48-56`: `restockOf` lee de `OrderResult`.
- **Arreglo:**
  - design.md:169, antes de la línea, sumar: «- `refunds` va en `OrderDispatchData`: `dispatchDataOf` lo arma desde la entidad, nunca en `OrderResult`. La respuesta del personal suma `outUnits` a cada línea al armarse (`staff-order-view.ts`), con `unitsOut` sobre esas devoluciones. `DescribeStaffOrderUseCase` toma de ahí las líneas con `restock`.»
  - tasks.md:63 (3.3), sumar a los archivos `support/dispatch-data.ts` y `use-cases/get-order-contact.use-case.ts`.
- **Informes:** 08.

#### OR-08 Una devolución que no existe responde `ORDER_NOT_FOUND`

- **Dónde:** design.md:99, :108-112; tasks.md:55 (3.1).
- **Qué falla:** D2 devuelve `NOT_FOUND` cuando el número no existe, y `raiseIfRefused('NOT_FOUND')` lanza `OrderNotFoundError`. `POST /orders/:id/refunds/7/done` daría 404 `ORDER_NOT_FOUND` y no `ORDER_REFUND_NOT_FOUND`, como pide la spec (spec.md:130).
- **Prueba:** `delivery-refusals.ts:9-13`.
- **Arreglo:**
  - design.md:99, en la lista de resultados, cambiar «`NOT_FOUND`» por «`REFUND_NOT_FOUND`». Los textos de OR-01 ya lo usan.
  - tasks.md:55, cambiar «`support/delivery-refusals.ts` (los dos errores nuevos)» por «`support/delivery-refusals.ts` (`DeliveryRefusal` suma `REFUND_NOT_FOUND` y `REFUND_CONFLICT`, que lanzan `ORDER_REFUND_NOT_FOUND` y `ORDER_REFUND_CONFLICT`)». En su «Comprueba» sumar: «un 404 por cada código».
- **Informes:** 08.

#### OR-09 El contrato de D4 no dice los errores ni la forma de `lines`

- **Dónde:** design.md:141-169; tasks.md:11.
- **Qué falla:** el panel se escribe «sin esperar a la API» (tasks.md:11), pero D4 no dice qué hacer en estos casos:
  - qué código trae cada 409 (`ORDER_TRANSITION_CONFLICT` o `ORDER_REFUND_CONFLICT`) y qué campos puede traer un 422;
  - qué pasa con un elemento de `lines` sin `units` o sin `restock`: con `z.number()` obligatorio sería 400 y no 422;
  - qué pasa con un `amountCents` decimal o con `kind` `RETURN`;
  - qué es `refundDue` para Despacho.
  - `no` y `at` ya quedan escritos en OR-01.
- **Prueba:** `orders.dto.ts:47-60` (el patrón es `nullish` y un tipo equivocado da 400); `domain-error.filter.ts:17-22`.
- **Arreglo:** design.md, después de :152, sumar:
  «- Errores: 404 `ORDER_NOT_FOUND` (el pedido) u `ORDER_REFUND_NOT_FOUND` (`:no`); 409 `ORDER_TRANSITION_CONFLICT` (paso o estado del pedido) u `ORDER_REFUND_CONFLICT` (la devolución); 422 con los campos entre `kind`, `lines`, `amountCents`, `note`, `method`, `at`, `key` y `no`.
  - En el cuerpo todo es `nullish`, también `lineNo`, `units` y `restock` dentro de `lines`. Lo que falta, un `amountCents` no entero o una `key` que no es uuid es 422 en su campo. Solo un tipo equivocado es 400.
  - `kind` `RETURN` o `UNUSED` es 422 en `kind`.
  - Para Despacho, `refundDue` es null en cada ítem, como `refundsDue`.»
- **Informes:** 08.

#### OR-10 El escenario de eventos no puede pasar tal como está

- **Dónde:** specs/order-refunds/spec.md:226-231.
- **Qué falla:**
  - El escenario pide que ningún evento lleve «el id de ninguna persona», salvo `order.pairs_returned`. Pero todo evento lleva `customerId`, y `order.payment_confirmed` y `order.returned` llevan a quien confirmó y a quien cerró.
  - La prueba quedaría en rojo con el código correcto. Lo que se quiere es que ningún evento lleve nota, medio ni motivo de una devolución.
- **Prueba:** `order-events.ts:25-31` (`customerId` en los campos comunes); `:46-49` (`confirmedBy`); `:60-63` (`returnedBy`).
- **Arreglo:**
  - spec.md:227, nuevo (263 caracteres): «Las notas, el medio, el motivo y las personas de una devolución MUST NOT aparecer en una respuesta pública, en lo que ve el agente de ventas ni en un evento. De personas, `order.pairs_returned` lleva solo los campos comunes del pedido y quién abrió la devolución.»
  - Escenario «Public answers and events», THEN nuevo: «ninguno trae la nota, `EXTRA` ni `CASH`, la consulta del agente no trae `refunds`, y ningún evento trae quién registró o quitó la devolución».
- **Informes:** 08.

#### OR-11 Faltan cuatro requisitos MODIFIED de `dispatch-board`

- **Dónde:** `openspec/changes/dispatch-board/specs/admin-orders/spec.md:120`, `:158`, `:212`; `dispatch-board/specs/order-delivery/spec.md:282`.
- **Qué falla:** este cambio contradice cuatro requisitos de `dispatch-board` que no modifica. Las pruebas que nacen de ellos fallarían:
  - **«Each order has its own page».** Deja en ventana «solo lo que no se deshace». Este cambio agrega tres ventanas, y registrar sí se deshace.
  - **«A delivery step is marked from the order page».** Pide volver un paso hasta «Entregado». Un entregado con un par devuelto ya no lo ofrece.
  - **«The page keeps one main action within reach».** No sabe del botón nuevo del final.
  - **«Returned pairs go back to stock once».** Manda las «unidades» de la línea, y D2 manda las que quedan (design.md:118).
- **Prueba:** las cuatro descripciones de hoy, frente a design.md:118, :256, :269 y specs/admin-orders/spec.md:138.
- **Arreglo:**
  - En specs/admin-orders/spec.md, bajo «## MODIFIED Requirements», copiar enteros tres bloques con todos sus escenarios: `dispatch-board/specs/admin-orders/spec.md:120-137`, `:158-183` y `:212-237`. Cambiar solo cada descripción:
    - «Each order has its own page» (447 caracteres): «El panel SHALL mostrar cada pedido en `/pedidos/<id>`, desde el pago hasta la entrega, sin ventana encima de la lista. En ventana MUST quedar solo lo que mueve dinero o cierra el pedido: confirmar el pago, cancelar, cerrar con devolución, y anotar, registrar o quitar una devolución. `/pedidos?pedido=<id>` MUST llevar a esa página. Un id que no existe, o que el rol no puede ver, MUST decir «No encontramos este pedido» con un enlace a «Pedidos».»
    - «The page keeps one main action within reach» (482 caracteres): igual que hoy, cambiando ««Cerrar con devolución», al final» por ««Anotar dinero por devolver» y «Cerrar con devolución», al final».
    - «A delivery step is marked from the order page» (495 caracteres): igual que hoy, cambiando la última frase por «De «Listo» a «Entregado», sin un par devuelto, MUST ofrecer volver un paso, que nombra adónde: «Volver a Por preparar», «Volver a Listo» o «Volver a En camino».». Se quita «como secundaria»: la frase anterior ya dice que hay una sola principal.
  - En specs/order-delivery/spec.md, bloque MODIFIED nuevo: copiar `dispatch-board/specs/order-delivery/spec.md:282-303` con sus cinco escenarios. En la descripción (452 caracteres), cambiar «con su variante y unidades» por «con su variante y los pares que les quedaban».
  - tasks.md:32 (1.4), en «Comprueba» sumar: «OD «Returned pairs go back to stock once»». tasks.md:102 (6.1) y :110 (6.3), sumar: «AO «Each order has its own page», «The page keeps one main action within reach» y «A delivery step is marked from the order page»».
- **Informes:** 06.

#### OR-12 Tres descripciones de `order-delivery` pasan de 500 caracteres

- **Dónde:** specs/order-delivery/spec.md:6 (623 caracteres), :41 (623) y :84 (553).
- **Qué falla:** pasan el máximo de 500. Lo que se quita ya está en sus escenarios.
- **Prueba:** conteo con un script de node.
- **Arreglo:**
  - :6 (480 caracteres): borrar la frase «Un `DELIVERED` con un par devuelto después de la entrega MUST responder 409 `ORDER_REFUND_CONFLICT`, salvo que esa devolución se haya quitado.». La cubre el escenario «Delivered with a returned pair».
  - :41 (486 caracteres): cambiar «Una línea con todos sus pares ya apartados MUST dar 422 en `restockLines`; de las demás vuelven solo los que quedaban. El dinero queda por devolver (`order-refunds`).» por «El dinero queda por devolver.». Lo cubren «Line already taken out» y «One of the two pairs was already taken out».
  - :84 (500 caracteres), nuevo: «`GET /orders/:id/history` SHALL responder a los tres roles, del más nuevo al más viejo, el pago y cada cambio de la entrega con `kind`, `at`, `by` (el nombre de la persona, o «Personal») y `detail`: cada paso, cada vuelta, los datos de entrega que cambiaron (solo su nombre), el problema, su solución, el cierre y cada cambio de una devolución. Lo que no cambia nada MUST NOT anotarse. MUST NOT copiar la dirección, la ciudad ni el teléfono guardados. Despacho recibe 404 si el pedido no está `PAID`.» El monto, el medio y la nota de cada anotación ya están en la fila «Historial» de D4 (design.md:164).
  - No cambian, por estar cerca del límite: `order-desk` «Staff list orders by group» (492), `order-lifecycle` «Order routes are restricted by role» (498) y `shop-checkout` «The order page refreshes itself» (495). Lo que esta revisión les agrega va en escenarios (OR-13).
- **Informes:** 06, 10.

#### OR-13 La consulta de la lista y la del tablero no están decididas

- **Dónde:** design.md:132, :135; tasks.md:45-46; specs/order-desk/spec.md:6, :24-26.
- **Qué falla:**
  - `ROWS` ya une `order_lines` con `json_agg … GROUP BY`. Si se une también `order_refunds`, cada línea sale una vez por devolución y el `json_agg` repite pares.
  - El grupo `refund` ordena «al revés» sin decir por qué hora.
  - El tablero tiene que restar lo apartado por línea, y no dice cómo.
- **Prueba:** `sql-order-desk.reader.ts:65-78`; `sql-dispatch-board.reader.ts:38-56`, según el informe 07 (no lo leí).
- **Arreglo:**
  - design.md:135, sumar:
    «- `refundDue` y `refundsDue` salen de subconsultas sobre `order_refunds WHERE status = 'DUE'`, nunca de un `JOIN` dentro de `ROWS`. `refundsDue` es `count(DISTINCT order_id)`.
    - El grupo `refund` filtra con `EXISTS (… 'DUE')` y ordena por la `opened_at` más antigua de sus `DUE`, después por `number`.
    - El tablero une `order_lines` con una subconsulta que suma las `units` de `order_refund_lines` de las `PAIRS` que no son `VOID`, por `(order_id, line_no)`. Resta eso a `units` y deja fuera las líneas que quedan en 0, sin otra consulta.»
  - specs/order-desk/spec.md:26, THEN nuevo: «recibe primero el `CANCELLED`, cuya devolución `DUE` es la más antigua, y después el `RETURNED`, y `total` 2». La descripción no cambia (492).
- **Informes:** 07, 06.

#### OR-14 La clave foránea a `order_lines` impide el borrado en cascada que promete D6

- **Dónde:** design.md:184, :206; tasks.md:38.
- **Qué falla:**
  - `order_lines` se borra con `RESTRICT` desde `orders`, y el borrado por plazo borra primero las líneas.
  - Con `order_refund_lines` apuntando a `order_lines` sin `ON DELETE`, borrar las líneas de un pedido con pares apartados falla.
  - La prueba de cascada de 2.1 no puede pasar. Hoy no pasa en producción, porque un pedido con devolución siempre tiene pago, pero chocará con el borrado a pedido que viene después.
- **Prueba:** `1794900000003-CreateOrders.ts:61-62` (`RESTRICT`); `sql-retention.repository.ts:46-47` (líneas primero, pedido después).
- **Arreglo:**
  - design.md:206, cambiar «y clave foránea a `order_lines`» por «y clave foránea a `order_lines (order_id, line_no)` con `ON DELETE CASCADE`».
  - tasks.md:38, en «Comprueba» sumar: «borrar las líneas y después el pedido, como el borrado por plazo, no deja filas en las dos tablas nuevas».
- **Informes:** 07.

#### OR-15 La tarea 5.2 construye un `radio-group` que ya existe como `Option`

- **Dónde:** design.md:13, :257; tasks.md:94-96 (5.2).
- **Qué falla:**
  - El plan dice que el panel no tiene un control para elegir entre pocas opciones. Pero `ui/option.tsx` tiene `Option` y `OptionGroup`, hechos para 2 a 5 opciones exclusivas, y la página del pedido ya los usa en «Tengo un problema» y en la entrega.
  - 5.2 crearía una pieza repetida y la sumaría al estándar, donde ya está «Opción».
- **Prueba:**
  - `apps/admin/src/components/ui/option.tsx:19-45`: opción exclusiva, de 2 a 5 visibles.
  - `OrderProblem.tsx` y `DeliveryForm.tsx` lo usan.
  - `OrderProblem.tsx:84-89`, según el informe 09: el error con `role="alert"` bajo el grupo.
- **Severidad:** el informe 01 lo dio como menor y el 09 como mayor. Queda **mayor**: la tarea manda construir algo contrario al estándar.
- **Arreglo:**
  - design.md:13, cambiar «El panel lee el historial solo de pedidos `PAID`, y no tiene un control para elegir una opción entre pocas.» por «El panel lee el historial solo de pedidos `PAID`.».
  - design.md:257, nuevo: «- El motivo y el medio usan `Option` dentro de `OptionGroup` (`ui/option.tsx`), con el error bajo el grupo como en `OrderProblem.tsx`.»
  - Borrar la tarea 5.2 entera. En tasks.md:9 no cambia nada: 6.x no dependía de ella.
- **Informes:** 01, 09.

#### OR-16 Los 409 de las devoluciones no tienen texto y el panel no los distingue

- **Dónde:** design.md:273; specs/admin-orders/spec.md:105-107; tasks.md:13, :101.
- **Qué falla:**
  - Solo hay texto para «otra persona ya la registró». Abrir, corregir, quitar, apartar en camino y volver un paso con un par devuelto también dan 409, y quien construya inventaría el texto.
  - `explain` elige el texto por la parte de la página y no por el código, así que `ORDER_REFUND_CONFLICT` y `ORDER_TRANSITION_CONFLICT` se ven igual.
  - El texto de hoy, «Otra persona ya registró…», sería falso con la misma cuenta en otro teléfono (OR-01), y no dice qué hacer si el dinero salió dos veces.
- **Prueba:**
  - `useOrderActions.ts:57`: `Scope` no tiene devoluciones.
  - `useOrderActions.ts:217-226`: `CONFLICTS` es por parte de la página.
  - `useOrderActions.ts:280-291`: `explain` solo mira `status === 409`.
- **Arreglo:**
  - design.md:273, nuevo: «- Un 409 cierra la ventana, trae el pedido de nuevo y lo explica en la página. `explain` elige el texto por `ApiError.code` y por el estado de la devolución en el pedido que relee tras el 409 (`freshReader`); `Scope` suma `refund`. Textos:»
    | Acción | Respuesta | Texto |
    |---|---|---|
    | Registrar | `ORDER_REFUND_CONFLICT`, ya `DONE` | «Esta devolución ya estaba registrada. Si tú también devolviste el dinero, ella lo recibió dos veces: avisa al Gerente.» |
    | Registrar o quitar | `ORDER_REFUND_CONFLICT`, `DUE` con su `key` | «Tu registro se guardó y alguien lo corrigió después. Mira cómo quedó antes de hacerlo otra vez.» |
    | Registrar | `ORDER_REFUND_CONFLICT`, ya `VOID` | «Esta devolución ya se quitó: no hay nada que registrar.» |
    | Abrir | `ORDER_REFUND_CONFLICT` | «Alguien anotó otra devolución en este pedido. Mira cómo quedó antes de anotar otra.» |
    | Abrir | `ORDER_TRANSITION_CONFLICT` | «El pedido ya salió o se cerró: ahora no se puede apartar un par.» |
    | Abrir | 200 con la devolución `VOID` | «Esa devolución ya se había quitado.» |
    | Corregir | `ORDER_REFUND_CONFLICT` | «Otra persona ya cambió esta devolución. Mira cómo quedó.» |
    | Quitar | `ORDER_REFUND_CONFLICT`, ya `DONE` | «Ya está registrada como devuelta: primero toca «Corregir».» |
    | Quitar `PAIRS` | `ORDER_TRANSITION_CONFLICT` | «El pedido ya salió sin ese par: hay que devolver su dinero.» |
    | Volver un paso | `ORDER_REFUND_CONFLICT` | «Tiene un par devuelto después de la entrega: no vuelve un paso.» |
  - specs/admin-orders/spec.md:107, THEN nuevo: «la ventana se cierra y la página dice «Esta devolución ya estaba registrada. Si tú también devolviste el dinero, ella lo recibió dos veces: avisa al Gerente.»». Cambiar también el nombre del escenario a «Already registered». La descripción del requisito cambia en OR-20.
  - tasks.md:101 (6.1), en `useOrderActions.ts` sumar: «el `Scope` `refund` y los textos de 409 de D7, elegidos por `code` y por el estado de la devolución releída».
- **Informes:** 06, 09, 12.

#### OR-17 Con dos devoluciones, el bloque tiene dos botones principales y la hoja no dice cuál

- **Dónde:** design.md:238-251, :268, :278-279, :323; specs/admin-orders/spec.md:72; tasks.md:150.
- **Qué falla:**
  - Un pedido de Bs 480, con un par apartado de Bs 200 y un cierre de Bs 280, tiene dos `DUE`. El bloque mostraría dos «Registrar devolución» de ancho completo y dos «Pedirle su QR». La hoja no dice qué devolución registra.
  - Ninguna spec tiene el escenario, y D7 pide «una acción principal por bloque».
- **Prueba:** design.md:279 (Hick); design.md:323 («Cada una con su botón»); el boceto (:238-251) muestra una sola.
- **Arreglo:**
  - specs/admin-orders/spec.md:72, nuevo (473 caracteres): «La página de un pedido con devoluciones SHALL mostrar, después de sus pasos y antes de los pares, el bloque «Devolución» con cada una que no se quitó: por qué, cuánto, y si está «Por devolver» con su fecha o «Devuelto» con monto, medio y fecha. Una por devolver MUST ofrecer «Registrar devolución», «Pedirle su QR» y «No hay nada que devolver»; una devuelta, «Corregir». Con dos o más, cada una va en su tarjeta y «Registrar devolución» es principal solo en la más antigua.»
    Escenario nuevo:
    ```
    #### Scenario: Two refunds at once
    - **WHEN** un pedido tiene por devolver una devolución de un par de Bs 200,00 y la del cierre de Bs 280,00
    - **THEN** el bloque muestra dos tarjetas con su motivo y su monto, un solo «Pedirle su QR», «Registrar devolución» principal solo en la más antigua, y la hoja de registro nombra el motivo
    ```
  - design.md:323, nuevo: «| Dos devoluciones en un pedido | Una tarjeta por devolución, con su motivo. La principal es la más antigua; «Pedirle su QR» sale una vez. La fila suma las pendientes |»
  - tasks.md:102 (6.1), en «Comprueba» sumar «Two refunds at once».
- **Informes:** 09.

#### OR-18 No se dice cómo elegir cuántos pares, y los pares que quedan se cuentan mal en cinco sitios

- **Dónde:** specs/admin-orders/spec.md:114; design.md:244-247; tasks.md:101, :113.
- **Qué falla:**
  - **Cuántos pares.** Para apartar 1 de una línea de 2 pares, el boceto solo tiene una casilla por línea.
  - **Los pares que quedan.** Con `outUnits`, cinco sitios cuentan las unidades de la línea y no las que quedan, y solo `ReturnDialog` está en una tarea:
    - la ayuda del cierre;
    - `pairsBack` y `backText`;
    - `returnedSummary`;
    - el importe de la línea en `OrderSummary`;
    - `RestockNote`, que solo mira un `RETURNED`.
  - **Pantallas sin definir.** La hoja con un solo motivo posible no está definida, y tampoco qué dice «Devolver dinero» en un pedido ya cerrado.
- **Prueba:**
  - `OrderSummary.tsx:43`: `priceCents * line.units`.
  - `RestockNote.tsx:7-9`: `pairsBack`.
  - `RestockNote.tsx:52`: solo con `RETURNED`.
  - `useOrderActions.ts:204-207`: `returnedSummary`.
- **Arreglo:**
  - design.md:258, sumar a `lib/refunds.ts`: «`unitsLeft(line)` (`units - outUnits`), que usan `ReturnDialog`, `RestockNote` (`pairsBack`, `backText`), `returnedSummary` de `useOrderActions` y el importe de `OrderSummary`».
  - design.md, después de :269, sumar:
    «- En la hoja de un par, una línea de varios pares que quedan muestra una casilla por par («Mocasín 37 café, 1 de 2»), con la `Checkbox` de hoy. «Vuelve a la venta» va una vez por línea.
    - Con un solo motivo posible, la hoja lo muestra como título, sin opciones. En un pedido cerrado, cancelado o rechazado con pago dice «El pedido ya se cerró: aquí solo se anota dinero por otro motivo.»»
  - specs/admin-orders/spec.md:114: la descripción pasa a la de OR-24.
  - tasks.md:101 (6.1), sumar a los archivos `RestockNote.tsx` (`pairsBack`, `backText` y pedidos no `RETURNED`). En 6.4, `useOrderActions.ts` (`returnedSummary`). En 6.3, una prueba con la línea de 2 pares.
- **Informes:** 09.

#### OR-19 La hoja de registrar con el teclado abierto en 360 px

- **Dónde:** design.md:238-251, :258; tasks.md:92, :151.
- **Qué falla:**
  - El boceto pone «Volver» y «Ya devolví Bs 1250,00» lado a lado. A 328 px no caben, y todas las hojas de hoy los apilan.
  - No se dice `inputMode` del monto.
  - La prueba de `parseMoney` nombra «1.250,00» sin el resultado, con la regla «más de dos decimales no vale» y el punto como separador de miles.
- **Prueba:** `ReturnDialog.tsx:136-141` (botones `block` apilados); `ui/dialog.tsx:12` (`max-h-[90dvh] overflow-y-auto`).
- **Arreglo:**
  - design.md:250, en las dos hojas, el pie es dos filas: el botón principal arriba, `block`, y «Volver» (`data-safe`) debajo, como `ReturnDialog`.
  - design.md:258, cambiar «`parseMoney` (acepta coma o punto; más de dos decimales no vale)» por «`parseMoney`: «250,50» y «250.50» son 25050; «1.250,00», «1250,00» y «1.250» son 125000; letras, tres decimales o «1,250» no valen. El monto lleva `inputMode="decimal"` y `enterKeyHint="done"`, y al tocarlo se selecciona entero».
  - tasks.md:92 (5.1), en «Comprueba» poner esos seis casos con su resultado.
- **Se descarta, del informe 09:**
  - Poner el foco inicial en el monto: la norma deja el foco en la opción segura (`lib/modal.ts:1-6`).
  - El botón pegado abajo: la hoja ya se desplaza, y 9.3 lo comprueba a mano.
- **Informes:** 09.

#### OR-20 Rebaja, devolución en dos partes y segundo pago de un pedido cancelado

- **Dónde:** design.md:36-37, :104, :312-315; specs/admin-orders/spec.md:91, :114; specs/order-refunds/spec.md:104, :130-138.
- **Qué falla:**
  - **Rebaja.** El pedido guarda el precio de lista. Con una rebaja de Bs 30 acordada en el chat, la ventana propone el monto de lista. Quien no recuerda el chat devuelve de más, y nada lo avisa, porque la nota solo se pide si baja el monto.
  - **Dos partes.** Si el QR tiene tope y se devuelve en dos partes, registrar la primera la deja `DONE` y el resto se pierde de vista. Abrir «Otro motivo» por el resto no sirve en un `CANCELLED`, porque `EXTRA` exige `PAID`.
  - **Segundo pago.** Con OR-02, un segundo pago real de un pedido cancelado, cuya `UNUSED` ya está `DONE`, no tiene por dónde anotarse. D9 «Pagó de más o dos veces → Otro motivo» ya falla hoy en un cancelado.
- **Prueba:**
  - design.md:37: la nota solo si devuelve menos.
  - spec.md:138: «no queda nada por devolver».
  - spec.md:104: `EXTRA` solo en `PAID`.
  - design.md:313: D9, «Pagó de más o dos veces».
- **Decisión:** se toma la salida del propio informe 05: registrar lo enviado y anotar el resto como «Otro motivo». Para eso, `EXTRA` vale también en un `CANCELLED` o `REJECTED` con el pago anotado, y eso cubre también el segundo pago. No abre otro caso:
  - el borrado por plazo ya excluye los pedidos con pago (`retention-conditions.ts:6-8`);
  - `refundsDue` y el texto de la tienda ya cubren cualquier `DUE`;
  - «Not paid yet» sigue dando 409.
  - Se descarta dejar la devolución «Por devolver» hasta la última parte. Mientras tanto no queda nada registrado y otra persona puede mandar el total.
- **Arreglo:**
  - specs/order-refunds/spec.md:104, nuevo (347 caracteres): «`POST /orders/:id/refunds` con `kind` `EXTRA`, `amountCents` y `note` SHALL abrir una devolución `DUE` por ese monto en un pedido `PAID` en cualquier paso, o en uno `CANCELLED` o `REJECTED` con el pago anotado, sin tocar sus pares. El monto MUST ir de 1 a 2.000.000 centavos y la nota es obligatoria, de 1 a 300 caracteres; si no, 422 en su campo.»
    Escenarios nuevos:
    ```
    #### Scenario: Second payment on a cancelled order
    - **WHEN** la `UNUSED` de un pedido `CANCELLED` de Bs 280,00 está `DONE` y Atención abre `EXTRA` de 28000 con «Pagó otra vez»
    - **THEN** hay una devolución `EXTRA` `DUE` de 28000 y la `UNUSED` sigue `DONE`

    #### Scenario: Rest of a refund sent in two parts
    - **WHEN** Atención registra 15000 de una devolución de 28000 con la nota «Primera parte» y abre `EXTRA` de 13000 con «Resto de la devolución 1»
    - **THEN** la primera queda `DONE` con 15000 y hay una `EXTRA` `DUE` de 13000
    ```
  - design.md:104, cambiar «3. El pedido no está `PAID`;» por «3. El pedido no está `PAID`, salvo una `EXTRA` en un `CANCELLED` o `REJECTED` con el pago anotado;».
  - specs/admin-orders/spec.md:91, nuevo (480 caracteres): «Registrar devolución» SHALL abrir una ventana con el monto ya puesto, el medio (QR, transferencia o efectivo) sin elegir y una nota, obligatoria si el monto es menor. MUST decir «Primero devuelve el dinero y después regístralo: esta pantalla no envía nada.», ayudar con la rebaja y con devolver en dos partes, y pedir que no se escriban cuentas ni teléfonos. Envía una sola petición; un error MUST conservar lo escrito. Si ya estaba registrada, MUST cerrarse y la página lo dice.»
    Escenario nuevo:
    ```
    #### Scenario: Rebate or two parts
    - **WHEN** Atención abre la ventana
    - **THEN** bajo el monto dice «¿Hubo rebaja en el chat? Pon solo lo que ella pagó y explícalo en la nota. ¿Lo devuelves en dos partes? Registra lo que enviaste y anota el resto con «Anotar dinero por devolver».»
    ```
  - specs/admin-orders/spec.md:114: la descripción pasa a la de OR-24, que ya nombra el pedido cancelado o rechazado con pago.
  - design.md:36, nuevo: «- Se registra una sola vez y por un medio. Si va en dos partes, se registra lo enviado con una nota y el resto se anota como «Otro motivo».»
  - design.md:313, nuevo: «| Pagó de más o dos veces | «Otro motivo» con el monto, también en un pedido cancelado o rechazado |». Fila nueva después de :315: «| Lo devuelve en dos partes | Se registra lo enviado, con una nota, y el resto se anota como «Otro motivo» |»
  - tasks.md:24 (1.2), sumar «Second payment on a cancelled order» y «Rest of a refund sent in two parts». tasks.md:106 (6.2), sumar «Rebate or two parts».
- **Informes:** 05.

#### OR-21 Textos de la clienta: «completo», una devolución sin contexto y una quitada

- **Dónde:** design.md:80, :292-294; specs/shop-checkout/spec.md:28-30, :118-149.
- **Qué falla:**
  - **«Completo».** La página promete «te lo devolvemos completo», y después puede decir «Te devolvimos Bs 250,00» por una rebaja que ella no ve en la tienda.
  - **El par apartado.** En un pedido que sale con un par de dos, la página lista los dos pares y el total. Solo dice «Además, tienes una devolución…», sin decir de qué, y ella cree que el paquete lleva los dos.
  - **Una devolución quitada.** Un `RETURNED` cuya única devolución se quitó dice «Pedido con devolución» y nada sobre el dinero.
- **Prueba:** design.md:334 (la nota no sale de las rutas del personal); `pedido/[id].astro:85-88` (líneas y total completos); shop-checkout :136-138.
- **Decisión:** textos que sirven tanto para un par apartado como para un pago doble, porque la vista pública no lleva el motivo. Se descartan tres propuestas:
  - el campo público `partial` del informe 12: un dato más para la clienta, que el chat ya cubre;
  - mostrar `outUnits` en la tienda (informe 10): es un Non-Goal del plan y agrega un dato público;
  - «una parte de tu dinero» (informes 10 y 12): es falso con «Pagó dos veces».
- **Arreglo:**
  - El texto de una `DUE` en `RETURNED`, `CANCELLED` y `REJECTED` es «Tu dinero está seguro y te lo devolvemos. Te escribimos por WhatsApp para coordinarlo; si prefieres, escríbenos tú con tu código.». Va en design.md:80 y :292, y en shop-checkout :30 y :126, en lugar de «…te lo devolvemos completo. …».
  - shop-checkout :118: la descripción de OR-06 ya quita «completo».
  - shop-checkout :141, nuevo (303 caracteres): «En un pedido `PAID` que no está `RETURNED`, la página SHALL conservar el texto de su paso y sumar, con una devolución `DUE`, «Además, tenemos dinero para devolverte en este pedido. Está seguro: te escribimos por WhatsApp para contarte el detalle y coordinarlo.», y, por cada `DONE`, su «Te devolvimos…».» Cambiar igual design.md:294.
  - shop-checkout :138, THEN nuevo: «la página dice «Pedido con devolución» y «No hay dinero por devolver en este pedido. Si tienes alguna duda, escríbenos por WhatsApp con tu código.»».
- **Informes:** 12, 10.

#### OR-22 D8 no fija los tipos ni las firmas de la tienda

- **Dónde:** design.md:288-299; tasks.md:126-128 (7.1).
- **Qué falla:**
  - `orderStatusText` devuelve hoy un solo `next`, y D8 no dice cómo devuelve «el texto del paso más las líneas de la devolución».
  - `isFinalOrder` no recibe `refunds`, y `PublicOrder` no tiene el campo.
  - No hay regla para mezclar una `DONE` con una `VOID`.
  - El doble de la API de las pruebas no está en 7.1.
- **Prueba:** `order-status.ts:116-125` (`orderStatusText`) y :130-133 (`isFinalOrder`); `lib/orders.ts:19-33` (`PublicOrder`).
- **Arreglo:** design.md:288, nuevo:
  «`PublicOrder` suma `refunds?: PublicRefund[]`, con `PublicRefund` = `{ status: 'DUE' | 'DONE'; cents: number | null; at: string | null }`. Si no llega, se lee como ninguna.
  - `orderStatusText(status, deliveryStatus, deliveryMode, refunds = [])` devuelve `{ title, next, extra: string[] }`, y `OrderStatusBlock` pinta un `<p>` por cada `extra` dentro de `data-live="status"`.
  - `isFinalOrder(status, deliveryStatus, refunds = [])`.
  - Las `VOID` no llegan. Primero va cada «Te devolvimos…», después el texto de la `DUE`. El cierre («Gracias…» o «Si quieres…») va solo si no queda ninguna `DUE`.»
  - tasks.md:127 (7.1), sumar `src/test/api-stub.ts` (sirve `refunds`).
- **Informes:** 10.

#### OR-23 La página de privacidad queda contradicha

- **Dónde:** specs/shop-account-pages/spec.md:6; `apps/shop/src/pages/privacidad.astro:72-73` y :121-122.
- **Qué falla:**
  - La página promete borrar una cuenta sin uso «y sin un pedido en curso». Con D6, una cuenta con dinero por devolver tampoco se borra, y la promesa queda falsa.
  - El enlace del pedido muestra ahora cuánto se le devolvió y cuándo, y la página no lo dice.
  - La spec no dice en qué sección va, ni que se guarda una nota.
- **Prueba:** `privacidad.astro:72` y :121; `retention-conditions.ts:32` (`IDLE_ACCOUNT`).
- **Arreglo:**
  - spec :6, nuevo (335 caracteres): «`/privacidad` SHALL decir, en «Qué guardamos», que si la tienda devuelve dinero guarda cuánto, cuándo, por qué medio y una nota del equipo, y que ese registro queda con el pedido. MUST decir también que una cuenta sin uso no se borra mientras haya dinero por devolver, y que el enlace del pedido muestra cuánto se le devolvió y cuándo.»
  - Escenario, THEN nuevo: «lee en «Qué guardamos» qué se guarda de una devolución, que una cuenta con dinero por devolver no se borra y que el enlace muestra lo devuelto».
  - tasks.md:131 (7.2) no cambia. Los textos van así en `privacidad.astro`:
    - En «Qué guardamos», una viñeta nueva: «Si te devolvemos dinero: cuánto, cuándo, por qué medio y una nota del equipo. Queda con el pedido.»
    - En :72: «…y no tienes un pedido en curso ni dinero por devolver, la borramos.»
    - En :121: «…puede ver qué se pidió, en qué estado está y, si se te devolvió dinero, cuánto y cuándo, sin nombre…»
- **Informes:** 10.

#### OR-24 Textos del panel que se confunden

- **Dónde:** specs/admin-orders/spec.md:17, :32, :114, :122, :126, :130, :145, :152; design.md:238-250, :269; tasks.md:109.
- **Qué falla:**
  - **«Devolver dinero».** El botón del final de la página se llama igual que su ventana, pero no devuelve nada: abre una deuda. Junto a «Registrar devolución», quien lo toca puede creer que ahí se paga.
  - **«Dejar por devolver».** El botón de esa ventana se lee como «lo dejo para después».
  - **Mensajes con «volver».** «Vuelve el pedido a Listo» y «si vuelves un paso» no nombran el botón que hay que tocar, «Volver a Listo». Además, dos ventanas «dicen que» sin texto.
- **Prueba:** `delivery-steps.ts:150` y :173 (el botón real es «Volver a Listo»); los textos citados.
- **Arreglo:**
  - **Botón del final.** «Devolver dinero» pasa a «Anotar dinero por devolver», también como título de su ventana. Cambiarlo en todo el plan (`grep -rn "Devolver dinero" openspec/changes/order-refunds`): AO :17 y :114, design.md:238-240 y :269, y tasks.md:108.
    - AO :17, nuevo (391 caracteres, con OR-32): «Atención y Gerente SHALL ver todas las pestañas y operar. Despacho SHALL ver solo la pestaña «Pagados», con la página del pedido, el nombre y el teléfono de la clienta, «Abrir chat» y el bloque «Entrega» con sus acciones, y MUST NOT ver «Confirmar pago», «Cancelar pedido», «Cerrar con devolución» ni «Anotar dinero por devolver». De una devolución ve lo mismo que Atención, sin sus botones.»
    - AO :114, nuevo (454 caracteres, con OR-20): «En un pedido `PAID`, o cancelado o rechazado con pago, Atención y Gerente SHALL ver «Anotar dinero por devolver» al final de la página. La ventana MUST pedir primero el motivo, «Un par no sale o lo devolvió» u «Otro motivo», y después solo lo que ese motivo necesita: los pares, cuántos de cada línea y si vuelven a la venta; o el monto y la nota. Con un solo motivo posible, lo muestra como título. MUST decir cuánto hay que devolver antes de confirmar.»
  - **Botón de esa ventana.** «Dejar por devolver» (design.md:250) pasa a «Anotar Bs 200,00 por devolver».
  - **Quitar.** El botón «Quitar devolución» pasa a «Sí, no hay nada que devolver» (AO :152 y la ventana de D7).
    - AO :145, nuevo (382 caracteres): «Corregir» SHALL volver la devolución a «Por devolver» sin preguntar. «No hay nada que devolver» SHALL abrir una ventana que pide el motivo. Si la devolución era de pares, MUST decir que vuelven al pedido y qué hacer en Inventario según el ingreso: sumado, en curso, o que no llegó. Una devolución quitada sale del bloque, salvo que sea la última que queda, y queda en el historial.»
  - **Mensajes con «volver».**
    - AO :32: «Va en camino: ningún par vuelve a la venta. Si el par ya volvió, toca «Volver a Listo» y ciérralo desde ahí.»
    - AO :122: «Si no sale ningún par, usa «Cerrar con devolución».»
    - AO :126, THEN: «la ventana ofrece solo «Otro motivo» y dice «Es el único par: para devolverlo, usa «Cerrar con devolución».»»
    - AO :130: «Va en camino: ahora no se puede apartar un par. Hazlo cuando llegue, o toca «Volver a Listo» si el par ya volvió.»
- **Se descarta del informe 12:** cambiar el título «Devolución» y el botón «Registrar devolución», y escribir «Corregir: volver a Por devolver».
  - La hoja de registro ya dice «Primero devuelve el dinero…» y confirma con «Ya devolví Bs X».
  - Despacho no ve ninguno de los dos botones.
  - «Corregir» no cabe con ese largo en 360 px, y el bloque ya dice «Por devolver» después de corregir.
- **Informes:** 12.

#### OR-25 Tareas: archivos que faltan y pruebas que se rompen

- **Dónde:** tasks.md:10, :19-50, :63, :101-109.
- **Qué falla:**
  - **Compilación.** «Compilan juntos al cerrar 2.4» es falso. 2.4 cambia `statusOf` a una lista, y `describe-staff-order.use-case.ts` sigue usando el `Map` hasta 3.3, sin que 3.3 diga cómo se arma el estado nuevo.
  - **Pruebas que se rompen.** `place-order.use-case.spec.ts:191` llama a `o.cancel([], now)` y no compila con el `by` de 1.4.
  - **Archivos sin nombrar.** Los contratos corren en archivos que ninguna tarea nombra, y faltan los ayudantes de SQL para sembrar devoluciones.
  - **«Si hace falta».** `dbml.e2e-spec.ts` va «si hace falta», y es obligatorio.
  - **El panel.** Nadie escribe las llamadas de abrir, registrar y quitar en `useOrderActions.ts`, ni conecta las ventanas de 6.2 con el bloque de 6.1.
- **Prueba:**
  - `describe-staff-order.use-case.ts:52-56` (`statuses.get(lineNo)`).
  - `place-order.use-case.spec.ts:191`.
  - `useOrderActions.ts:57` (`Scope`).
  - Según los informes 07 y 11 (no comprobado): `test/orders/orders-sql.ts:239`, `dispatch-sql.ts:23` y :35, y `retention-contract-types.ts:10` y :36.
- **Arreglo:**
  - tasks.md:10, cambiar «`cancel-order.use-case.ts` y `orders.controller.ts` quedan rotos desde 1.4 hasta 3.4» por «`cancel-order.use-case.ts` y `orders.controller.ts` quedan rotos desde 1.4 hasta 3.4, y `describe-staff-order.use-case.ts` desde 2.4 hasta 3.3».
  - 1.2: sumar `domain/events/order-events.spec.ts`.
  - 1.4: sumar `src/orders/application/use-cases/place-order.use-case.spec.ts` (`cancel` con `by`).
  - 2.1: cambiar «y, si hace falta, `test/docs/dbml.e2e-spec.ts`» por «y `test/docs/dbml.e2e-spec.ts` (suma `order_refunds` y `order_refund_lines` a `TABLES`)».
  - 2.2: cambiar «súmalo donde corre `orders-dispatch-repository.contract.ts`, en los dos lados» por «súmalo a `src/orders/testing/in-memory-orders.spec.ts` y `test/orders/typeorm-orders.e2e-spec.ts`; `test/orders/orders-sql.ts` suma `insertRefund`».
  - 2.3: sumar `test/orders/dispatch-sql.ts` (`seedBoardOrder` con pares apartados), `src/orders/testing/order-desk.reader.spec.ts` y `dispatch-board.reader.spec.ts`.
  - 2.4: sumar `test/orders/sql-return-restock.e2e-spec.ts`, `src/orders/testing/return-restock.spec.ts`, `test/orders/dispatch-sql.ts` (`insertReturnCommand` con la clave `order-refund:`) y `src/privacy/testing/retention-contract-types.ts` (sembrar una devolución `DUE`).
  - 3.3: sumar «`restockOf` arma `refs` con las líneas del cierre (`refundNo` null) y las de cada `PAIRS` con `restock` de `dispatch.refunds`, y pone cada `state` en su línea».
  - 6.1: «`RefundSection` recibe `onRegister`, `onReopen` y `onVoid`».
  - 6.2: sumar `RefundSection.tsx` (monta las dos hojas) y `useOrderActions.ts` (llamadas `done` y `void`).
  - 6.3: sumar `useOrderActions.ts` (llamada de abrir).
- **Se descarta del informe 11:** el control `tsc --noEmit` al cerrar cada grupo. Choca con la regla del proyecto, «Una sola prueba al final» (tasks.md:8).
- **Informes:** 07, 11.

#### OR-26 Tareas de más de dos horas

- **Dónde:** tasks.md 2.1, 2.2, 2.4, 3.3, 3.6, 6.1 y 7.1; `openspec/config.yaml:67` («tareas de máximo 2 horas»).
- **Qué falla:** cada una toca de 5 a 11 archivos con sus pruebas. La 2.2, por ejemplo, junta persistencia, dobles y un contrato nuevo en los dos lados.
- **Prueba:** las listas de archivos de cada tarea.
- **Arreglo:** partir sin renumerar las demás, con «a» y «b»:
  - 2.1a, migración y DBML; 2.1b, `refunds-migration.e2e-spec.ts`.
  - 2.2a, `order.rows.ts`, repositorio TypeORM y `visible-state`; 2.2b, dobles y contrato.
  - 2.4a, reingreso; 2.4b, retención.
  - 3.3a, `dispatch-data`, `staff-order-view` y `describe-staff-order`; 3.3b, la lista y el historial.
  - 3.6a, rutas nuevas y tablas por rol; 3.6b, el resto de los e2e.
  - 6.1a, `RefundSection` y `OrderPage`; 6.1b, `OrderSummary`, `RestockNote` y `OrderHistory`.
  - 7.1a, `lib/` y `OrderStatusBlock`; 7.1b, páginas y e2e.
  - Cada mitad conserva su «Comprueba».
- **Informes:** 11.

#### OR-27 Faltan las firmas del dominio y los textos de los 422

- **Dónde:** design.md:93-99; tasks.md:19-33, :55-60, :67.
- **Qué falla:**
  - «Su método en `Order`» no tiene nombre ni firma, y 3.1 y 3.2 los llaman desde otra tarea.
  - Los campos de `OrderRefund` y `RefundLine` no están escritos.
  - «`cancel` recibe `by`» no dice en qué posición.
  - `CancelOrderCommand` vive en `order.dtos.ts`, y 3.4 no lo lista.
  - Los mensajes de los 422 no están en ningún lado.
- **Prueba:** `order-cancel.ts:34-39` (`cancelChange(props, snapshots, now, salesBlocked)`); `order.dtos.ts:52` (`CancelOrderCommand`); `return-order.use-case.ts:21` (`MESSAGES`).
- **Arreglo:**
  - design.md:93, sumar a la fila: «`OrderRefund` lleva las claves de la fila «Pedido del personal» de D4 más `lastKey`; `RefundLine` es `{ lineNo, units, restock }`».
  - design.md, después de :99: «Métodos de `Order`: `openRefund(input, by, now)`, `settleRefund(no, input, by, now)`, `reopenRefund(no, at, by, now)` y `voidRefund(no, input, by, now)`; `cancel(snapshots, by, now, salesBlocked)`.»
  - tasks.md:67 (3.4), sumar `dtos/order.dtos.ts` (`CancelOrderCommand.by`).
  - tasks.md:55 (3.1) y :59 (3.2), sumar los textos de los 422:
    - `lines`: «Elige pares que sigan en el pedido.»
    - `amountCents`: «Escribe un monto entre Bs 0,01 y lo que se debe.»
    - `note`: «Escribe por qué, en 300 letras o menos.»
    - `method`: «Elige cómo lo devolviste.»
    - `kind`: «Elige un motivo.»
    - `at`, `key` y `no`: «Recarga la página y prueba otra vez.»
- **Informes:** 11.

### Menores

#### OR-28 «Mis pedidos» no necesita las devoluciones

- **Dónde:** proposal.md:53; design.md:135, :163; specs/customer-order-history/spec.md; specs/shop-checkout/spec.md:151-160; tasks.md:49, :67-68, :75, :127-128.
- **Qué falla:**
  - Meterlas en la lista de la cuenta suma una tercera consulta, su contrato, una prueba que se rompe y otra superficie de privacidad.
  - La clienta ya ve su devolución en la página del pedido, a un toque.
  - La prueba que se rompe es `sql-account-orders.reader.e2e-spec.ts:69`, que exige 2 consultas.
- **Prueba:** `test/orders/sql-account-orders.reader.e2e-spec.ts:69` (`expect(queries[0]).toBe(2)`); design.md:135 y tasks.md:49.
- **Arreglo:**
  - Borrar `specs/customer-order-history/` y la línea de proposal.md:53.
  - En shop-checkout, borrar el requisito «My orders tells the refund in a few words». Su escenario «API without refunds» pasa a «The order page says where her money is», con el THEN «la página lo muestra como si no tuviera devoluciones».
  - En design.md:135, cambiar «la fila de la cuenta suma `refunds`, y las líneas…» por «las líneas…». En :163, la fila queda «Vista pública» (OR-06).
  - En las tareas:
    - 2.4: quitar `domain/account-orders.reader.port.ts` y `sql-account-orders.reader.ts`.
    - 3.4: quitar `use-cases/list-account-orders.use-case.ts` y la cita COH.
    - 3.6: quitar `customer-orders.e2e-spec.ts`.
    - 7.1: quitar `src/pages/cuenta/pedidos.astro`, `account-lists.test.ts` y la cita SC «My orders tells the refund in a few words».
  - Después, `grep -rn "COH\|customer-order-history\|Mis pedidos" openspec/changes/order-refunds` no debe encontrar nada fuera de la revisión. Hoy quedan la leyenda de tasks.md:7, proposal.md:72 (Impact), design.md:163 y el título de 7.1 (tasks.md:126).
- **Informes:** 01.

#### OR-29 Los `CHECK` dejan pasar lo que la spec rechaza

- **Dónde:** design.md:189-204.
- **Qué falla:**
  - `method` no tiene lista de valores.
  - Una nota `''` pasa el `IS NOT NULL`.
  - `opened_by` acepta nulo en cualquier fila, aunque D6 lo permite solo para el relleno.
  - «monto» en `done` no dice si es `returned_cents`.
- **Prueba:** design.md:199-204 y :210.
- **Arreglo:** en D6, `done` suma `"method" IN ('QR','TRANSFER','CASH')` y dice `returned_cents`. Las notas obligatorias se piden con `length(btrim(…)) > 0`. `CK_order_refunds_opened_by` nuevo: `"opened_by" IS NOT NULL OR "kind" = 'UNUSED'`.
- **Informes:** 07.

#### OR-30 El lector de eventos y `order.returned` viejos

- **Dónde:** design.md:173-175; tasks.md:84-86.
- **Qué falla:**
  - No se dice si `refundNo` es obligatorio en el esquema. Un `order.returned` ya guardado no lo trae y fallaría en cada reintento.
  - Tampoco se dice cómo recibe `orderReturnKey` el tercer dato.
- **Prueba:** `order-event.reader.ts:31-35` y :79-82, y `order-events.subscriber.ts:71-72`, según el informe 08 (no comprobado).
- **Arreglo:** design.md:175, sumar: «La vista lleva `refundNo: number | null`; `order.returned` da null. `orderReturnKey(orderId, lineNo, refundNo = null)` devuelve la clave de hoy con null y la `order-refund:…` con número.»
- **Informes:** 08.

#### OR-31 Las claves prohibidas del agente no vigilan las devoluciones

- **Dónde:** design.md:169; tasks.md:67.
- **Qué falla:** las claves nuevas no incluyen `refunds`, `refundDue`, `refundsDue`, `returnedCents` ni `afterDelivery`. Si alguien suma `refunds` al pedido del agente, ninguna prueba avisa.
- **Prueba:** `chat-order.ts:26-30` copia campo por campo; `order-lookup.contract.ts:16-20`, según el informe 08.
- **Arreglo:** design.md:169, sumar esas cinco claves a las dos listas. tasks.md:67 (3.4): «el contrato del agente siembra un pedido con una devolución `DUE` y otra `DONE`».
- **Informes:** 08.

#### OR-32 Despacho: la spec dice «cuánto y qué par», y la API le da todo

- **Dónde:** specs/admin-orders/spec.md:17 frente a specs/order-refunds/spec.md:216-220.
- **Qué falla:** AO limita lo que ve Despacho, pero «Staff responses carry the refunds» le manda notas, medio y personas, y su escenario lo pide para Despacho.
- **Prueba:** las dos líneas.
- **Arreglo:** el texto de AO :17 de OR-24 ya dice «De una devolución ve lo mismo que Atención, sin sus botones».
- **Informes:** 06.

#### OR-33 «Desde ayer» con el reloj del teléfono

- **Dónde:** design.md:162, :258; specs/admin-orders/spec.md:53.
- **Qué falla:** `GET /orders` no trae la hora del servidor, así que `sinceText` usaría la del teléfono. El tablero ya fijó lo contrario.
- **Prueba:** `apps/admin/src/lib/dispatch.ts:273-283` (`serverNow`).
- **Severidad:** el informe 09 lo dio como mayor. Queda **menor**: los teléfonos ponen la hora solos, el error solo cambia una etiqueta y la lista ya usa la del teléfono para el apartado (`OrdersBoard.tsx:297`).
- **Arreglo:** design.md:162, sumar `serverNow` a la respuesta de `GET /orders`; `sinceText(since, serverNow)`.
  - AO :53, nuevo (433 caracteres): igual que hoy, cambiando «en días de Bolivia.» por «en días de Bolivia y con la hora del servidor.».
  - 5.1: una prueba con el reloj del teléfono corrido.
- **Informes:** 09.

#### OR-34 «Listo» con la pantalla vieja empaca el par que se apartó

- **Dónde:** design.md:308, :330.
- **Qué falla:** Atención aparta un par de un pedido por preparar mientras el almacén lo empaca. «Listo» pasa sin comparar nada, y el paquete sale con los dos. Risks dice «se corrige solo», y eso no vale para un paquete ya armado.
- **Prueba:** `order-delivery.ts:46-57` (`advanceBlock` no mira los pares).
- **Severidad:** el informe 02 lo dio como mayor. Queda **menor**: el riesgo ya está en Risks y solo falla la frase. El caso común, «no aparece», no se puede empacar.
- **Decisión:** solo texto. Se descarta que `/prepared` reciba los pares que se ven (informe 02): cambia el contrato de `dispatch-board`, que no está probado, por un caso raro.
- **Arreglo:**
  - design.md:330, nuevo: «- [El almacén puede empacar los dos pares si Atención aparta uno mientras lo prepara] → La ventana de apartar, en un pedido por preparar, dice «Si el almacén ya lo está empacando, avísale por el chat del equipo.» Al abrir el pedido, el par dice «No sale: va con devolución». Comparar los pares al marcar «Listo» cambiaría el contrato del tablero.»
  - design.md:308, nuevo: «| El almacén empaca los dos justo antes | Atención le avisa por el chat del equipo; el tablero muestra el par que queda en la siguiente lectura |»
- **Informes:** 02.

#### OR-35 Una corrección no llega a una página que ya terminó

- **Dónde:** design.md:297-299; `apps/shop/src/scripts/order-live.ts:63-66`.
- **Qué falla:** después de «Te devolvimos…», la página cierra la conexión. Si el equipo corrige, la clienta sigue leyendo «Te devolvimos» hasta recargar.
- **Prueba:** `order-live.ts:63-66` (`end`).
- **Arreglo:** design.md, en Risks: «- [Se corrige una devolución registrada y la página de la clienta ya terminó] → Sigue diciendo «Te devolvimos» hasta que la recarga. Se acepta, como «entregado» por error.»
- **Informes:** 10.

#### OR-36 Claridad del plan

- **Dónde:** proposal.md:27; design.md:24-29; specs/admin-orders/spec.md:145; tasks.md:38.
- **Qué falla:**
  - «El par en buen estado vuelve solo al inventario» se lee como algo automático, pero lo marca una persona.
  - No se definen «pago anotado», «paso» ni «corregir». Corregir también aparece como `reopen` y como «Deshacer».
  - tasks.md:38 cita «The database keeps the rule» como requisito, y es un escenario.
  - «Una devolución quitada sale del bloque» choca con el escenario «Removed the only refund». Lo arregla el texto de OR-24.
- **Prueba:** las líneas citadas.
- **Arreglo:**
  - proposal.md:27: «Si se marca «Vuelve a la venta», el par vuelve solo al inventario.»
  - design.md, en «Palabras», sumar tres líneas:
    - «**Pago anotado:** `paymentClaimedAt` no nulo: la tienda anotó el pago.»
    - «**Paso:** `deliveryStatus`; **estado:** `status`.»
    - «**Corregir** es la ruta `reopen`, y el «Deshacer» del mensaje hace lo mismo.»
  - tasks.md:38: la cita queda en OR-03.
- **Informes:** 03, 06.

#### OR-37 Escenarios sin tarea clara

- **Dónde:** tasks.md:55-56, :74-80, :112-114.
- **Qué falla:**
  - OD «Delivered with a returned pair» solo se prueba en el dominio, y no en el caso de uso de 3.1.
  - AO «Delivered meanwhile» y «Closed meanwhile by someone else» están en 6.4, que no toca el hook.
  - 3.6 y 3.7 llevan la etiqueta `[orders: pruebas]`, que no es una capa.
- **Prueba:** `openspec/config.yaml:69` (las capas), según el informe 11.
- **Arreglo:**
  - 3.1, en «Comprueba»: sumar OD «A step goes back one at a time» («Delivered with a returned pair»).
  - 6.4: sumar `useOrderActions.ts`.
  - 3.6 y 3.7: `[orders: infrastructure]`.
- **Informes:** 11.

#### OR-38 La lista vacía y el mensaje del QR

- **Dónde:** specs/admin-orders/spec.md:61 y :88; design.md:274.
- **Qué falla:**
  - «No debes dinero a nadie» suena a una deuda de quien lo lee.
  - El mensaje da por hecho un QR, aunque se puede devolver por transferencia o en efectivo.
- **Prueba:** design.md:189 (los tres medios).
- **Arreglo:**
  - AO :61 y design.md:274: «No hay dinero por devolver».
  - AO :88: «Hola Ana, te escribimos por tu pedido A-0012. Para devolverte tu dinero, mándanos por aquí tu QR o dinos cómo prefieres recibirlo.»
- **Informes:** 12.

## Descartados

| Hallazgo | Por qué no se sostiene | Prueba |
|---|---|---|
| 01.1 Nada avisa del dinero fuera de la pestaña | La pestaña lleva el número entre paréntesis y se ve al abrir «Pedidos», que entra en otra pestaña. Además, toda fila con dinero pendiente lo dice en cualquier pestaña | specs/admin-orders/spec.md:53 y :57; design.md:223 |
| 01.3 Candados de más (en parte) | Se toma su idea de una marca chica (OR-01). No se quita el `at` de corregir: sin él, un «Corregir» tardío deshace un registro bueno y el dinero vuelve a «Por devolver». Tampoco se recorta 3.7: cada par es un escenario de la spec | design.md:110; spec.md:166-168 |
| 01.4 El reingreso por evento propio | Pasa a la decisión D-1 del dueño, con la recomendación de conservarlo | D-1 |
| 02.1 Publicar el ingreso al registrar | Corregir y después quitar lleva al mismo caso, y el par no se puede vender hasta registrar el dinero. Se toman los textos del informe 09 (OR-05) | design.md:110, :112 |
| 02.3 Dos personas devuelven antes de registrar | Ya está en Risks. La «mejora gratis» ya existe: la página relee al volver a la pestaña | design.md:329; `lib/polling.ts:18-21`; `useOrderActions.ts:541` |
| 02.4 Número de operación en la nota | Ya está en Non-Goals: impedir que alguien registre sin pagar. Es una fricción opcional que no previene nada | design.md:55, :331 |
| 03.1 Dos caminos para un entregado | Hay uno solo: cerrar un `DELIVERED` da 409 y manda a apartar el par | specs/order-delivery/spec.md:67-69 |
| 03.4 «Pago anotado» (en parte) | Un `REJECTED` nunca nace con pago: la conciliación lo manda a `EXPIRED`. El término se define en OR-36 | `order-reconcile.ts:178-182` |
| 04.4 El cierre no suma una línea de una `PAIRS` quitada | Si el equipo descontó el par, como pide la ventana, ese cierre dejaría uno de menos. Además, `domain` no conoce el estado del ingreso. Se cubre con OR-05 | design.md:177; D3 (`statusOf` está en `application`) |
| 05.5 Pedido cerrado por error | `dispatch-board` decidió que el cierre no se deshace y lo confirma con una ventana. Este cambio no lo toca. El texto de la clienta con la devolución quitada va en OR-21 | `dispatch-board/specs/admin-orders/spec.md:257`; specs/admin-orders/spec.md:24 |
| 06.6 «Deshacer» del tablero (en parte) | Un par devuelto entre «Entregado» y su «Deshacer» no es un caso real: la devolución se abre desde la página, después de la entrega | — |
| 09.6 Foco en el monto y botón pegado (en parte) | La norma deja el foco en la opción segura, y la hoja ya se desplaza | `lib/modal.ts:1-6`; `ui/dialog.tsx:12` |
| 10.2 Mostrar `outUnits` en la tienda | Es un Non-Goal y un dato público más. Se arregla con texto (OR-21) | design.md:56 |
| 11.1 `tsc` al cerrar cada grupo (en parte) | Choca con la regla del proyecto, «Una sola prueba al final» | tasks.md:8 |
| 12.1 Campo público `partial` | Un dato más para la clienta; la rebaja se habla en el chat. Se quita «completo» (OR-21) | design.md:334 |
| 12.2 Cambiar el título del bloque y «Registrar devolución» | Se cambia solo «Devolver dinero» (OR-24). La hoja ya dice «Primero devuelve el dinero…» y Despacho no ve esos botones | specs/admin-orders/spec.md:17, :91 |
| 12.3 «Corregir: volver a Por devolver» (en parte) | No cabe en 360 px y el bloque ya lo dice después | specs/admin-orders/spec.md:147-149 |
| 12.6 «Sentimos que esta vez no se pudo» y «Devolución en curso» (en parte) | El cierre de hoy ya es cálido. «Mis pedidos» deja de llevar devoluciones (OR-28) | specs/shop-checkout/spec.md:122 |
| 12.7 Motivo «Pagó un pedido vencido» (en parte) | Un `EXPIRED` con pago no abre devolución, y al cancelarlo queda `CANCELLED`, que ya tiene su texto | `order-confirm.ts:89-97` (`CONFIRM_ROWS`); spec.md:57-59 |
| Nota 01 (`RETURN` y `UNUSED` solo cambian el texto) | Es una nota y no un hallazgo; el ahorro es un valor del `CHECK` | — |
| Nota 01 («completo» frente a la rebaja) | Es una nota. El informe 12 lo trae como hallazgo y queda en OR-21 | — |

## Trazabilidad

| Informe | Hallazgo (severidad del informe) | Destino |
|---|---|---|
| 01 | 1 Aviso fuera de la pestaña (M) | Descartado |
| 01 | 2 Relleno de `RETURNED` (M) | OR-03 |
| 01 | 3 Candados de más (M) | OR-01 (en parte; el resto descartado) |
| 01 | 4 Reingreso por evento propio (M) | D-1 |
| 01 | 5 «Mis pedidos» (m) | OR-28 |
| 01 | 6 `radio-group` (m) | OR-15 |
| 01 | Nota: `RETURN` y `UNUSED` | Descartado (nota) |
| 01 | Nota: «completo» y rebaja | OR-21 (nota) |
| 02 | 1 Par devuelto a la venta y quitado (M) | OR-05 (arreglo descartado) |
| 02 | 2 «Listo» con la pantalla vieja (M) | OR-34 (menor) |
| 02 | 3 Dos personas devuelven (m) | Descartado |
| 02 | 4 Registro sin pago (m) | Descartado |
| 03 | 1 Dos caminos para un entregado (M) | Descartado |
| 03 | 2 D9 contra la spec (M) | OR-04 |
| 03 | 3 «Vuelve solo» (M) | OR-36 |
| 03 | 4 «Pago anotado» (M) | OR-36 (en parte; el resto descartado) |
| 03 | 5 `amountCents` y `cents` (M) | OR-06 |
| 03 | 6 Corregir sobre una `DUE` (M) | OR-01 |
| 03 | 7 Vocabulario (m) | OR-36 |
| 04 | 1 Relleno por motivo (M) | OR-03 |
| 04 | 2 Dos `UNUSED` (M) | OR-02 |
| 04 | 3 Reintento deshace una corrección (M) | OR-01 |
| 04 | 4 Par contado dos veces al cerrar (M) | OR-05 (arreglo descartado) |
| 04 | 5 D9 contra la spec (m) | OR-04 |
| 04 | 6 `SAME` sobre una `VOID` (m) | OR-01 |
| 05 | 1 Cuenta compartida (M) | OR-01 |
| 05 | 2 Confirmar otra vez (M) | OR-02 |
| 05 | 3 Devolver en dos partes (M) | OR-20 |
| 05 | 4 Precio de lista y rebaja (M) | OR-20 |
| 05 | 5 Cerrado por error (M) | Descartado (el texto, en OR-21) |
| 05 | 6 Pedidos viejos y fecha falsa (M) | OR-03 |
| 05 | 7 D9 contra la spec (m) | OR-04 |
| 06 | 1 D9 contra la spec (M) | OR-04 |
| 06 | 2 Requisitos de `dispatch-board` (M) | OR-11 |
| 06 | 3 Descripciones > 500 (M) | OR-12 |
| 06 | 4 Despacho y notas (m) | OR-32 |
| 06 | 5 `cents` nulo en `DUE` (m) | OR-06 |
| 06 | 6 Textos de 409, bloque, orden y nombre (m) | OR-16, OR-13, OR-36 (el «Deshacer» del tablero, descartado) |
| 07 | 1 Revertir y volver a subir (M) | OR-03 |
| 07 | 2 Dos pruebas se rompen (M) | OR-25 y OR-28 |
| 07 | 3 Archivos fuera de las tareas (M) | OR-25 |
| 07 | 4 SQL de lista y tablero (M) | OR-13 |
| 07 | 5 Cascada (M) | OR-14 |
| 07 | 6 `CHECK` (m) | OR-29 |
| 07 | 7 Relleno sin SQL (m) | OR-03 |
| 08 | 1 Devoluciones del personal (M) | OR-07 |
| 08 | 2 `ORDER_NOT_FOUND` (M) | OR-08 |
| 08 | 3 Vista pública sin origen (M) | OR-06 |
| 08 | 4 Contrato de D4 (M) | OR-09 y OR-01 |
| 08 | 5 Escenario de eventos (M) | OR-10 |
| 08 | 6 Lector de eventos (m) | OR-30 |
| 08 | 7 Claves del agente (m) | OR-31 |
| 09 | 1 `radio-group` (M) | OR-15 |
| 09 | 2 `no` sin fijar (M) | OR-01 |
| 09 | 3 409 sin texto (M) | OR-16 |
| 09 | 4 Dos devoluciones (M) | OR-17 |
| 09 | 5 Cuántos pares (M) | OR-18 |
| 09 | 6 Hoja con teclado (M) | OR-19 (en parte; el resto descartado) |
| 09 | 7 Reloj e ingreso pendiente (M) | OR-33 (menor) y OR-05 |
| 10 | 1 Origen de X y fecha (M) | OR-06 |
| 10 | 2 Página con todos los pares (M) | OR-21 (opción a, descartada) |
| 10 | 3 Tipos de D8 (M) | OR-22 |
| 10 | 4 Privacidad (M) | OR-23 |
| 10 | 5 Pedidos viejos en la tienda (m) | OR-03 |
| 10 | 6 Corrección y página terminada (m) | OR-35 |
| 10 | 7 Cerca de 500 (m) | OR-12 |
| 11 | 1 «Compilan juntos» (M) | OR-25 (`tsc`, descartado) |
| 11 | 2 Llamadas del panel y `no` (M) | OR-25 y OR-01 |
| 11 | 3 Tareas de más de 2 h (M) | OR-26 |
| 11 | 4 Firmas del dominio (M) | OR-27 |
| 11 | 5 Archivos sin nombrar (M) | OR-25 |
| 11 | 6 Escenarios sin dueño (m) | OR-37 |
| 12 | 1 «Completo» (M) | OR-21 (`partial`, descartado) |
| 12 | 2 «Devolución» con tres sentidos (M) | OR-24 (en parte; el resto descartado) |
| 12 | 3 Tres nombres para quitar (M) | OR-24 (en parte; el resto descartado) |
| 12 | 4 Mensajes con «volver» (M) | OR-24 |
| 12 | 5 «Otra persona ya registró» (M) | OR-16 |
| 12 | 6 Textos de la clienta (m) | OR-21 (en parte; el resto descartado) |
| 12 | 7 Lista vacía, QR y vencido (m) | OR-38 (el vencido, descartado) |

Son 77 hallazgos (56 mayores y 21 menores) y las 2 notas del informe 01. Ninguno queda sin destino.

## No comprobado

- Cuántos pedidos `CANCELLED` o `REJECTED` con pago hay en producción, y si ya se devolvieron. No se puede ver sin la base.
- Lo que cito «según el informe»:
  - del informe 07: `sql-dispatch-board.reader.ts:38-56`, `orders-sql.ts`, `dispatch-sql.ts` y `retention-contract-types.ts`;
  - del informe 08: `order-event.reader.ts`, `order-events.subscriber.ts`, `order-lookup.contract.ts` y `place-web-order.use-case.ts:97`;
  - del informe 09: `OrderProblem.tsx:84-89`;
  - del informe 11: `config.yaml:67-69`.
- Si `dispatch-migration.e2e-spec.ts:328-337` falla hoy por el `RESTRICT` de `order_lines`, como sospecha el informe 07. Es de `dispatch-board` y no lo corrí.
