LEÍDO: `proposal.md`, `design.md`, `tasks.md`. Specs: `shop-checkout`, `web-checkout`, `customer-order-history`, `shop-account-pages`, y de `order-refunds` los requisitos de cierre, cancelación, respuestas del personal, notas y migración. Código: `apps/shop/src/lib/order-status.ts`, `lib/orders.ts`, `components/OrderStatusBlock.astro`, `components/PayCta.astro`, `pages/pedido/[id].astro`, `pages/cuenta/pedidos.astro`, `scripts/order-live.ts`, `pages/privacidad.astro`, `lib/account-api.ts`, `lib/format.ts` y `test/api-stub.ts`. API: `visible-state.ts`, `typeorm-orders.repository.ts:180-198`, `live-order.guard.ts`, `live-stream.ts`, `public-orders.controller.ts`, `order-confirm.ts`, `order-reconcile.ts` y `retention-conditions.ts`. No comprobado: no corrí nada. Los largos de requisito son estimados a mano.

VEREDICTO: La lógica de actualizar y dejar de actualizar la página está bien pensada. Pero el texto que sale no está definido en tres puntos (qué monto, qué par, qué tipos), y por eso un implementador tendría que decidir cosas que importan.

### [MAYOR] «Te devolvimos Bs X el d/m» no dice de dónde sale X ni la fecha
- Dónde: `design.md:163`; `specs/web-checkout/spec.md:6,22`; `specs/shop-checkout/spec.md:118`
- Qué falla:
  - La vista pública lleva `cents`, pero la tabla D4 no dice si es `amountCents` (lo que se debía) o `returnedCents` (lo devuelto). D6 tiene las dos columnas.
  - Con una rebaja: se debían 28000, el equipo registra 25000 con nota. Si `cents` toma el monto, la clienta lee «Te devolvimos Bs 280,00» y recibió 250. Es una afirmación falsa sobre dinero.
  - `at` tampoco está definido. Es la hora en que se registró, no la hora del pago. Si se registra después de medianoche, la fecha difiere de la de su banco.
  - El formato `17/12` no está definido. `formatBs` (`lib/format.ts:2-5`) sí da «Bs 280,00».
- Prueba: el escenario `web-checkout/spec.md:22` dice «DONE con 25000» sin decir cuál campo es.
- Arreglo: en D4, agregar «En la vista pública, `cents` de una `DONE` es `returnedCents` y `at` es `doneAt`; de una `DUE`, ambos null. La fecha se escribe con `America/La_Paz`, `day` y `month` de dos dígitos, `dd/mm`».

### [MAYOR] Con un par apartado, la página sigue mostrando todos los pares y el total completo
- Dónde: `design.md:56` (Non-Goals), `design.md:294`; `specs/shop-checkout/spec.md:140-149`
- Qué falla:
  - Pagó dos pares (Bs 480). Atención aparta uno y el pedido va «En camino» con uno.
  - La página sigue listando las dos líneas y «Total: Bs 480,00» (`pedido/[id].astro:85-88`). Debajo dice «Además, tienes una devolución…» sin monto ni par.
  - Ella no sabe que solo llega uno. Cree que el paquete lleva los dos y que la devolución es otra cosa. Cuando llega «Te devolvimos Bs 200,00», la cuenta no le cuadra con el total.
  - «Se habla por el chat» es una propuesta del plan, no una decisión del dueño. Con un cobro y un envío ya hechos, deja a la clienta sin saber qué recibirá.
- Prueba: `lib/orders.ts:6-33` (las líneas públicas no traen unidades apartadas); `design.md:169` (`outUnits` prohibido en lo público).
- Arreglo: elegir una de dos.
  - (a) Línea pública con `outUnits`, y `OrderLines` dice «Va con devolución» en la línea apartada.
  - (b) Cambiar el texto de `PAID` con `DUE` a «Además, tienes una devolución por parte de tu pedido: tu dinero está seguro y te escribimos por WhatsApp para decirte cuál.». Con (b) no se publica ningún dato nuevo.
  - En los dos casos, escribirlo en `shop-checkout` y en la whitelist.

### [MAYOR] D8 no fija los tipos y las firmas; hay archivos fuera de 7.1
- Dónde: `design.md:288`; `tasks.md:126-128`
- Qué falla: el implementador tiene que decidir cada punto de esta lista.
  - `orderStatusText` devuelve `StatusText {title, next}` con un solo `next` (`order-status.ts:14-17,116-125`). D8 dice que devuelve «el texto del paso más las líneas de la devolución». El tipo de retorno no está definido. Tampoco cómo se pinta en `OrderStatusBlock.astro:35`, que hoy muestra un único `<p>`.
  - `isFinalOrder(status, deliveryStatus)` (`order-status.ts:130`) no recibe `refunds`.
  - `OrderStatusBlock` no tiene prop `refunds` (`:9-14`), y `PublicOrder` (`orders.ts:19-33`) tampoco tiene el campo ni dice si es opcional. D8 pide que una API vieja se lea como «ninguna», o sea opcional.
  - «Devolución en curso» y «Dinero devuelto» de «Mis pedidos» no tienen función ni archivo asignado. `cuenta/pedidos.astro:62` solo usa `.title`.
  - No hay texto para las mezclas `DONE`+`VOID`, ni para `DONE`+`DUE` en un `RETURNED` (¿sale «Gracias por tu confianza»?).
  - Faltan en 7.1 `src/test/api-stub.ts:29,41`, `lib/account-api.ts:43`, `lib/orders.test.ts` y `pages/checkout.test.ts`, que construyen `PublicOrder`.
- Prueba: las líneas citadas.
- Arreglo: agregar a D8:
  - `PublicRefund {status:'DUE'|'DONE'; cents:number|null; at:string|null}` y `PublicOrder.refunds?: PublicRefund[]`.
  - `orderStatusText(status, deliveryStatus, deliveryMode, refunds = [])` devuelve `{title, next, extra: string[]}`, con `extra` renderizado como un `<p>` por línea dentro de `data-live="status"`.
  - `isFinalOrder(status, deliveryStatus, refunds = [])`.
  - `refundBadge(refunds): string | null` en `order-status.ts` para «Mis pedidos».
  - Regla de mezcla: se ignoran las `VOID`; con una `DONE` o una `DUE`, `RETURNED` muestra primero cada «Te devolvimos…», luego el texto de la `DUE`, y el «Gracias…» solo si ninguna está `DUE`.
  - Los cuatro archivos de arriba en 7.1.

### [MAYOR] La privacidad queda contradicha y no dice dónde se escribe
- Dónde: `specs/shop-account-pages/spec.md:6`; `privacidad.astro:72-73,121-122`; `design.md:214`
- Qué falla:
  - La página promete «si no usas tu cuenta en N días y no tienes un pedido en curso, la borramos». D6 agrega que una cuenta con una devolución `DUE` no se borra. Un pedido `RETURNED` con dinero por devolver no es «en curso» (`retention-conditions.ts:32` solo mira `RESERVING`, `RESERVED`, `CONFIRMING` y casos). La promesa pública queda falsa.
  - Línea 121: «Quien tiene el enlace… puede ver qué se pidió y en qué estado está». Ahora también ve cuánto se le devolvió y cuándo. El plan no lo dice.
  - La spec no dice en qué sección va el texto. Está entre «Qué guardamos» (`:26-39`) y «Qué queda después de borrar» (`:141`).
  - Tampoco menciona que el registro lleva la nota.
- Prueba: las líneas citadas.
- Arreglo: reemplazar el requisito con tres cambios.
  - Una viñeta nueva en «Qué guardamos»: «Si te devolvemos dinero: cuánto, cuándo, por qué medio y una nota del equipo; queda con el pedido.».
  - En `:72`, «y no tienes un pedido en curso ni dinero por devolver».
  - En `:121`, «…y, si se te devolvió dinero, cuánto y cuándo».

### [MENOR] Los pedidos de antes pasan a «Devolución en curso» en la tienda antes de que el equipo los limpie
- Dónde: `design.md:339-341`; `specs/order-refunds/spec.md:233-238`; `design.md:325`
- Qué falla:
  - La migración deja `DUE` todos los `CANCELLED` o `REJECTED` con pago anotado que ya existen. Muchos ya se devolvieron a mano.
  - Los pasos de `design.md:339-341` publican API, tienda y panel, y el equipo revisa después. Mientras tanto la clienta lee «Tu dinero está seguro y te lo devolvemos… te escribimos por WhatsApp» en un pedido ya pagado, y «Devolución en curso» en su lista.
- Prueba: `design.md:340-341`.
- Arreglo: Migration Plan en este orden: API con migración, panel, el equipo limpia «Por devolver» de los pedidos de antes, y recién la tienda.

### [MENOR] Una corrección no llega a la página que ya terminó
- Dónde: `scripts/order-live.ts:63-66`; `design.md:270,299`; `specs/shop-checkout/spec.md:111-113`
- Qué falla: tras `DONE` la página cierra la conexión y no lee más. Si el equipo registró por error y usa «Corregir», que vuelve a `DUE`, ella sigue viendo «Te devolvimos Bs 280,00 el 17/12» hasta recargar, y puede esperar un dinero que no llegó. Es el mismo caso que «Delivered by mistake» (`:71-73`), que el plan acepta, pero para dinero no está nombrado.
- Prueba: `order-live.ts:127-130,135`.
- Arreglo: agregar a Risks: «Si se corrige una devolución registrada, una página que ya terminó sigue diciendo "Te devolvimos" hasta recargar. Se acepta». Si no se acepta, no cerrar la conexión en `DONE` y dejar que la lectura lenta de 60 s siga.

### [MENOR] Los requisitos están pegados a los 500 caracteres
- Dónde: `specs/shop-checkout/spec.md:53` («The order page refreshes itself»); `specs/web-checkout/spec.md:6`; `specs/customer-order-history/spec.md:6`
- Qué falla: las estimé en unos 495, 485 y 485 caracteres (no comprobado con un contador). Cualquier texto que se agregue por los hallazgos de arriba, como el de `cents` y `at`, supera el máximo.
- Arreglo: pasar los detalles a escenarios y medir con contador antes de aplicar.

Revisé estos puntos y están bien:
- `isFinalOrder` falso con `DUE` mantiene la página en vivo.
- `visibleState` hoy ignora las devoluciones (`visible-state.ts:6`). D3 ya lo cambia para que `modify` avise (`typeorm-orders.repository.ts:189-196`).
- `LiveOrderGuard` no filtra por estado.
- El flujo se reconecta a los 30 minutos (`live-stream.ts:18`).
- `REJECTED` nunca nace con pago (`order-reconcile.ts:178-182` lo manda a `EXPIRED`), así que «no se te cobró nada» es cierto hasta que Atención confirma el pago.
