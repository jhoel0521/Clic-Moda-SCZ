# Resolución de la ronda 2

Los 27 hallazgos están corregidos en el plan: 0 bloqueantes, 0 mayores y 0 menores abiertos. No se tocó código ni se corrió ninguna prueba.

Se comprobó con scripts, no a ojo:

- `medir.cjs`: sin problemas de forma, y ninguna descripción pasa de 500 caracteres. Las que cambiaron: AO «A delivery step is marked from the order page», 492; AO «A refund can be corrected or removed», 455; SC «The order page says where her money is», 382; SC «The order page says whether it is up to date», 370, copiada sin cambios de `live-order`.
- `cobertura.cjs`: 47 requisitos, 225 escenarios y 39 tareas, 0 requisitos sin tarea. Los 13 «NO EXISTE» son etiquetas en español entre «», como «Por devolver» o la nota «Ya devuelto antes del cambio», y no escenarios.
- `openspec validate order-refunds --strict`: válido, con tres avisos INFO de «Archive would refuse this delta». Los dos de siempre son por `dispatch-board`. El tercero es por `live-order`, que tampoco está archivado: es el requisito que se copió por R2-21.
- No quedan «1.4a», «2.5a», «3.5a», «1.4b», «2.5b», «3.5b», «[orders: testing]», «, testing]», «se descuentan en Inventario los pares que volvieron», «Revisa tu conexión y toca otra vez», «rechazar con pago», «de 1.4 a 3.5», «no se pudo apartar», «El pedido ya salió sin ese par», «1 de 2 ·» ni «Ya devuelto el», fuera de `review/`.

| Hallazgo | Dónde quedó |
|---|---|
| R2-01 | `design.md`: D1 (fila `VOID`), D2 («El caso de atención»), D7 (la quitada que sigue en el bloque) y D9 (la fila de la `UNUSED` quitada, partida en dos). AO «A refund can be corrected or removed»: descripción y dos escenarios nuevos. OL «Attention and expire reasons are cleared»: un escenario nuevo. Tareas 1.3 y 6.1 |
| R2-02 | Decisión D-1, opción A: `design.md` D9 (última fila), Risks y «Migration Plan» (paso 3 y vuelta atrás). SC «The order page explains each state» («Rejected order») y SC «The order page says where her money is». Tareas 8.1 y 9.2 |
| R2-03 | `design.md` D9, «Se cerró el pedido equivocado» |
| R2-04 | `design.md` D7 (`RefundSection` con `failure` y el resultado de cada acción); tareas 6.1 y 6.3 |
| R2-05 | `design.md` D7 (`Call.refund`, `conflictText` con la acción y el código, «Volver un paso» y «Anotar, 200»); tarea 6.1 |
| R2-06 | Tareas 3.4 (`GROUPS` suma `refund`, DK «Refund group» y «Unknown group») y 3.9 (`?group=refund`) |
| R2-07 | `design.md` D4 (`CancelOrderCommand.by` obligatorio); tareas 3.5 (los archivos, uno por uno) y 3.8 |
| R2-08 | Tarea 3.6 (`privacyCases` con `OTHER` y la siembra en `lookups.e2e-spec.ts`) |
| R2-09 | AO «A delivery step is marked from the order page» (descripción); `design.md` D7 (`afterDelivery` en `StepSubject`); tareas 5.1 y 6.4 |
| R2-10 | `design.md` («Lo que se decidió en este plan» y D9); AO «Rebate or two parts»; OR «Rest of a refund sent in two parts» |
| R2-11 | `design.md` D7 (el resumen en un entregado y sin pares); AO «Returned after delivery» |
| R2-12 | `design.md` D6 (`IS NOT NULL` en las notas y en `extra`); OR «The database keeps the rule» |
| R2-13 | `design.md` D8 (`next` y `extra`) |
| R2-14 | AO «A paid order is closed from the page», escenario nuevo «Money warning»; tarea 6.5 |
| R2-15 | `design.md` D7 («Estados»: el `NETWORK` de hoy) |
| R2-16 | `design.md` D7, tabla de 409: «Registrar» y «Quitar» con `DUE` en dos filas, y «Quitar la devolución de un par» |
| R2-17 | Tarea 3.1 (los dos textos de `amountCents`) |
| R2-18 | `design.md` D2 (`refundDetail(code, cents, note)`) y D4 (centavos y nota de cada `kind`) |
| R2-19 | `design.md` D7 (la `key` es solo de registrar y quitar); tarea 6.4 |
| R2-20 | `design.md` D4 (el pedido se busca primero) |
| R2-21 | SC, `## MODIFIED Requirements`: «The order page says whether it is up to date», copiado entero de `live-order`, con «Delivered order» acotado; tarea 7.2 |
| R2-22 | SAP «Refund data in the privacy page» |
| R2-23 | `tasks.md`: 1.4 en 1.4 y 1.5, 2.5 en 2.5 y 2.6, 3.5 en 3.5 y 3.6, numeradas de corrido. «La API compila entera…» con los números nuevos |
| R2-24 | Tareas 2.4 a 2.8 sin `testing`; «La API compila entera…» suma `step-back-delivery.use-case.ts`; 3.4 sin `get-order-history.use-case.ts`; 6.2 crea las tres pruebas |
| R2-25 | AO «Method not chosen» y «Remove without a reason»; `design.md` D7 («Mocasín 37 café, 1 par de 2») |
| R2-26 | `design.md`: «Palabras de este documento» (registrar y anotar; paso y estado; `RETURNED`) y D7 («Pagó un pedido rechazado») |
| R2-27 | `design.md`: «Lo que se decidió en este plan» y el diagrama de D1, con las columnas alineadas otra vez |

## Tareas viejas y nuevas

Eran 36 y quedan 39. Los grupos 4 a 9 no cambian de número.

| Antes | Ahora |
|---|---|
| 1.1 a 1.3 | 1.1 a 1.3 |
| 1.4 (`order-return.ts` y `order-confirm.ts`) | 1.4 |
| 1.4 (`order-cancel.ts`, `order-delivery-back.ts` y `cancel`) | 1.5 |
| 2.1 a 2.4 | 2.1 a 2.4 |
| 2.5 (la lista) | 2.5 |
| 2.5 (el tablero) | 2.6 |
| 2.6 | 2.7 |
| 2.7 | 2.8 |
| 3.1 a 3.4 | 3.1 a 3.4 |
| 3.5 (cancelar con nombre) | 3.5 |
| 3.5 (lo que ve la clienta) | 3.6 |
| 3.6 | 3.7 |
| 3.7 | 3.8 |
| 3.8 | 3.9 |
| 3.9 | 3.10 |

«La API compila entera al cerrar 3.7». Quedan rotos: lo que guarda y lee pedidos, de 1.1 a 2.4; `cancel-order.use-case.ts`, de 1.5 a 3.5; `step-back-delivery.use-case.ts`, de 1.5 a 3.1; `orders.controller.ts`, de 3.5 a 3.7; y `describe-staff-order.use-case.ts`, de 2.7 a 3.3. `design.md` no cita números de tarea.

## Lo que cambió frente al informe

- **R2-01, la fila nueva de D9.** La fila «Se confirma un pago de un cancelado cuya devolución se quitó» ya decía «si no, se quita otra vez, y el caso se cierra». Sumar otra fila la repetía. Se partió en dos: «y de verdad pagó» («Corregir» y registrar) y «y tampoco había nada que devolver» («Corregir» y otra vez «No hay nada que devolver», con el motivo). Las dos nombran también al rechazado.
- **R2-02 y D-1, la vuelta atrás.** «Migration Plan» decía que una `SALE_AFTER_CLOSE` ya devuelta «se quita con «Ya devuelto el <fecha>»». En un rechazado eso vuelve a dar «No se te cobró nada». Ahora sigue la opción A: el rechazado se registra con «Devuelto antes del cambio, el <fecha>» y el cancelado se quita con «Ya devuelto antes del cambio». Las dos notas se escriben igual en D9, en el paso 3 y en la vuelta atrás.
- **D-1 y el `CHECK`.** Una `DONE` exige medio y monto. Por eso el paso 3 y D9 dicen que el rechazado se registra «con el monto y el medio que se usaron»; sin eso no se podría hacer como estaba escrito. El paso 3 suma: «Un rechazado se quita solo si el pago no era de ella».
- **R2-09 y la tarea 6.4.** 6.4 seguía diciendo «en un entregado con un par devuelto», con la misma duda que R2-09 quita. Ahora dice «tras la entrega» y que sale de `backAction`, hecho en 5.1.
- **R2-27, el diagrama.** La etiqueta nueva es más larga: se alinearon otra vez las cuatro filas para que `RETURN`, `UNUSED`, `PAIRS` y `EXTRA` queden en la misma columna.
- **R2-23, la tarea 1.5.** El informe decía que 1.4 suma `REFUND_CONFLICT` a `StepBackResult`, sin decir en qué mitad. Va en 1.5, con `order-delivery-back.ts`, y la tarea dice que `step-back-delivery.use-case.ts` queda roto hasta 3.1. El informe ponía OR «A payment on a closed order is due back» entero en la mitad de cancelar, pero tres de sus escenarios pasan por `order-confirm.ts`, de la otra mitad. Se repartió por archivo: 1.4 prueba «Payment of a rejected order», «Payment confirmed again after the refund» y «Payment confirmed after the refund was removed», y 1.5, «Cancelled after a late payment», «Cancelled without a payment» y «Expired order that can still be revived».
- **R2-23, las etiquetas de 2.5 y 2.6.** 2.5 queda `[orders: domain, infrastructure]` (el puerto y el lector) y 2.6 `[orders: infrastructure]` (el puerto del tablero no cambia). 2.7 queda `[orders: application, infrastructure]` y 2.8 `[privacy: infrastructure]`.
- **R2-07 y R2-23, la línea de rotos.** Las dos daban un texto distinto para `cancel-order.use-case.ts`. Se usó el de R2-23, con los números nuevos: «de 1.5 a 3.5». La tarea 3.5 nombra los archivos uno por uno y dice que `orders-wiring.e2e-spec.ts` no cambia, como pide `comprobacion.md`.
- **R2-14, la tarea 6.5.** Además de «Money warning», «Comprueba» nombra «Close from the road», porque cambia `ON_THE_ROAD`.
- **R2-04 y R2-05 juntos.** Los dos tocan `Call`. Quedan de acuerdo: el `scope` de la llamada es `refund` y elige el texto; `conflictScope: 'page'` dice dónde se muestra el 409, como hace hoy el cierre (`explain` ya usa `call.scope` para el texto y `conflictScope` para el lugar).
- **D-1 y la tarea 8.1.** 8.1 manda escribir en `docs/operacion.md` la revisión de «Por devolver». Ahora dice la regla de la opción A, con las dos notas, para que el documento no vuelva a «quitar los ya devueltos».
- **La revisión del paso 3 en Risks.** El riesgo de «te lo devolvemos» nombra ahora a cancelados y rechazados, porque los dos se revisan en «Por devolver» después de publicar. La tarea 9.2 prueba también los rechazados con pago de antes.

- **Capas.** Las tareas de los grupos 5 a 9 no llevan capa entre corchetes. Es correcto: `openspec/config.yaml` pide la capa solo «En services/api». No se cambió.

## D-1

Opción A, que decidió quien encargó el trabajo. Un rechazado con pago que ya se devolvió antes del cambio se **registra**, con el monto y el medio que se usaron y la nota «Devuelto antes del cambio, el <fecha>». Los cancelados ya devueltos se siguen quitando, con «Ya devuelto antes del cambio». Está en D9 (última fila), en «Migration Plan» (paso 3 y vuelta atrás) y en dos líneas nuevas de Risks: un rechazado cuya devolución se quita dice «No se te cobró nada», y por eso solo se quita si el pago no era de ella; y en esos pedidos de antes la clienta lee la fecha del registro, no la del día en que se le devolvió.

En SC quedan de acuerdo «Rejected order» («`REJECTED` y no tiene devoluciones `DUE` ni `DONE`») y el MUST NOT de «The order page says where her money is» («ni decir que no se le cobró si tiene una devolución `DUE` o `DONE`»).

Queda abierta para el dueño solo si prefiere cambiar el texto de todos los rechazados (opción B).

## Lo que no se comprobó

- Ninguna prueba, `tsc`, lint, `pnpm` ni Docker.
- El código del inventario para R2-03: el razonamiento sale del texto del plan, como en el informe.
- `apps/shop/src/pages/privacidad.astro` (R2-22), `test/agent/fixtures/seed-agent-catalog.ts`, `test/agent/lookups.e2e-spec.ts` y `order-lookup.contract.ts` (R2-08): no se abrieron; el arreglo sigue las citas del informe y de `comprobacion.md`.
- La firma de `insertRefund`: la crea la tarea 2.4 y todavía no existe.
- Sí se abrieron: `useOrderActions.ts` (`NETWORK`, `CONFLICTS`, `Call`, `explain`), `OrderPage.tsx` (`PageFailure`, `useCloseOnConflict`), `delivery-steps.ts` (`StepSubject`, `subjectOfOrder`, `backAction`), `ReturnDialog.tsx` (`WARNING`, `MONEY_HINT`, `ON_THE_ROAD`, `moneyText`), `order-status.ts` (`REJECTED.next`), `OrderStatusBlock.astro`, `list-orders.use-case.ts` (`GROUPS`), `cancel-get-order.use-case.spec.ts` y la carpeta de pruebas de `pedidos/`, sin `OrderSummary.test.tsx`, `RestockNote.test.tsx` ni `OrderHistory.test.tsx`.
