INFORME: 09-coherencia
LEÍDO: `review/ronda-2/instrucciones.md`; `proposal.md`, `design.md` y `tasks.md` enteros; las 10 specs de `specs/` enteras; los orígenes: `dispatch-board/specs/{order-delivery,order-lifecycle,order-desk,admin-orders,shop-checkout,shop-account-pages}/spec.md`, `openspec/specs/{order-lifecycle,order-desk,admin-orders,web-checkout,data-retention}/spec.md`; `review/ronda-1/resolucion.md` y los hallazgos OR-10 a OR-13, OR-28 y OR-32 de `consolidated_review_report.md`; `order-reconcile.ts` y `order-cancel.ts` en el código.
CONFIRMADOS: OR-10 (parte specs), OR-11, OR-12, OR-13 (parte specs), OR-28, OR-32
A MEDIAS: ninguno
VEREDICTO: Los deltas están bien armados y el plan es coherente entre sus partes; solo hay dos descuidos de redacción en `admin-orders`, ambos menores.

**Lo que comprobé**

- **Deltas MODIFIED.** Los copié contra su origen escenario por escenario.
  - Todos los escenarios de origen siguen en su sitio. Los 13 bloques MODIFIED de las 8 specs que los llevan son copias completas.
  - Lo que cambió, cambió a propósito y el plan lo dice: textos de dinero, «Returned after delivery», «Rejected order», «Closed with a return» y la descripción de «Returned pairs go back to stock once».
  - Cada bloque suma solo escenarios nuevos.
  - Los cuatro que pedía OR-11 están: tres en `admin-orders` y «Returned pairs go back to stock once» en `order-delivery`.
- **Largo de descripciones.** Ninguna pasa de 500 caracteres, lo medí con regex.
  - La más larga es `order-delivery/spec.md:84`, el historial, con 500.
  - Le sigue `order-lifecycle/spec.md:6`, entre 496 y 500.
  - `admin-orders/spec.md:109` mide entre 491 y 495.
- **Capabilities de `proposal.md`.** Son 10 líneas (1 nueva y 9 modificadas) y hay 10 carpetas en `specs/`. No sobra ni falta ninguna, y cada línea describe lo que su delta cambia.
- **Decisiones de «Lo que se decidió en este plan» y filas de D9.** Cada una tiene un requisito o escenario que la sostiene, o es solo operación (el aviso al almacén, pedir otro par, el plazo).
- **Nombres en `tasks.md`.** Todos los requisitos y escenarios que cita existen con ese nombre exacto, y cada requisito del cambio está citado en alguna tarea. Las secciones D1 a D9, «Migration Plan» y «Risks» existen.
- **Contradicciones que busqué y no hallé:**
  - Lo que ve Despacho: lee el bloque en `admin-orders:17-25`, la lista le da `refundDue` y `refundsDue` en null (`order-desk:46`), y las rutas de devolución le dan 403.
  - Vista pública: `web-checkout:6`, `design.md:181` y `shop-checkout:118` dicen lo mismo.
  - Cuándo se limpia el caso de atención: `order-lifecycle:44`, `design.md:133` y los escenarios de `order-refunds` coinciden.
  - Cerrar con pares apartados: `order-refunds:27-40`, `order-delivery:75-81` y `134-136`, y `admin-orders:50-52` coinciden (280 = 480 − 200).
  - Un `REJECTED` con pago solo nace por `confirmClosed` (`order-reconcile.ts:178-182`: un pedido con pago pasa a `EXPIRED`), así que `design.md:130` y el relleno de D6 cubren todos los casos.

### [MENOR] «Corregir» en la última devolución quitada no excluye las de pares
- Viene de: arreglo nuevo (OR-17)
- Dónde: `specs/admin-orders/spec.md:274` y `:300-302`, frente a `design.md:308`
- Qué falla: la spec dice que la última devolución quitada se queda en el bloque con «Corregir». D7 dice «salvo que sea `PAIRS`», porque una `PAIRS` quitada no vuelve (`order-refunds/spec.md:196` y el escenario «Removed pair refund», líneas 214-216). Quien construya solo desde la spec mostrará un «Corregir» que siempre da 409 en un pedido entregado cuya única devolución es una `PAIRS` quitada.
- Prueba: `design.md:308` «Con todas quitadas, el bloque muestra la última: «No había nada que devolver», con su motivo y «Corregir», salvo que sea `PAIRS`.»
- Arreglo: en `admin-orders/spec.md:274`, cambiar «salvo que sea la última que queda» por «salvo que sea la última que queda; esa ofrece «Corregir» si no es de pares». El texto sigue lejos de los 500 caracteres.

### [MENOR] «Sin un par devuelto» deja dudar si «Volver a…» se oculta con un par apartado antes de la entrega
- Viene de: OR-11 (el arreglo introdujo la frase)
- Dónde: `specs/admin-orders/spec.md:109`, frente a `specs/order-delivery/spec.md:36-38` y `tasks.md:132`
- Qué falla: la descripción dice «sin un par devuelto» sin precisar cuándo. En el caso más común de D9 (pagó dos pares y sale uno), un pedido `SENT` o `PREPARED` tiene un par apartado y debe ofrecer «Volver a…». `order-delivery` dice que vuelve «como cualquier otro», y la tarea 6.4 y el escenario de `admin-orders:135-137` lo limitan a un entregado con un par devuelto después de la entrega. Quien lea solo la descripción puede esconder el botón en esos pedidos.
- Prueba: `order-delivery/spec.md:38` «vuelve como cualquier otro y el par apartado sigue en devolución».
- Arreglo: en `admin-orders/spec.md:109`, cambiar «sin un par devuelto» por «sin un par devuelto tras la entrega» y borrar «, que nombra adónde» para que quepa. Hoy mide entre 491 y 495, y así queda en unos 488 a 492.
