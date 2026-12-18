INFORME: 07-tienda-y-privacidad
LEÍDO: review/ronda-2/instrucciones.md; proposal.md; design.md (entero); tasks.md 120-179; specs shop-checkout, web-checkout, shop-account-pages, data-retention; ronda-1 consolidated (OR-06, 21, 22, 23, 28, 35) y comprobacion; código de apps/shop/src: lib/order-status.ts, lib/orders.ts, components/OrderStatusBlock.astro, components/PayCta.astro, pages/pedido/[id].astro, pages/pedido/[id]/vivo.ts, pages/cuenta/pedidos.astro, pages/privacidad.astro, scripts/order-live.ts, test/api-stub.ts, lib/format.ts, lib/order-message.ts, privacy.test.ts (grep); services/api visible-state.ts; live-order y dispatch-board shop-checkout specs (para comparar).
CONFIRMADOS: OR-21, OR-23, OR-28, OR-35, OR-06 (parte tienda)
A MEDIAS: OR-22 — D8 da las firmas y los tipos, pero no dice qué queda en `next` ni dónde va cada texto cuando hay devolución (hallazgo 1).
VEREDICTO: La tienda se puede construir como dice el plan, sin romper «Mis pedidos» ni el corte del refresco en vivo; quedan cuatro huecos menores de texto y de spec, ninguno bloqueante.

Resumen de lo comprobado (no son hallazgos):
- Tabla de lo que dice la página. `RETURNED` sin devoluciones vivas: «No hay dinero por devolver…» (D8:351, escenario «Nothing to give back»). `RETURNED` con DUE: texto de la DUE, no final. `RETURNED` con DONE: «Te devolvimos…» y «Gracias…», final. `RETURNED` con DONE y DUE: «Te devolvimos…» y luego el texto de la DUE, sin «Gracias…». `CANCELLED` y `REJECTED`: con DUE, su título y el texto de la DUE en lugar del de hoy; con DONE, «Te devolvimos…» y «Si quieres, arma un pedido nuevo…»; con las dos, igual que `RETURNED`; sin devoluciones, el texto de hoy. Los demás `PAID`: su texto con DUE, DONE o ambas, y la DUE siempre al final (D8:350). Todas quitadas no llegan (web-checkout:6), así que se leen como ninguna. Ninguna combinación se queda sin texto, ni hay dos textos que choquen, ni hay uno falso, salvo el caso del hallazgo 2. Cada escenario de `specs/shop-checkout/spec.md` coincide con D8 en el texto.
- `orderStatusText(..., refunds = [])` e `isFinalOrder(..., refunds = [])` son compatibles con `pages/cuenta/pedidos.astro:62`. Esa página llama con tres argumentos y lee solo `.title`, que no cambia. `PublicOrder.refunds?` es opcional, así que el doble de «Mis pedidos» (`accountOrders`) sigue valiendo.
- El refresco en vivo corta justo donde dice la spec. `order-live.ts:63-66` cierra solo cuando `data-final` es `true`, y `swapBlocks` (:151-162) copia `data-final` y el contenido de `data-live="status"`, donde irán los `<p>` extra. `visibleState` (D3:151) suma las devoluciones, y eso dispara la lectura en 5 s. `visible-state.ts:6` hoy no las lleva: queda para la tarea de la API.
- Restos de «Mis pedidos»: `grep` de `customer-order-history`, «COH» y «Devolución en curso» fuera de `review/` no da nada. «Dinero devuelto» sale una sola vez, en `proposal.md:17`, como nombre del estado. El panel dice «Devuelto» (`admin-orders/spec.md:165`), pero eso es solo un nombre distinto, no un resto.
- Los textos de 7.3 calzan con `privacidad.astro`. La frase actual del plazo está en `:72-73` («…y no tienes un pedido en curso, la borramos»). La del enlace está en `:121-122` («…qué se pidió y en qué estado está, sin nombre…»). Los dos cambios son un añadido directo. El «ni dinero por devolver» concuerda con `data-retention/spec.md:6`. La viñeta nueva concuerda con `specs/shop-account-pages/spec.md:6`.
- `grep "a tu favor"` en `apps/shop` encuentra solo `order-status.ts:103` y su prueba `order-status.test.ts:131`. Ambos están en 7.1.

### [MENOR] D8 no dice qué queda en `next` ni en qué orden salen los textos
- Viene de: OR-22 (a medias)
- Dónde: design.md:339-350; specs/shop-checkout/spec.md:122-130 y :146; OrderStatusBlock.astro:31-35 (hoy pinta título, `next` y después los extra).
- Qué falla: D8 dice que `orderStatusText` devuelve `{ title, next, extra }`. No dice qué vale `next` en `RETURNED`, `CANCELLED` y `REJECTED` cuando hay DONE. Las specs fijan el orden «Cancelado», «Te devolvimos…», «Si quieres…», y «Pedido con devolución», «Te devolvimos…», «Gracias…». Si «Si quieres…» o «Gracias…» queda en `next` (como el «Si quieres…» de `CANCELLED` hoy, `order-status.ts:44-47`), el bloque lo pinta antes de «Te devolvimos…» y rompe el orden. Si `next` queda en `''`, el bloque pinta un `<p>` vacío con su separación. Quien construya 7.1 tiene que adivinar y escribe la prueba a su gusto.
- Prueba: `OrderStatusBlock.astro:35` pinta `<p class="text-muted">{text.next}</p>` siempre; `order-status.ts:101-104` y `:44-47` traen `next` fijo.
- Arreglo: en D8, tras la tabla: «Con una DONE, en `RETURNED`, `CANCELLED` y `REJECTED`, `next` es `''` y todo va en `extra`: primero cada «Te devolvimos…» y al final el cierre o el texto de la DUE. Con solo una DUE, `next` es el texto de la DUE y `extra` queda vacía. En los demás `PAID`, `next` es el de su paso. `OrderStatusBlock` no pinta el `<p>` de `next` si está vacío.»

### [MENOR] Un `REJECTED` con el pago ya devuelto y la devolución quitada dice «No se te cobró nada»
- Viene de: arreglo nuevo (choca con OR-21 y D9)
- Dónde: design.md:387 y :407 (limpieza de los de antes: se quitan con «Ya devuelto antes del cambio»); specs/shop-checkout/spec.md:48-50 y :118; order-status.ts:40-43.
- Qué falla: la spec exige que la página no diga que no se cobró si hubo un pago. Pero la `VOID` no llega a la tienda. Una clienta con un `REJECTED` que pagó y ya recibió su dinero antes del cambio queda así tras la limpieza que pide el plan (devolución quitada). Entonces lee «No se te cobró nada» (`refunds` vacía). Es la misma frase falsa que el plan quería quitar. El riesgo de D8/Risks (:400) nombra solo al «cancelado».
- Prueba: `design.md:387`; `order-status.ts:42`; web-checkout:6 («sin las `VOID`»).
- Arreglo: en Risks, sumar «[Un rechazado con pago ya devuelto antes del cambio y su devolución quitada dice «No se te cobró nada»] → Se acepta: solo afecta a los de antes, y ya decía eso.» También acotar el escenario «Rejected order» (`shop-checkout:48`) a «y no tiene devoluciones, ni quitadas». Si no, cambiar el texto de `REJECTED` a algo que no afirme lo que la tienda no sabe.

### [MENOR] El escenario «Delivered order» de `live-order` queda contradicho
- Viene de: arreglo nuevo (choca con el escenario de `live-order`, que se archiva antes)
- Dónde: openspec/changes/live-order/specs/shop-checkout/spec.md:173 y :179-181; specs/shop-checkout/spec.md:53 (refrescar hasta «sin dinero por devolver»).
- Qué falla: `live-order` dice «WHEN el pedido está entregado, THEN no aparece ninguno de los dos textos» («Esta página se actualiza sola» y «Sin conexión…»). Con este cambio, un pedido entregado con una DUE (un par devuelto después de la entrega) sigue en vivo y sí muestra uno de los dos. Un probador que corra el escenario viejo falla. Este cambio no modifica ese requisito.
- Prueba: `order-live.ts:127-130` (solo no dice nada si `isFinal`) y D8:353.
- Arreglo: sumar a `specs/shop-checkout/spec.md` el requisito «The order page says whether it is up to date» en MODIFIED, con «En un estado final» ya definido como el de este cambio, y el escenario «Delivered order» con «WHEN el pedido está entregado y sin dinero por devolver».

### [MENOR] El escenario de privacidad dice que las tres cosas se leen en «Qué guardamos»
- Viene de: OR-23
- Dónde: specs/shop-account-pages/spec.md:10-11; tasks.md:158.
- Qué falla: el THEN dice «lee en «Qué guardamos» qué se guarda…, que una cuenta con dinero por devolver no se borra y que el enlace del pedido muestra lo devuelto». La tarea 7.3 pone la viñeta en «Qué guardamos» pero las otras dos frases en «Cuánto tiempo guardamos tus datos» (`privacidad.astro:72`) y en «Los pedidos que recuerda tu navegador» (`:121`). Una prueba escrita desde el escenario, como el estilo de `privacy.test.ts`, no encuentra esas dos frases en esa sección.
- Prueba: `privacidad.astro:61-88` y `:106-125`; tasks.md:158.
- Arreglo: THEN: «lee en «Qué guardamos» qué se guarda de una devolución; en el plazo de la cuenta, que una cuenta con dinero por devolver no se borra; y, donde dice qué ve quien tiene el enlace, que muestra cuánto se devolvió y cuándo».
