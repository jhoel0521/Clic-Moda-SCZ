# Revisión consolidada, ronda 2: order-refunds

## Veredicto

El dinero, la migración, las rutas y los datos se pueden construir tal como están. Los arreglos de la ronda 1 se sostienen en casi todo. Lo que queda está en el panel, donde un 409 de una devolución no tiene cómo llegar a su hoja ni a su texto; en la regla del caso de atención, que `design.md` y la spec escriben distinto; en una fila de D9 que descuadra el stock; y en tareas que no nombran archivos que se rompen. Hay una decisión abierta: qué lee la clienta en un pedido rechazado cuya devolución se quitó.

| Severidad | Hallazgos |
|---|---|
| Bloqueante | 0 |
| Mayor | 9 |
| Menor | 18 |
| **Total** | **27** |

- Los diez informes traen 38 hallazgos en bruto: 11 mayores y 27 menores. Unidos los repetidos quedan 27. Descarto 3 partes de hallazgos (abajo, en «Descartados»), ninguno entero.
- Fijé la severidad con las definiciones de `instrucciones.md`. Cambié seis: R2-01, R2-02 y R2-09 suben a Mayor; R2-18, R2-19 y R2-23 bajan a Menor. La razón va en cada uno.
- Las dos descripciones de requisito que cambian se midieron con un script: AO «A delivery step is marked from the order page» queda en 492 caracteres y AO «A refund can be corrected or removed», en 455. Los textos nuevos largos van en escenarios o en `design.md`.
- Los nombres de requisitos y escenarios nuevos están en inglés.

## Hallazgos

### Mayores

#### R2-01 El caso de atención: `design.md` y la spec lo cierran distinto, y con la `UNUSED` quitada fuera del bloque nadie puede cerrarlo
- **Severidad:** Mayor. Los informes 01 y 09 lo dieron como Menor. Sube porque quien construye tiene que elegir entre dos reglas, y con la correcta el caso puede quedar en «Atención» para siempre, sin ninguna acción que lo cierre.
- **Viene de:** OR-02 (el caso que vuelve con la `VOID`) y OR-17 (la última quitada con «Corregir»); arreglo nuevo.
- **Informes:** 01 (n.º 1 y n.º 2), 09 (n.º 1), 10 (n.º 3, «motivo» con tres sentidos), 06 (n.º 5, la `VOID` «solo en el historial»). El informe 09 dice que `design.md:133` y OL coinciden: es falso (ver «Descartados»).
- **Dónde:** design.md:88, :133 y :308; specs/order-lifecycle/spec.md:44 (descripción de «Attention and expire reasons are cleared»); specs/admin-orders/spec.md:274 y :300-302.
- **Qué falla:**
  - design.md:133 limpia el caso «al registrar o quitar» cualquier devolución, si no queda una `UNUSED` `DUE`. OL lo limpia solo «al registrar o quitar la devolución `UNUSED`». Caso: un `CANCELLED` con la `UNUSED` `VOID` y una `EXTRA` `DUE`; alguien confirma otro pago y el caso `PAYMENT_ON_CLOSED_ORDER` se abre «para que alguien corrija la quitada» (OR:65-67). Si después se registra la `EXTRA`, según el diseño el caso se cierra sin que nadie mire la quitada; según la spec sigue abierto.
  - Con la regla de la spec, la única salida es «Corregir» sobre la `UNUSED` `VOID`. Pero AO:274 y design.md:308 sacan del bloque toda quitada que no sea la última, y aquí la `EXTRA` sigue viva. No hay botón. Nada más limpia un motivo de atención en un pedido cerrado: solo confirmar, empezar un intento, llegar a `PAID` o cancelar sin pago (`order-confirm.ts:61`, `:112`; `order-reconcile.ts:155`; `order-cancel.ts:25`). El caso queda abierto sin salida.
  - AO:274 ofrece «Corregir» en la última quitada aunque sea `PAIRS`, y una `PAIRS` `VOID` no vuelve (OR:196, «Removed pair refund»): el botón daría siempre 409. design.md:308 sí la excluye.
  - En :133 «motivo» no dice que es `attentionReason`: en :184 y :288 «motivo» es el `kind`.
- **Prueba:** design.md:133 «Al registrar o quitar, si el motivo es `CANCELLED_WITH_PAYMENT` o `PAYMENT_ON_CLOSED_ORDER` y no queda ninguna `UNUSED` `DUE`, se limpia»; order-lifecycle/spec.md:44 «MUST limpiarse al registrar o quitar la devolución `UNUSED` del pedido»; admin-orders/spec.md:274 «Una devolución quitada sale del bloque, salvo que sea la última que queda»; design.md:308 «salvo que sea `PAIRS`»; `order-confirm.ts:66-70` (`confirmClosed` hoy). No hay ruta que limpie un motivo de atención a mano (busqué `attentionReason: null` en `orders/domain` y `orders/application`).
- **Arreglo:** gana la regla de la spec, que es la que deja el caso abierto hasta que alguien mire la `UNUSED`.
  - design.md:133, el párrafo entero pasa a: «**El caso de atención** es el motivo de atención del pedido (`attentionReason`). Al registrar o quitar la `UNUSED`, si ese motivo es `CANCELLED_WITH_PAYMENT` o `PAYMENT_ON_CLOSED_ORDER`, se limpia. Registrar, quitar o corregir otra devolución no lo toca. Al corregir la `UNUSED`, si el pedido no tiene motivo de atención, vuelve: `CANCELLED_WITH_PAYMENT` si está `CANCELLED` y `PAYMENT_ON_CLOSED_ORDER` si está `REJECTED`; si ya tiene uno, queda como está. Se escribe sin `flagAttention`, para no publicar otro aviso.»
  - design.md:88, la fila `VOID` pasa a: «| `VOID` | En el historial. En el bloque, solo la última si todas están quitadas, o la `UNUSED` con el caso abierto | Nada |».
  - design.md:308 pasa a: «- Una devolución quitada sale del bloque, salvo dos: la última, si todas están quitadas, y la `UNUSED` mientras el pedido tenga `CANCELLED_WITH_PAYMENT` o `PAYMENT_ON_CLOSED_ORDER`. Esas dicen «No había nada que devolver», con su motivo, y ofrecen «Corregir» si no son `PAIRS`.»
  - admin-orders/spec.md:274, cambiar la última frase «Una devolución quitada sale del bloque, salvo que sea la última que queda, y queda en el historial.» por «Una quitada queda en el historial y sale del bloque, salvo la última que queda y una `UNUSED` con el caso abierto, que siguen en él y ofrecen «Corregir» si no son de pares.» (455 caracteres).
  - admin-orders/spec.md, en ese requisito, dos escenarios nuevos después de «Removed the only refund»:
    ```
    #### Scenario: Removed refund with the case open
    - **WHEN** un pedido `CANCELLED` tiene su `UNUSED` quitada y una `EXTRA` devuelta, y alguien confirma otro pago
    - **THEN** el bloque muestra la `UNUSED` con «No había nada que devolver» y «Corregir»

    #### Scenario: Only refund was a pair
    - **WHEN** se quita la única devolución de un pedido entregado y era de un par
    - **THEN** el bloque dice «No había nada que devolver» con el motivo, sin «Corregir»
    ```
  - order-lifecycle/spec.md, en «Attention and expire reasons are cleared», escenario nuevo después de «Another case stays open»:
    ```
    #### Scenario: Another refund leaves the case open
    - **WHEN** un pedido `CANCELLED` tiene la `UNUSED` `VOID`, el motivo `PAYMENT_ON_CLOSED_ORDER` y una `EXTRA` `DUE`, y la `EXTRA` se registra
    - **THEN** el motivo `PAYMENT_ON_CLOSED_ORDER` sigue
    ```
  - tasks.md:29 (1.3), en el paréntesis de OL, sumar «Another refund leaves the case open». tasks.md:121 (6.1), en el paréntesis de «A refund can be corrected or removed», sumar «Removed refund with the case open» y «Only refund was a pair».
  - Se eligió esta forma y no la del informe 01 («o es una `UNUSED` quitada mientras el pedido tenga el motivo») porque además excluye las `PAIRS` (informe 09) en la misma frase.

#### R2-02 Un `REJECTED` con su devolución quitada le dice a la clienta «No se te cobró nada»
- **Severidad:** Mayor. Los tres informes lo dieron como Menor. Sube porque la spec se contradice a sí misma (un MUST NOT y un escenario piden lo contrario para el mismo pedido) y el resultado es un texto falso a la clienta, el mismo día de publicar.
- **Viene de:** OR-21 y OR-03 (la revisión de los pedidos de antes que manda quitar los ya devueltos).
- **Informes:** 04 (n.º 3), 06 (n.º 1), 07 (n.º 2).
- **Dónde:** specs/shop-checkout/spec.md:48-50 («Rejected order») y :118; design.md:350, :387 y :407; specs/web-checkout/spec.md:6.
- **Qué falla:** el plan manda quitar, con «Ya devuelto antes del cambio», la `UNUSED` de los rechazados con pago que ya se devolvieron (design.md:387, :407). La vista pública no lleva las `VOID` (web-checkout:6), así que ese pedido llega con `refunds` vacía. La tienda usa entonces el texto de hoy de `REJECTED`: «No se te cobró nada…». Es falso: pagó y se le devolvió. SC:118 dice «MUST NOT … decir que no se le cobró si hubo un pago», y el escenario «Rejected order» (SC:48-50) pide ese texto para un `REJECTED` sin devoluciones. Un `CANCELLED` en el mismo caso no miente: su texto es «Si quieres, arma un pedido nuevo…». Hay un matiz: si se quitó porque «el pago era de otro pedido», «No se te cobró nada» es verdad. La tienda no puede distinguir los dos.
- **Prueba:** `apps/shop/src/lib/order-status.ts:40-43` (`REJECTED.next` = «No se te cobró nada. Mira el catálogo y arma tu pedido con otros pares.»); design.md:350 «Las `VOID` no llegan»; Risks (design.md:400) nombra solo al cancelado.
- **Arreglo:** pide una decisión: lo que ve la clienta. Ver «Decisiones», D-1. Sea cual sea la opción, el escenario «Rejected order» (SC:48-50) y SC:118 tienen que quedar de acuerdo; el texto exacto de cada opción está allí.

#### R2-03 «Se cerró el pedido equivocado» manda descontar el par justo cuando el pedido nuevo lo necesita
- **Severidad:** Mayor.
- **Viene de:** OR-04: la fila entró al aplicar la ronda 1 (`review/ronda-1/comprobacion.md`, «OR-04: la fila de D9»).
- **Informes:** 04 (n.º 1).
- **Dónde:** design.md:375 (D9).
- **Qué falla:** la fila dice «Se quita la devolución con una nota, se descuentan en Inventario los pares que volvieron y se hace un pedido nuevo con el mismo pago». El pedido pagado ya vendió su par (stock −1). Si al cerrarlo se marcó «Vuelve a la venta», el cierre lo devolvió (+1). El pedido nuevo lo aparta y lo vende otra vez (−1): el stock cuadra. Si además se descuenta a mano, queda un par de menos y, si se descuenta antes del pedido nuevo, el pedido nuevo no puede apartar un par que está en el showroom. Si al cerrar no se marcó, pasa lo contrario: hay que sumar 1 para que el pedido nuevo pueda apartarlo. Quitar una `RETURN` no cambia el stock (design.md:199), así que la instrucción no sale de ninguna regla del plan.
- **Prueba:** design.md:375; design.md:199 «Quitar una devolución no descuenta el stock»; design.md:128 y `order-return.ts` (el cierre publica `order.returned` con los pares marcados). No comprobé el código de inventario; el razonamiento sale del texto del plan.
- **Arreglo:** design.md:375, la celda «Qué pasa» pasa a: «Se quita la devolución con una nota y se hace un pedido nuevo con el mismo pago. En Inventario, el par tiene que quedar una vez: si al cerrar se marcó «Vuelve a la venta», no se toca, porque el pedido nuevo lo aparta; si no se marcó, se suma ahí antes de hacer el pedido nuevo.»

#### R2-04 Las hojas de devolución no se cierran con un 409, y un fallo de «Corregir» no se ve en ninguna parte
- **Severidad:** Mayor.
- **Viene de:** OR-16 (arreglo nuevo).
- **Informes:** 05 (n.º 1).
- **Dónde:** design.md:306 y :309; tasks.md:120 (6.1) y :128 (6.3); AO «A refund is registered from the page» («Already registered», «Corrected meanwhile») y «A refund can be corrected or removed» («Already given back»).
- **Qué falla:** D7 pide que un 409 cierre la ventana y lo diga la página. Hoy eso lo hace `useCloseOnConflict`, que solo llama a `done()`, y `done()` solo cierra el `ask` de `OrderPage` (las ventanas de pago, cancelar y cerrar). Las hojas de registrar y quitar las monta `RefundSection`, que recibe solo `onRegister`, `onReopen` y `onVoid`: no sabe si fue un 409, un 422 o la red. Atención toca «Ya devolví», el Gerente ya la había registrado, y la hoja sigue abierta con el aviso detrás. Además `PageFailure` pinta solo los scopes `page`, `step` y `pay`: «Corregir» y el «Deshacer» no tienen ventana, y un fallo de red o un 422 en `at` con scope `refund` no se muestra.
- **Prueba:** `apps/admin/src/components/pedidos/OrderPage.tsx:117` (`['page', 'step', 'pay']`), `:142-146` (`useCloseOnConflict` solo llama a `done`), `:162-165` (`done` solo toca `ask`); `useOrderActions.ts:249-256` (`conflictScope`, que el cierre usa para decir el 409 en la página).
- **Arreglo:**
  - design.md:306 pasa a: «- `RefundSection` recibe `onRegister`, `onReopen`, `onVoid` y `failure`. Las tres funciones devuelven `'saved' | 'conflict' | 'failed'`. Con `'conflict'` la hoja se cierra, porque la llamada lleva `conflictScope: 'page'`, como el cierre; con `'failed'` sigue abierta con el error y lo escrito. Monta las hojas de registrar y de quitar solo cuando se abren. Un fallo de «Corregir» o del «Deshacer» se dice dentro del bloque.»
  - tasks.md:121 (6.1), en «Comprueba», sumar: «`RefundSection.test.tsx`: un fallo de «Corregir» se ve en el bloque.» tasks.md:129 (6.3), sumar: «Un 409 cierra la hoja y el texto sale en la página.»

#### R2-05 `explain` no tiene con qué elegir cada fila de la tabla de 409, y seis filas no tienen prueba
- **Severidad:** Mayor.
- **Viene de:** OR-16.
- **Informes:** 05 (n.º 2).
- **Dónde:** design.md:309-323; tasks.md:120 (6.1), :128 (6.3), :132 (6.4).
- **Qué falla:** D7 dice que `explain` elige el texto por `ApiError.code` y por el estado de la devolución releída. Pero `conflictText(scope, order)` recibe solo el scope, y `Call` no lleva la acción ni el `no` de la devolución. Con un solo scope `refund`, «Registrar» y «Quitar» no se distinguen, y con `ORDER_REFUND_CONFLICT` y la devolución `DONE` una fila dice «ya estaba registrada…» y la otra «primero toca «Corregir»». «Volver un paso» usa el scope `step`, y `stepConflict` no mira el código. La fila «Anotar, 200 con la devolución `VOID`» no es un error: `perform` la da por buena y cierra la hoja con el aviso de éxito. Seis filas (3, 5, 6, 7, 9 y 10) no tienen escenario en AO ni prueba nombrada en una tarea.
- **Prueba:** `useOrderActions.ts:217-228` (`CONFLICTS` por scope y `conflictText(scope, order)`), `:249-256` (`Call` sin acción ni `no`), `:280-291` (`explain` no pasa `thrown.code`), `:196-201` (`stepConflict`).
- **Arreglo:**
  - design.md:309 pasa a: «- Un 409 cierra la ventana, trae el pedido de nuevo y lo explica en la página. `Scope` suma `refund`. `Call` suma `refund: { action: 'open' | 'done' | 'reopen' | 'void'; no: number }`, y `explain` pasa `thrown.code` a `conflictText`, que elige la fila de la tabla por `action`, el código y el estado de esa `no` en el pedido releído (`freshReader`). En «Volver un paso», `stepConflict` da su fila con `ORDER_REFUND_CONFLICT`. En «Anotar», un 200 cuya devolución `no` llega `VOID` no se da por bueno: la hoja se cierra y la página dice la fila de «Anotar, 200».»
  - tasks.md:120 (6.1), en «Comprueba», sumar: «`useOrderActions.test.ts`, un caso por cada fila de la tabla de 409 de D7, con su acción, su código y el estado releído.»

#### R2-06 La lista no deja pasar el grupo `refund`, y ninguna prueba de la API lo pide
- **Severidad:** Mayor. Construido como dice 3.4, «Por devolver» recibe 422 y no abre. No es Bloqueante porque no pierde dinero ni datos y la prueba de navegador de 6.7 lo descubriría en 9.1.
- **Viene de:** OR-13 y OR-37 (arreglo nuevo).
- **Informes:** 03 (n.º 2), 08 (n.º 2).
- **Dónde:** tasks.md:81-83 (3.4) y :55 (2.5); tasks.md:98-99 (3.8).
- **Qué falla:** `list-orders.use-case.ts` fija `GROUPS` en cuatro grupos y responde 422 «El grupo no existe» a cualquier otro. 3.4 pide `refundsDue`, `refundDue` y `serverNow`, pero no sumar `refund`. DK «Refund group» solo se prueba en 2.5, contra el lector. Quien hace 3.4 deja `GET /orders?group=refund` en 422.
- **Prueba:** `services/api/src/orders/application/use-cases/list-orders.use-case.ts:29` (`GROUPS = ['awaiting', 'attention', 'paid', 'all']`) y `:77`.
- **Arreglo:**
  - tasks.md:82, cambiar «`use-cases/list-orders.use-case.ts` (`refundsDue`, `refundDue` y `serverNow`)» por «`use-cases/list-orders.use-case.ts` (`GROUPS` suma `refund`; `refundsDue`, `refundDue` y `serverNow`)».
  - tasks.md:83, al principio de «Comprueba», sumar «DK «Staff list orders by group» («Refund group» y «Unknown group») en el caso de uso;».
  - tasks.md:99 (3.8), cambiar «la lista trae `refundsDue`, `refundDue` y `serverNow`» por «la lista trae `refundsDue`, `refundDue` y `serverNow`, y `?group=refund` responde 200 con el pedido más viejo primero».
  - Se eligió el arreglo del informe 08 porque además prueba la ruta en 3.8.

#### R2-07 Cancelar con nombre: siete archivos llaman a cancelar sin `by`, y nada prueba que llegue la persona
- **Severidad:** Mayor.
- **Viene de:** OR-25 y OR-27.
- **Informes:** 03 (n.º 1, primera parte), 08 (n.º 3).
- **Dónde:** tasks.md:85-87 (3.5) y :10; design.md:167.
- **Qué falla:** 3.5 suma `by` a `CancelOrderCommand` y nombra «sus `.spec.ts`», pero el spec de `cancel-order.use-case.ts` se llama `cancel-get-order.use-case.spec.ts`, y hay seis llamadores más en `test/`. El plan no dice si `by` es obligatorio. Si es opcional, esos llamadores siguen sin `by`, la `UNUSED` queda con `opened_by` nulo y el `CHECK` lo deja pasar (`opened_by IS NOT NULL OR kind = 'UNUSED'`, design.md:222): el escenario «Cancelled after a late payment» («a nombre de quien lo canceló») solo se prueba en el dominio (1.4) y nada lo vería. Si es obligatorio, esos archivos no compilan.
- **Prueba:** `services/api/test/support/orders.ts:55`; `test/orders/order-flow.e2e-spec.ts:98` y `:118`; `order-preclose.e2e-spec.ts:67`; `order-cancel-held.e2e-spec.ts:224`; `order-reconcile-first.e2e-spec.ts:31`; `src/orders/application/use-cases/cancel-get-order.use-case.spec.ts:51` y `:114`. `order-results-whitelist.spec.ts:69` ya está en 3.5. No comprobado: si `check:full` revisa los tipos de `test/` (el informe 03 dice que `tsc` lo haría; `tsconfig.build.json` excluye `test` y `*spec.ts`, y el lint es `oxlint --type-aware`).
- **Arreglo:**
  - design.md:167 pasa a: «- `orders.controller.ts` pasa a `CancelOrderUseCase` quién cancela. `CancelOrderCommand.by` es obligatorio.»
  - tasks.md (3.5a, ver R2-23): «Modifica `use-cases/cancel-order.use-case.ts`, `dtos/order.dtos.ts` (`CancelOrderCommand.by`, obligatorio), `use-cases/cancel-get-order.use-case.spec.ts`, `test/support/orders.ts`, `test/orders/order-flow.e2e-spec.ts`, `order-preclose.e2e-spec.ts`, `order-cancel-held.e2e-spec.ts` y `order-reconcile-first.e2e-spec.ts` (pasan `by`). Comprueba: OR «A payment on a closed order is due back» («Cancelled after a late payment») en `cancel-get-order.use-case.spec.ts`: la `UNUSED` queda a nombre de `by`.»
  - tasks.md:95 (3.7), en «Comprueba», sumar: «la `UNUSED` de un pedido cancelado por la ruta queda a nombre de quien llamó».
  - tasks.md:10, cambiar «`cancel-order.use-case.ts`, de 1.4 a 3.5» por «`cancel-order.use-case.ts`, de 1.4 a 3.5a».

#### R2-08 El contrato del agente no siembra nada: la prueba de `refunds` prohibido no puede fallar
- **Severidad:** Mayor.
- **Viene de:** OR-31 y OR-25.
- **Informes:** 03 (n.º 1, segunda parte), 08 (n.º 1).
- **Dónde:** tasks.md:86 (3.5); OR «Refund notes never leave the staff routes» («Public answers and events»).
- **Qué falla:** 3.5 dice que `order-lookup.contract.ts` «siembra un pedido con una devolución `DUE` y otra `DONE`». El contrato no siembra: recibe un `OrderHarness` con el mundo ya armado. En Postgres lo arma `seedAgentCatalog` desde `lookups.e2e-spec.ts`, y ninguno de los dos está en 3.5. El pedido `A-0001` está apartado y no puede tener devoluciones; el pagado es `A-0002`, de `OTHER`, y `privacyCases` hoy solo consulta a `OWNER`. Quien siga 3.5 solo cambia `FORBIDDEN_KEYS`, y el escenario «la consulta del agente no trae `refunds`» no se prueba contra un pedido con devoluciones.
- **Prueba:** `services/api/src/agent/testing/order-lookup.contract.ts:8-14` (`OrderHarness`), `:16-20` (`FORBIDDEN_KEYS`), `:65-67` (`list(OWNER.phone)` es solo `['A-0001']`), `:157-170` (`privacyCases` lee `A-0001` y la lista de `OWNER`); `test/agent/fixtures/seed-agent-catalog.ts:62-84` (siembra con los casos de uso; `A-0002` es el `PAID`); `test/agent/lookups.e2e-spec.ts:44-66`.
- **Arreglo:** tasks.md (3.5b, ver R2-23), cambiar «y `src/agent/testing/order-lookup.contract.ts` (las claves prohibidas de D4; el contrato del agente siembra un pedido con una devolución `DUE` y otra `DONE`)» por «`src/agent/testing/order-lookup.contract.ts` (las claves prohibidas de D4; `privacyCases` lee también `find('A-0002', OTHER.phone)` y `list(OTHER.phone)`) y `test/agent/lookups.e2e-spec.ts` (después de `seedAgentCatalog`, siembra en `A-0002` una devolución `EXTRA` `DUE` y otra `EXTRA` `DONE` con `insertRefund` de `test/orders/orders-sql.ts`)». Son `EXTRA` y no `PAIRS` para no cambiar las líneas que esperan los otros casos del contrato. Se eligió sembrar en `lookups.e2e-spec.ts` y no en `seed-agent-catalog.ts` (propuesta del informe 03) porque esa siembra la usan también otras pruebas del agente.

#### R2-09 «Volver a…»: la regla no dice «después de la entrega», y ninguna tarea nombra el archivo que lo oculta
- **Severidad:** Mayor. Los informes lo dieron como Menor. Sube porque quien lee solo la descripción de AO oculta «Volver a…» también en un pedido en camino con un par apartado antes, y ahí la propia ventana del cierre le pide tocar «Volver a Listo» (AO:36).
- **Viene de:** OR-11 (la frase entró al copiar el requisito) y OR-25 (el archivo).
- **Informes:** 05 (n.º 6, primera parte), 08 (n.º 6, tercera parte), 09 (n.º 2).
- **Dónde:** specs/admin-orders/spec.md:109; tasks.md:114 (5.1) y :132 (6.4); design.md:286.
- **Qué falla:** AO:109 dice «sin un par devuelto», sin cuándo. OD:36-38 dice que un pedido con un par apartado antes de la entrega vuelve «como cualquier otro», y AO:135-137 y 6.4 lo limitan a un entregado con un par devuelto después. Además, el botón sale de `backAction` en `lib/delivery-steps.ts`, con un `StepSubject` que no sabe de devoluciones, y ni ese archivo ni su prueba están en 6.4. 5.1 toca `delivery-steps.ts` solo para los `kind` del historial.
- **Prueba:** admin-orders/spec.md:109; order-delivery/spec.md:36-38; `apps/admin/src/lib/delivery-steps.ts:42-51` (`StepSubject`), `:55-66` (`subjectOfOrder`), `:77` (`subjectOfItem`, el tablero, que nunca tiene un entregado), `:169-174` (`backAction`).
- **Arreglo:**
  - admin-orders/spec.md:109, cambiar «De «Listo» a «Entregado», sin un par devuelto, MUST ofrecer volver un paso, que nombra adónde:» por «De «Listo» a «Entregado», sin un par devuelto tras la entrega, MUST ofrecer volver un paso:». La descripción queda en 492 caracteres.
  - design.md:286, cambiar «`lib/delivery-steps.ts` suma los cuatro `kind` del historial.» por «`lib/delivery-steps.ts` suma los cuatro `kind` del historial, y `StepSubject` suma `afterDelivery?: boolean`: `subjectOfOrder` lo pone si hay una `PAIRS` viva con `afterDelivery`, el tablero no lo pone, y `backAction` devuelve null con él.»
  - tasks.md:114 (5.1), cambiar «`src/lib/delivery-steps.ts` (los cuatro `kind`)» por «`src/lib/delivery-steps.ts` (los cuatro `kind` y `afterDelivery` en `StepSubject`, D7)». En «Comprueba», sumar: «`backAction` es null en un entregado con una `PAIRS` viva de después de la entrega, y no lo es con una de antes».
  - Va en 5.1 y no en 6.4 (propuesta del informe 08) porque 5.1 ya modifica ese archivo y su prueba. Es opcional para no romper `subjectOfItem`.

### Menores

#### R2-10 «Lo devuelve en dos partes»: registrar primero deja a la clienta leyendo «Gracias» y saca el pedido de «Por devolver»
- **Severidad:** Menor.
- **Viene de:** OR-20.
- **Informes:** 04 (n.º 2).
- **Dónde:** design.md:40 y :370; specs/admin-orders/spec.md:212; specs/order-refunds/spec.md:130-132.
- **Qué falla:** el plan manda registrar lo enviado y después anotar el resto. Entre los dos pasos no hay ninguna `DUE`: la página de la clienta dice «Te devolvimos Bs 150,00…» y «Gracias por tu confianza…», `isFinalOrder` es verdadero y la conexión se cierra (design.md:350, :353). El pedido sale de «Por devolver» hasta que alguien se acuerde del resto. Invertir el orden lo evita sin código.
- **Prueba:** design.md:350 («El cierre … va solo si no queda ninguna `DUE`»), :353; specs/shop-checkout/spec.md:76.
- **Arreglo:**
  - design.md:40, cambiar «Si se devuelve en dos partes, se registra lo enviado con una nota y el resto se anota como «Otro motivo».» por «Si se devuelve en dos partes, primero se anota el resto como «Otro motivo» y después se registra lo enviado, con una nota.»
  - design.md:370, la celda pasa a: «Primero se anota el resto como «Otro motivo» y después se registra lo enviado, con una nota».
  - admin-orders/spec.md:212, el texto pasa a: «¿Hubo rebaja en el chat? Pon solo lo que ella pagó y explícalo en la nota. ¿Lo devuelves en dos partes? Primero anota el resto con «Anotar dinero por devolver» y después registra lo que enviaste.»
  - order-refunds/spec.md:131, el WHEN pasa a: «Atención abre `EXTRA` de 13000 con «Resto de la devolución 1» y después registra 15000 de la devolución 1, de 28000, con la nota «Primera parte»». El THEN no cambia.

#### R2-11 La hoja «Anotar» no tiene texto para un pedido ya entregado
- **Severidad:** Menor.
- **Viene de:** no visto antes (OR-18 lo rozó).
- **Informes:** 05 (n.º 3), 06 (n.º 2).
- **Dónde:** design.md:271-273 (boceto) y :299-301; specs/admin-orders/spec.md:223 y :241-243.
- **Qué falla:** el único resumen previsto es «Hay que devolverle Bs 200,00 a Ana. El pedido sale con 1 par.». En un pedido `DELIVERED`, que el plan deja apartar (AO «Returned after delivery»), el pedido ya salió y la frase es falsa. Si a un entregado ya no le quedan pares, la hoja muestra «Otro motivo» sin ninguna frase. 6.4 pide los textos tal cual.
- **Prueba:** design.md:299-301 y los escenarios de AO: ninguno nombra `DELIVERED` en el texto de la hoja.
- **Arreglo:**
  - design.md, después de :301, sumar: «- En un pedido entregado, el resumen dice «Hay que devolverle Bs 200,00 a Ana. Ya recibió el pedido: no cambia de paso.». Si ya no le quedan pares, muestra «Otro motivo» como título y dice «Aquí solo se anota dinero por otro motivo.»».
  - admin-orders/spec.md:243, el THEN pasa a: «la ventana dijo «Hay que devolverle Bs 200,00 a Ana. Ya recibió el pedido: no cambia de paso.», el pedido sigue «Entregado», «Volver a…» ya no se ofrece, y el par dice «Devuelto» y si volvió a Inventario».
  - Se eligió el texto del informe 05 porque cubre también el entregado sin pares; el del informe 06 deja la segunda frase vacía.

#### R2-12 El `CHECK` de las notas obligatorias deja pasar un nulo
- **Severidad:** Menor.
- **Viene de:** OR-29.
- **Informes:** 02.
- **Dónde:** design.md:221, :224-225 y :227; specs/order-refunds/spec.md:24.
- **Qué falla:** D6 pide los datos obligatorios con `IS NOT NULL` y las notas obligatorias solo con `length(btrim(…)) > 0`. Con una nota nula, `length(btrim(NULL)) > 0` da `NULL` y el `CHECK` lo deja pasar: una `VOID` sin `void_note`, una `DONE` con menos y sin `done_note`, o una `EXTRA` sin `note`. El escenario prueba solo la nota en blanco, así que 2.2 sale verde con el hueco. El dominio lo impide antes; es la red de la base la que falla.
- **Prueba:** design.md:227; en SQL, un `CHECK` que da `NULL` no rechaza la fila.
- **Arreglo:**
  - design.md:227, cambiar «y cada nota obligatoria, con `length(btrim(…)) > 0`.» por «y cada nota obligatoria, con `IS NOT NULL AND length(btrim(…)) > 0`; en `extra`, `kind <> 'EXTRA' OR (note IS NOT NULL AND length(btrim(note)) > 0)`.»
  - order-refunds/spec.md:24, cambiar «una `VOID` con la nota en blanco» por «una `VOID` con la nota en blanco o nula; una `EXTRA` sin nota».

#### R2-13 D8 no dice qué va en `next` ni en qué orden salen los textos
- **Severidad:** Menor.
- **Viene de:** OR-22.
- **Informes:** 07 (n.º 1).
- **Dónde:** design.md:339-350.
- **Qué falla:** `orderStatusText` devuelve `{ title, next, extra }`, pero D8 no dice qué vale `next` en `RETURNED`, `CANCELLED` y `REJECTED` con una `DONE`. `OrderStatusBlock` pinta `next` antes que `extra`. Si «Si quieres…» o «Gracias…» queda en `next`, como hoy, sale antes de «Te devolvimos…» y rompe el orden de los escenarios de SC. Si `next` queda vacío, sale un `<p>` vacío.
- **Prueba:** `apps/shop/src/components/OrderStatusBlock.astro:35` (pinta `<p class="text-muted">{text.next}</p>` siempre); `apps/shop/src/lib/order-status.ts:44-47` (`CANCELLED.next`).
- **Arreglo:** design.md, después de :350, sumar: «- En `RETURNED`, `CANCELLED` y `REJECTED` con alguna `DONE`, `next` es `''` y todo va en `extra`: primero cada «Te devolvimos…» y al final el texto de la `DUE` o el cierre. Con solo una `DUE`, `next` es el texto de la `DUE` y `extra` queda vacía. En los demás `PAID`, `next` es el de su paso. `OrderStatusBlock` no pinta `next` si está vacío.»

#### R2-14 El aviso del cierre no tiene texto, y 6.5 no nombra los dos textos que cambian
- **Severidad:** Menor.
- **Viene de:** arreglo nuevo.
- **Informes:** 05 (n.º 5).
- **Dónde:** specs/admin-orders/spec.md:28 y :34-36; tasks.md:136 (6.5).
- **Qué falla:** AO:28 pide «avisar que el dinero queda en «Por devolver» y que el cierre no se puede deshacer», sin texto. Hoy `WARNING` dice «El dinero se resuelve a mano…», que contradice la spec. `ON_THE_ROAD` dice «vuelve el pedido a Listo», y este cambio lo pasa a «toca «Volver a Listo»» (AO:36; en `dispatch-board` era el texto de hoy). 6.5 solo dice «el aviso».
- **Prueba:** `apps/admin/src/components/pedidos/ReturnDialog.tsx:16-19`; `openspec/changes/dispatch-board/specs/admin-orders/spec.md:266`.
- **Arreglo:**
  - admin-orders/spec.md, en «A paid order is closed from the page», escenario nuevo después de «Close with the pair back on sale»:
    ```
    #### Scenario: Money warning
    - **WHEN** Atención abre la ventana del cierre
    - **THEN** dice «El dinero queda en «Por devolver» hasta que alguien lo registre. Esto no se puede deshacer.»
    ```
  - tasks.md:136 (6.5), cambiar «(el texto del dinero, el aviso y solo los pares que quedan)» por «(`moneyText` y `MONEY_HINT`, `WARNING`, `ON_THE_ROAD` y solo los pares que quedan)». En «Comprueba», cambiar el `grep` por `grep -rn "a su favor\|otra compra\|resuelve a mano" src`.

#### R2-15 «No se pudo guardar…» se escribe distinto en D7 y en el código
- **Severidad:** Menor.
- **Viene de:** arreglo nuevo.
- **Informes:** 05 (n.º 4).
- **Dónde:** design.md:310.
- **Qué falla:** D7 pide «No se pudo guardar. Revisa tu conexión y toca otra vez.». El panel ya usa `NETWORK`, «No se pudo guardar. Revisa la conexión», en todo fallo de red. Ninguna tarea cambia `NETWORK`: quedan dos textos para lo mismo, o se rompen pruebas que ya existen.
- **Prueba:** `apps/admin/src/components/pedidos/useOrderActions.ts:42`.
- **Arreglo:** design.md:310, cambiar «y sin conexión, «No se pudo guardar. Revisa tu conexión y toca otra vez.».» por «y sin conexión, el `NETWORK` de hoy («No se pudo guardar. Revisa la conexión»).». Se eligió no cambiar el código: es el texto que ya usa toda la página.

#### R2-16 Dos filas de la tabla de 409 dicen algo falso
- **Severidad:** Menor.
- **Viene de:** OR-16.
- **Informes:** 06 (n.º 3).
- **Dónde:** design.md:315 y :318.
- **Qué falla:** la fila «Quitar un par» dice «El pedido ya salió sin ese par», pero el mismo 409 sale con el pedido cerrado con devolución, que no salió. Su nombre se lee como «sacar el par», al revés del glosario. La fila «Registrar o quitar … `DUE`» dice «Tu registro se guardó…» también para una quita.
- **Prueba:** design.md:315, :318; specs/order-refunds/spec.md:238 (una `PAIRS` de antes de la entrega solo se quita en `PENDING` o `PREPARED`).
- **Arreglo:** en la tabla de design.md:312-323:
  - La fila de :315 pasa a «| Registrar | `ORDER_REFUND_CONFLICT`, y quedó `DUE` | «Tu registro se guardó y alguien lo corrigió después. Mira cómo quedó antes de hacerlo otra vez.» |» y se suma debajo «| Quitar | `ORDER_REFUND_CONFLICT`, y quedó `DUE` | «Ya la habías quitado y alguien la corrigió después. Mira cómo quedó antes de hacerlo otra vez.» |».
  - La fila de :318 pasa a «| Quitar la devolución de un par | `ORDER_TRANSITION_CONFLICT` | «Ese pedido ya no puede recibir el par: hay que devolver su dinero.» |».
  - El texto de AO «Corrected meanwhile» no cambia. Se eligió sumar una fila y no cambiar «Tu registro» por «Lo que hiciste» (propuesta del informe 06) para no tocar ese escenario.

#### R2-17 El 422 de `amountCents` dice «lo que se debe» también al abrir «Otro motivo»
- **Severidad:** Menor.
- **Viene de:** OR-27.
- **Informes:** 06 (n.º 4).
- **Dónde:** tasks.md:69 (3.1); 3.2 lo reutiliza en :73.
- **Qué falla:** al abrir una `EXTRA` no se debe nada todavía; el tope es Bs 20.000,00 (design.md:98). Quien escribe Bs 25.000 lee un tope que no puede ubicar.
- **Prueba:** tasks.md:69; specs/order-refunds/spec.md:112 («de 1 a 2.000.000 centavos»).
- **Arreglo:** tasks.md:69, cambiar «`amountCents`, «Escribe un monto entre Bs 0,01 y lo que se debe.»» por «`amountCents`, al registrar, «Escribe un monto entre Bs 0,01 y lo que se debe.», y al abrir, «Escribe un monto entre Bs 0,01 y Bs 20.000,00.»».

#### R2-18 El historial de una corrección no dice qué monto ni qué nota lleva
- **Severidad:** Menor. El informe 10 lo dio como Mayor; solo cambia un texto del historial.
- **Viene de:** OR-27 y OR-09.
- **Informes:** 10 (n.º 2, la parte de `REFUND_BACK`; la de `since` se descarta).
- **Dónde:** design.md:99 y :182-184; tasks.md:21.
- **Qué falla:** `detail` es `<código> <centavos>: <nota>`. En `REFUND_BACK` el código es «el medio que se borra, o `VOID`», pero no dice qué centavos (`returnedCents` o `amountCents`) ni qué nota (`doneNote`, `voidNote` o la de la devolución). `refundDetail` no tiene firma, y 1.1 la prueba.
- **Prueba:** design.md:184; design.md:99 («`addRefund(change, data, by, now)` y `refundDetail`»).
- **Arreglo:**
  - design.md:184, después de «o `VOID`.», sumar: «En `REFUND_BACK`, los centavos y la nota son los que se borran: `returnedCents` y `doneNote` si estaba `DONE`, y `amountCents` y `voidNote` si estaba `VOID`. En `REFUND_DUE`, `amountCents` y `note`; en `REFUND_DONE`, `returnedCents` y `doneNote`; en `REFUND_VOID`, `amountCents` y `voidNote`.»
  - design.md:99, cambiar «y `refundDetail`» por «y `refundDetail(code, cents, note)`».

#### R2-19 La hoja de anotar fija una `key` que la ruta de abrir no recibe
- **Severidad:** Menor. El informe 10 lo dio como Mayor. Baja porque nada falla: los cuerpos usan `z.object` sin `strict`, así que una `key` de más se ignora, y el reintento de abrir se resuelve con `no`.
- **Viene de:** OR-01.
- **Informes:** 10 (n.º 1).
- **Dónde:** design.md:157 frente a :305; tasks.md:132 (6.4).
- **Qué falla:** D4 define el cuerpo de abrir sin `key`. D7 dice que «cada ventana fija al abrirse su `key`», y 6.4 pide «la llamada de abrir, con el `no` y la `key`». Quien construye no sabe si la ruta de abrir usa la `key`.
- **Prueba:** design.md:157, :305; tasks.md:132; `services/api/src/orders/infrastructure/http/orders.dto.ts:49-67` (`z.object` sin `strict`).
- **Arreglo:**
  - design.md:305, cambiar «Cada ventana fija al abrirse su `key` (`crypto.randomUUID()`) y, la de anotar, su `no`:» por «Las hojas de registrar y de quitar fijan al abrirse su `key` (`crypto.randomUUID()`), y la de anotar, su `no`:». Al final del punto, sumar: «La ruta de abrir no lleva `key`.»
  - tasks.md:132, cambiar «(la llamada de abrir, con el `no` y la `key` fijados al abrir la hoja)» por «(la llamada de abrir, con el `no` fijado al abrir la hoja)».

#### R2-20 Un pedido que no existe con un `:no` mal formado puede dar dos 404 distintos
- **Severidad:** Menor.
- **Viene de:** OR-08 y OR-09.
- **Informes:** 03 (n.º 3).
- **Dónde:** design.md:165.
- **Qué falla:** D4 no dice qué gana si el id no existe y `:no` no es válido. `POST /orders/<uuid inexistente>/refunds/0/done` daría `ORDER_REFUND_NOT_FOUND` o `ORDER_NOT_FOUND` según dónde se mire `:no`. OL «Unknown order id» pide `ORDER_NOT_FOUND`.
- **Prueba:** design.md:165; `step-back-delivery.use-case.ts:53-71` (la forma del id se mira antes de `modify` y los campos dentro, después de leer el pedido).
- **Arreglo:** design.md:165, al final del punto, sumar: «El pedido se busca primero: con un id que no existe, siempre `ORDER_NOT_FOUND`, sea cual sea `:no`.»

#### R2-21 El escenario «Delivered order» de `live-order` queda sin precisar
- **Severidad:** Menor.
- **Viene de:** arreglo nuevo.
- **Informes:** 07 (n.º 3).
- **Dónde:** `openspec/changes/live-order/specs/shop-checkout/spec.md:172-182`; specs/shop-checkout/spec.md:53.
- **Qué falla:** el requisito de `live-order` dice «En un estado final MUST NOT mostrar ninguno de los dos», y este cambio redefine el estado final sin contradecirlo. Pero su escenario «Delivered order» dice «WHEN el pedido está entregado, THEN no aparece ninguno de los dos textos», y un entregado con una `DUE` sigue en vivo y sí muestra uno. Un entregado sin devolución sigue pasando, así que ninguna prueba falla hoy; el escenario queda falso en un caso.
- **Prueba:** `apps/shop/src/scripts/order-live.ts:127-130` (solo calla si `isFinal`); design.md:353.
- **Arreglo:** en specs/shop-checkout/spec.md, dentro de «MODIFIED Requirements», copiar entero el requisito «The order page says whether it is up to date» de `live-order` (descripción de 370 caracteres, sin cambios, y su escenario «Connection lost and back»), con el escenario «Delivered order» así: «WHEN el pedido está entregado y sin dinero por devolver / THEN no aparece ninguno de los dos textos». tasks.md:155 (7.2), en «Comprueba», sumar SC «The order page says whether it is up to date» («Delivered order»).

#### R2-22 El escenario de privacidad pone las tres frases en «Qué guardamos»
- **Severidad:** Menor.
- **Viene de:** OR-23.
- **Informes:** 07 (n.º 4).
- **Dónde:** specs/shop-account-pages/spec.md:10; tasks.md:158 (7.3).
- **Qué falla:** el THEN dice que lee «en «Qué guardamos»» las tres cosas. 7.3 pone la viñeta en «Qué guardamos» y las otras dos frases en el plazo de la cuenta y en el enlace del pedido. Una prueba escrita desde el escenario no las encuentra en esa sección.
- **Prueba:** tasks.md:158. No comprobé `privacidad.astro:61-125` (lo cita el informe 07).
- **Arreglo:** shop-account-pages/spec.md:10, el THEN pasa a: «lee en «Qué guardamos» qué se guarda de una devolución; en el plazo de la cuenta, que una cuenta con dinero por devolver no se borra; y donde dice qué ve quien tiene el enlace, que muestra cuánto se devolvió y cuándo».

#### R2-23 Tres tareas pasan de dos horas
- **Severidad:** Menor. El informe 08 lo dio como Mayor. Baja porque una tarea grande no hace fallar el cambio ni obliga a adivinar; es la regla de `openspec/config.yaml:67`, que igual hay que cumplir.
- **Viene de:** OR-26.
- **Informes:** 08 (n.º 4).
- **Dónde:** tasks.md:31-33 (1.4), :53-55 (2.5) y :85-87 (3.5).
- **Qué falla:** 1.4 toca unos 12 archivos (cinco de dominio, sus specs y los llamadores de `testing/`). 2.5, unos 13 (puerto, dos lectores SQL, dos dobles, dos contratos, dos specs, dos e2e y `dispatch-sql.ts`). 3.5 tenía 14 y con R2-07 y R2-08 llega a 22.
- **Prueba:** las listas de archivos de cada tarea.
- **Arreglo:** partir sin renumerar las demás, cada mitad con su «Comprueba»:
  - 1.4a: `order-return.ts` y `order-confirm.ts`, con sus specs y `confirm-payment.use-case.spec.ts` (OR «Closing with a return leaves the money due», OL «Confirming the payment in other states», OD «A paid order that cannot be delivered is closed with a return» y «Returned pairs go back to stock once»). 1.4b: `order-cancel.ts`, `order-delivery-back.ts` y `cancel` en `order.entity.ts`, con sus specs, `src/orders/testing/` y `place-order.use-case.spec.ts` (OR «A payment on a closed order is due back», OD «A step goes back one at a time»).
  - 2.5a: la lista (puerto, `sql-order-desk.reader.ts`, su doble, su contrato, `order-desk.reader.spec.ts` y su e2e; los escenarios DK). 2.5b: el tablero (`sql-dispatch-board.reader.ts`, su doble, su contrato, `dispatch-board.reader.spec.ts`, su e2e y `seedBoardOrder`; DB «The board shows only the pairs that leave»).
  - 3.5a: cancelar con nombre (texto de R2-07). 3.5b: lo que ve la clienta (`public-order.dtos.ts`, `web-order.dtos.ts`, `public-order.ts`, `get-public-order.use-case.ts`, `place-web-order.use-case.ts`, `order-results-whitelist.spec.ts` y el contrato del agente de R2-08; WC y OR «Refund notes never leave the staff routes»).
  - tasks.md:10, cambiar «`cancel-order.use-case.ts`, de 1.4 a 3.5» por «`cancel-order.use-case.ts`, de 1.4b a 3.5a».

#### R2-24 Tareas: una capa que no existe, un roto sin anunciar, un archivo sin cambio y tres pruebas que no existen
- **Severidad:** Menor.
- **Viene de:** OR-37 y OR-25.
- **Informes:** 08 (n.º 5 y n.º 6, primeras dos partes), 05 (n.º 6, segunda parte).
- **Dónde:** tasks.md:10, :49, :53, :57, :61, :82 y :124.
- **Qué falla:**
  - 2.4 dice `[orders: testing]`, y 2.5, 2.6 y 2.7 suman `testing`. `testing` no es una capa; OR-37 lo corrigió en 3.6 y 3.7.
  - La lista de rotos de :10 no tiene `step-back-delivery.use-case.ts`: su `apply` devuelve `'DONE' | 'SAME' | DeliveryRefusal`, y 1.4 suma `REFUND_CONFLICT` a `StepBackResult`. Queda roto de 1.4 a 3.1, y por la regla de :14 quien lo vea se detiene.
  - 3.4 manda modificar `get-order-history.use-case.ts`, que no cambia: ya deja leer a Atención un pedido no `PAID`. El límite «solo `PAID`» es del panel (design.md:13, :307).
  - 6.2 pide «sus pruebas» de `OrderSummary`, `RestockNote` y `OrderHistory`, que no tienen archivo de prueba.
- **Prueba:** `openspec/config.yaml:69`; `services/api/src/orders/application/use-cases/step-back-delivery.use-case.ts:62-71`; `src/orders/domain/entities/order-delivery-back.ts:5`; `get-order-history.use-case.ts:21-26`; en `apps/admin/src/components/pedidos/` no hay `OrderSummary.test.tsx`, `RestockNote.test.tsx` ni `OrderHistory.test.tsx`.
- **Arreglo:**
  - tasks.md:49, `[orders: testing]` pasa a `[orders: infrastructure]`. En :53, :57 y :61, quitar `testing` de la etiqueta.
  - tasks.md:10, después de «`cancel-order.use-case.ts`, de 1.4b a 3.5a;» (R2-23), sumar «`step-back-delivery.use-case.ts`, de 1.4b a 3.1;».
  - tasks.md:82, cambiar «y `use-cases/get-order-history.use-case.ts`, con sus `.spec.ts`.» por «con sus `.spec.ts`. `get-order-history.use-case.ts` no cambia: su `.spec.ts` prueba el historial de un pedido `CANCELLED` con devolución.»
  - tasks.md:124 (6.2), cambiar «con sus pruebas» por «y crea `OrderSummary.test.tsx`, `RestockNote.test.tsx` y `OrderHistory.test.tsx`».

#### R2-25 Pares de textos que no coinciden
- **Severidad:** Menor.
- **Viene de:** arreglo nuevo.
- **Informes:** 06 (n.º 5; dos de sus seis puntos se descartan y uno va en R2-01).
- **Dónde:** specs/admin-orders/spec.md:196 y :282; tasks.md:69; design.md:292.
- **Qué falla:**
  - El error de `method` es «Elige cómo lo devolviste» en AO:196 y «Elige cómo lo devolviste.» en 3.1.
  - El de `note` es «Escribe por qué» en AO:282 y «Escribe por qué, en 300 letras o menos.» en 3.1.
  - En el bloque, una `PAIRS` dice «1 de 2 · Mocasín 37 café» (design.md:292), y en la hoja la casilla dice «Mocasín 37 café, 1 de 2» con otro sentido (el par n.º 1). En el bloque significa «un par de dos».
- **Prueba:** las líneas citadas.
- **Arreglo:**
  - admin-orders/spec.md:196, «Elige cómo lo devolviste» pasa a «Elige cómo lo devolviste.».
  - admin-orders/spec.md:282, «Escribe por qué» pasa a «Escribe por qué, en 300 letras o menos.».
  - design.md:292, «1 de 2 · Mocasín 37 café» pasa a «Mocasín 37 café, 1 par de 2».

#### R2-26 Glosario: «apartar», «estado» y `RETURNED`
- **Severidad:** Menor.
- **Viene de:** OR-36.
- **Informes:** 06 (n.º 6), 10 (n.º 5).
- **Dónde:** design.md:27, :31 y :291.
- **Qué falla:**
  - El glosario dice que apartar un par es sacarlo del pedido, pero el bloque dice «Pagó un pedido que no se pudo apartar» (design.md:291), que es reservar, el sentido de la tienda.
  - «Estado» es `status` del pedido según :31, y el mismo documento llama «estado» al `status` de la devolución (:38, D1).
  - `RETURNED` es un paso, no un estado (el cierre deja el pedido `PAID`), pero :7 y la tabla de D8 lo ponen junto a estados como `CANCELLED`.
- **Prueba:** `services/api/src/orders/domain/value-objects/order-values.ts:29-30` («`RETURNED` es el cierre con devolución: un paso final, no un estado del pedido»); `order-return.ts:56`.
- **Arreglo:**
  - design.md:31 pasa a: «- **Paso** es `deliveryStatus`; **estado** es el `status` del pedido o de la devolución, según de cuál se hable. `RETURNED` es un paso: un pedido cerrado con devolución sigue `PAID`.»
  - design.md:27, al final, sumar: «**Registrar** una devolución es pasarla a `DONE`; **anotar dinero por devolver** es abrirla.»
  - design.md:291, «Pagó un pedido que no se pudo apartar» pasa a «Pagó un pedido rechazado».
  - No se cambian «ahora no se puede apartar un par» (design.md:320, AO:235): ahí «apartar» ya tiene el sentido del glosario.

#### R2-27 «Rechazar con pago» se escribe como una acción que no existe
- **Severidad:** Menor.
- **Viene de:** no visto antes.
- **Informes:** 10 (n.º 4).
- **Dónde:** design.md:39 y :70 (diagrama de D1).
- **Qué falla:** dicen que la `UNUSED` nace «al cancelar o rechazar con pago». Un pedido con pago nunca pasa a `REJECTED`: la conciliación lo manda a `EXPIRED`. Un `REJECTED` con pago solo existe porque alguien confirmó un pago después (D2, `confirmClosed`). Quien construye puede buscar un camino de rechazo que abra una `UNUSED`, y chocaría con «Un pedido vencido con pago no abre una».
- **Prueba:** `services/api/src/orders/domain/entities/order-reconcile.ts:178-182` (`rejectedRule`: con pago, `toExpired`); OR «A payment on a closed order is due back», que nombra solo cancelar y confirmar. proposal.md:18 ya lo dice bien («cuando un pedido cancelado o rechazado tiene un pago anotado»).
- **Arreglo:**
  - design.md:39, cambiar «Nacen solas al cerrar y al cancelar o rechazar con pago.» por «Nacen solas al cerrar, al cancelar con pago y al confirmar un pago en un pedido cancelado o rechazado.»
  - design.md:70, cambiar «cancelar o rechazar con pago   UNUSED» por «pago en un cancelado o rechazado   UNUSED».

## Descartados

| Informe | Qué decía | Por qué se descarta | Prueba |
|---|---|---|---|
| 09, «Lo que comprobé» | `order-lifecycle:44`, `design.md:133` y los escenarios de `order-refunds` coinciden en cuándo se limpia el caso | No coinciden. El diseño limpia al registrar o quitar cualquier devolución; la spec, solo la `UNUSED`. Se separan con una `UNUSED` `VOID`, el caso abierto por `confirmClosed` y una `EXTRA` viva que se registra. Gana el informe 01 (R2-01) | design.md:133 «Al registrar o quitar, si el motivo es…»; order-lifecycle/spec.md:44 «al registrar o quitar la devolución `UNUSED` del pedido» |
| 10, n.º 2, parte de `since` | El plan no dice qué devolución marca `refundDue.since` | Lo dice la spec: «`since`, la hora en que se abrió la más antigua», con el escenario «Row with money due» (23000 desde las 10:00). La mitad de `REFUND_BACK` vale (R2-18) | specs/order-desk/spec.md:46 y :48-50 |
| 06, n.º 5, dos puntos | «Dinero devuelto» en proposal.md:17 contra «Devuelto» del panel; AO «Dispatch opens Orders» no nombra «Anotar dinero por devolver» | El primero es el nombre del estado, igual que en la spec (OR:17 «dinero devuelto»), no un texto del panel. El segundo no es una contradicción: el requisito lo prohíbe y el escenario «Dispatch reads a refund» ya lo prueba | proposal.md:17; order-refunds/spec.md:17; admin-orders/spec.md:17 y :25 |

También se corrige una afirmación del informe 03 sin descartar su hallazgo: dice que `tsc` revisa `test/` y que `check:full` fallaría sin `by`. No está probado (`tsconfig.build.json` excluye `test` y `*spec.ts`; el lint es `oxlint --type-aware`). R2-07 se sostiene por otra falla: la `UNUSED` sin persona que nada prueba.

## Decisiones

### D-1. Un pedido rechazado con su devolución quitada: qué lee la clienta (R2-02)

Hoy un `REJECTED` sin devoluciones vivas dice «No se te cobró nada». Para la mayoría de los rechazados (sin pago) es verdad y tranquiliza. Para uno con pago ya devuelto antes del cambio es falso. Para uno cuyo pago resultó ser de otro pedido, es verdad. La tienda no los distingue.

- **A. Registrar, no quitar, los rechazados de antes que ya se devolvieron.** Migration Plan, paso 3, y D9 (última fila) dicen: «los rechazados ya devueltos se registran, con la nota «Devuelto antes del cambio, el <fecha>»; los cancelados se quitan». La clienta lee «Te devolvimos Bs X el <día del registro>»: el monto es cierto y la fecha es la del registro, no la real. Sin código. Si alguien después quita uno de esos por error, el texto falso vuelve.
- **B. Cambiar el texto de `REJECTED` para que no afirme lo que la tienda no sabe.** `next` pasa a «Mira el catálogo y arma tu pedido con otros pares. Si llegaste a pagar, escríbenos por WhatsApp con tu código.». Es verdad en todos los casos y no toca la API. Se pierde «No se te cobró nada», que tranquiliza a la mayoría. Cambian el escenario «Rejected order» (SC:48-50) y `order-status.ts`, en 7.1.
- **C. La vista pública dice si alguna devolución se quitó.** `PublicOrderView` suma `voided: boolean`; un `REJECTED` con `voided` verdadero y sin devoluciones vivas usa el texto de la opción B, y sin él, el de hoy. La descripción de WC queda en 477 caracteres («…con `status`, `cents` y `at`, y `voided`.»); hay que sumar `voided` a la lista del escenario «Allowed keys only», a 3.5b, 3.6, 7.1 y a la prueba de claves. Tampoco distingue el pago de otro pedido: ese también leería el texto de B, que sigue siendo verdad. Y `voided` se acerca a «datos del pago», que WC prohíbe.

**Recomiendo A**: los rechazados con pago de antes son muy pocos (solo nacen al confirmar un pago sobre un rechazado), no toca código ni la vista pública, y deja «No se te cobró nada» donde es verdad. Con A, sumar a Risks: «[Un rechazado con pago cuya devolución se quita dice «No se te cobró nada»] → Solo se quita si el pago no era de ella; los ya devueltos se registran.» y acotar SC:48-50 a «`REJECTED` y no tiene devoluciones vivas».

## Estado de OR-01 a OR-38

«A medias» quiere decir que queda un R2 que viene de ese hallazgo o de su arreglo, aunque algún revisor lo haya confirmado.

| OR | Estado | Quién lo miró | Lo que queda |
|---|---|---|---|
| OR-01 | A medias | 01, 10 | R2-19 (la `key` de la hoja de anotar). Lo demás de la `key` funciona en los cinco recorridos del informe 01 |
| OR-02 | A medias | 01, 04 | R2-01 (el caso que vuelve con la `VOID`) |
| OR-03 | A medias | 02, 04 | R2-02 (los rechazados de antes que se quitan) |
| OR-04 | A medias | 04 | R2-03 (la fila «Se cerró el pedido equivocado», que entró al aplicarlo) |
| OR-05 | Confirmado | 04 | — |
| OR-06 | Confirmado | 03, 07 | — |
| OR-07 | Confirmado | 03 | — |
| OR-08 | Confirmado | 01, 03 | — |
| OR-09 | A medias | 03, 10 | R2-20, R2-18 |
| OR-10 | Confirmado | 03, 09 | — |
| OR-11 | A medias | 09 | R2-09 («sin un par devuelto») |
| OR-12 | Confirmado | 09 | El cambio de R2-09 deja AO:109 en 492 caracteres |
| OR-13 | A medias | 02, 09 | R2-06 (el grupo `refund` en el caso de uso) |
| OR-14 | Confirmado | 02 | — |
| OR-15 | Confirmado | 05, 08 | — |
| OR-16 | A medias | 05, 06 | R2-04, R2-05, R2-16 |
| OR-17 | A medias | 05 | R2-01 (la `PAIRS` quitada con «Corregir») |
| OR-18 | Confirmado | 05 | El texto del entregado es nuevo: R2-11 |
| OR-19 | Confirmado | 05 | — |
| OR-20 | A medias | 04, 06 | R2-10 (el orden de «dos partes») |
| OR-21 | A medias | 06, 07 | R2-02 |
| OR-22 | A medias | 07 | R2-13 |
| OR-23 | A medias | 06, 07 | R2-22 |
| OR-24 | Confirmado | 06 | — |
| OR-25 | A medias | 03, 08 | R2-07, R2-08, R2-09, R2-24 |
| OR-26 | A medias | 08 | R2-23 |
| OR-27 | A medias | 08, 10 | R2-17, R2-18 |
| OR-28 | Confirmado | 07, 09 | — |
| OR-29 | A medias | 02 | R2-12 |
| OR-30 | Confirmado | 03 | La clave más larga mide unos 59 caracteres, no 55; cabe en 64 |
| OR-31 | A medias | 03 | R2-08 |
| OR-32 | Confirmado | 05, 09 | — |
| OR-33 | Confirmado | 03, 05 | — |
| OR-34 | Confirmado | 04 | — |
| OR-35 | Confirmado | 04, 07 | — |
| OR-36 | A medias | 06, 10 | R2-26 |
| OR-37 | A medias | 08 | R2-24 |
| OR-38 | Confirmado | 05, 06 | — |

**Confirmados (18):** OR-05, 06, 07, 08, 10, 12, 14, 15, 18, 19, 24, 28, 30, 32, 33, 34, 35 y 38. **A medias (20):** OR-01, 02, 03, 04, 09, 11, 13, 16, 17, 20, 21, 22, 23, 25, 26, 27, 29, 31, 36 y 37.

## Trazabilidad de los 38 en bruto

| Informe | Hallazgo | Destino |
|---|---|---|
| 01 | 1 `UNUSED` quitada sin «Corregir» | R2-01 |
| 01 | 2 D2:133 contra OL:44 | R2-01 |
| 02 | 1 `CHECK` con nota nula | R2-12 |
| 03 | 1 Llamadores de cancelar y siembra del agente | R2-07 y R2-08 |
| 03 | 2 `GROUPS` sin `refund` | R2-06 |
| 03 | 3 Dos 404 | R2-20 |
| 04 | 1 «Pedido equivocado» y el stock | R2-03 |
| 04 | 2 Dos partes | R2-10 |
| 04 | 3 `REJECTED` y «No se te cobró nada» | R2-02 |
| 05 | 1 Hojas con 409 | R2-04 |
| 05 | 2 `explain` sin con qué elegir | R2-05 |
| 05 | 3 Hoja «Anotar» en un entregado | R2-11 |
| 05 | 4 `NETWORK` | R2-15 |
| 05 | 5 Aviso del cierre | R2-14 |
| 05 | 6 Archivos sin nombrar | R2-09 y R2-24 |
| 06 | 1 `REJECTED` | R2-02 |
| 06 | 2 «Sale con 1 par» | R2-11 |
| 06 | 3 Filas de 409 | R2-16 |
| 06 | 4 422 de `amountCents` | R2-17 |
| 06 | 5 Pares de textos | R2-25, R2-01 y Descartados |
| 06 | 6 Glosario | R2-26 |
| 07 | 1 `next` y `extra` | R2-13 |
| 07 | 2 `REJECTED` | R2-02 |
| 07 | 3 «Delivered order» de `live-order` | R2-21 |
| 07 | 4 Escenario de privacidad | R2-22 |
| 08 | 1 Contrato del agente | R2-08 |
| 08 | 2 Grupo `refund` | R2-06 |
| 08 | 3 Cancelar con nombre | R2-07 |
| 08 | 4 Tareas de más de 2 h | R2-23 |
| 08 | 5 `[orders: testing]` | R2-24 |
| 08 | 6 Tres detalles | R2-24 y R2-09 |
| 09 | 1 «Corregir» en una `PAIRS` quitada | R2-01 |
| 09 | 2 «Sin un par devuelto» | R2-09 |
| 10 | 1 `key` al abrir | R2-19 |
| 10 | 2 `since` y `REFUND_BACK` | R2-18 y Descartados |
| 10 | 3 «Motivo» con tres sentidos | R2-01 |
| 10 | 4 «Rechazar con pago» | R2-27 |
| 10 | 5 `RETURNED` es un paso | R2-26 |

## Lo que no se comprobó

- No se corrió nada: ni pruebas, ni `tsc`, ni lint, ni Docker, ni `openspec validate`.
- Si `check:full` revisa los tipos de `test/` (R2-07). `oxlint --type-aware` puede o no reportar un campo obligatorio que falta.
- El código del inventario (`order.returned`, el descuento al vender y la reserva del pedido nuevo) para R2-03: el razonamiento sale del texto del plan.
- `apps/shop/src/pages/privacidad.astro` (R2-22) y `test/agent/fixtures/fixture-tools.ts` (el doble en memoria del agente, R2-08): los citan los informes y no los abrí.
- `ExtendOrderDispatch.ts:40-53`, que el informe 02 da como ejemplo de `IS NOT NULL` en un `CHECK`: no lo abrí; R2-12 se sostiene por la regla de SQL.
- La firma de `insertRefund` de `test/orders/orders-sql.ts`: la crea la tarea 2.4 y todavía no existe.
- Los largos de 492 y 455 caracteres se midieron sobre el texto de hoy con el cambio aplicado; el de 477 de la opción C de D-1 también. El escenario nuevo de R2-21 copia una descripción de 370 caracteres sin cambios.
