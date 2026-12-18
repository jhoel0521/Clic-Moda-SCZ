LEÍDO: `proposal.md`, `design.md`, `tasks.md`, las once specs de `order-refunds`, `review/ronda-1/instrucciones.md` y la norma `feature-spec-standard.md`. Para comparar leí también `dispatch-board/specs/` (`order-delivery`, `order-lifecycle`, `order-desk`, `admin-orders`, `shop-checkout`, `shop-account-pages`, `dispatch-board`) y, en `openspec/specs/`, `order-desk`, `admin-orders`, `web-checkout`, `customer-order-history`, `data-retention` y `order-lifecycle`. Los escenarios de los requisitos MODIFIED se conservan todos. Lo que falla es una contradicción en D9, tres requisitos vigentes de `dispatch-board` que quedan sin modificar, y tres descripciones por encima de 500 caracteres.

VEREDICTO: Sin bloqueantes, pero hay tres hallazgos Mayores de coherencia que conviene arreglar antes de construir.

### [MAYOR] D9 dice que el problema se da por resuelto; la spec dice que sigue abierto
- Dónde: `design.md:305`; `specs/order-refunds/spec.md:99-101`
- Qué falla: la tabla D9 dice «Se aparta el otro, el problema se da por resuelto». El escenario «With an open problem» dice que la devolución se abre y «el problema sigue abierto hasta que alguien lo resuelve». Un pedido de dos pares con `PAIR_MISSING` abierto, al que se le aparta el par que falta, queda bloqueado según la spec. Despacho recibe 409 `DELIVERY_PROBLEM_OPEN` al marcar «Listo» el par que sí sale. Según D9 no ocurriría. D2 no cierra el problema en ningún paso de «Abrir».
- Prueba: la cita exacta de D9 y la de la spec, arriba.
- Arreglo: decidir uno. Si manda la spec, D9 pasa a «Se aparta el otro; el problema sigue abierto hasta que alguien lo marca resuelto». Si se quiere cerrarlo solo, hay que cambiar el escenario y los pasos 4-5 de D2, y anotar «resuelto» en el historial.

### [MAYOR] Tres requisitos vigentes de `dispatch-board/admin-orders` contradicen este cambio y no se modifican
- Dónde: `dispatch-board/specs/admin-orders/spec.md:121`, `:159` y `:213`, frente a `design.md:256`, `:268-269` y `specs/admin-orders/spec.md:138`
- Qué falla:
  - «Each order has its own page» dice «En ventana MUST quedar solo lo que no se deshace: confirmar el pago, cancelar y cerrar con devolución». Este cambio agrega tres ventanas: registrar, abrir y quitar. Registrar sí se deshace con «Corregir».
  - «A delivery step is marked from the order page» dice que desde «Listo» hasta «Entregado» MUST ofrecer volver un paso. Un `DELIVERED` con un par devuelto ya no lo ofrece (`admin-orders/spec.md:138`, `tasks.md:109`).
  - «The page keeps one main action within reach» deja «Cerrar con devolución» «al final». D7 pone «Devolver dinero» al final, encima de «Cerrar con devolución».
  - Con esto, quien construya puede dar por buena la regla vieja y las pruebas heredadas de `dispatch-board` fallan. Hay un caso parecido, menor: «Returned pairs go back to stock once» (`dispatch-board/specs/order-delivery/spec.md:283`) dice que `order.returned` lleva las «unidades» de `restockLines`. D2 (`design.md:118`) cambia a `unitsLeft`.
- Prueba: las citas de las tres líneas vigentes de `dispatch-board/admin-orders` y el texto de D7.
- Arreglo: agregar a `specs/admin-orders/spec.md` tres bloques MODIFIED que copien cada requisito de `dispatch-board` con todos sus escenarios.
  - «Each order has its own page»: «En ventana MUST quedar solo lo que decide dinero o cierra el pedido: confirmar el pago, cancelar, cerrar con devolución, y registrar, abrir y quitar una devolución.»
  - «A delivery step is marked…»: añadir «salvo en un `DELIVERED` con un par devuelto».
  - «The page keeps one main action…»: añadir «Devolver dinero» antes de «Cerrar con devolución».
  - Para el caso de las «unidades»: un escenario en un MODIFIED de «Returned pairs go back to stock once», o cambiar «unidades» por «los pares que quedan».

### [MAYOR] Tres descripciones MODIFIED de `order-delivery` pasan de 500 caracteres
- Dónde: `specs/order-delivery/spec.md:6`, `:41` y `:84`
- Qué falla: la regla es 500 como máximo. Una búsqueda de líneas de más de 599 caracteres encuentra dos de las tres, así que al menos dos pasan de 600. La del cierre (`:41`) suma unos 618 por mi cuenta (la original, sobre 475). La del historial (`:84`) también pasa de 600. La del paso atrás (`:6`) queda entre 500 y 599. Todo es conteo aproximado.
- Prueba: la búsqueda de líneas largas sobre `specs/`.
- Arreglo:
  - Cierre (`:41`): borrar «Una línea con todos sus pares ya apartados MUST dar 422 en `restockLines`; de las demás vuelven solo los que quedaban.» y dejar «El dinero queda por devolver.». Esa regla ya está en los escenarios «Line already taken out» y «One of the two pairs was already taken out». Queda en unos 480.
  - Paso atrás (`:6`): quitar la frase «Un `DELIVERED` con un par devuelto después de la entrega MUST responder 409 `ORDER_REFUND_CONFLICT`, salvo que esa devolución se haya quitado.». Ya está en el escenario «Delivered with a returned pair».
  - Historial (`:84`): resumir la lista a «… el problema, su solución, el cierre y cada devolución, con su monto, medio y nota.», y pasar «del más nuevo al más viejo» a un escenario.
  - Medir con el conteo del proyecto, que yo no corrí.

### [MENOR] Despacho: la spec dice que ve «cuánto y qué par», pero la API le da las notas y el medio
- Dónde: `specs/admin-orders/spec.md:17`; `specs/order-refunds/spec.md:216-220`; `specs/order-delivery/spec.md:84`; `design.md:42` y `:334`
- Qué falla: AO limita a Despacho a ver «cuánto y qué par». «Staff responses carry the refunds» le da `note`, `method`, `doneNote`, `voidNote` y los ids de personas, y el escenario lo pide expresamente para Despacho. El historial de un pedido `PAID` incluye medio y nota también para Despacho. El Risks de D (`design.md:334`) admite que las notas pueden traer cuentas o teléfonos, y dice que no salen de las rutas del personal; Despacho es personal. Hoy un mismo dato se muestra o se oculta según quién lea la spec.
- Prueba: las líneas de arriba.
- Arreglo: lo más corto es escribir en AO: «De una devolución ve lo mismo que Atención, sin los botones». Si en cambio Despacho no debe ver notas, hay que decirlo en «Staff responses carry the refunds» y en el historial.

### [MENOR] `refunds` público: la descripción no dice que `cents` va nulo en una `DUE`
- Dónde: `specs/web-checkout/spec.md:6` frente a `:22`; `design.md:41`, `:163` y `:291`
- Qué falla: la descripción dice «`status`, `cents` y `at` (null en una `DUE`)», o sea que solo `at` va nulo. El escenario dice «`DUE` sin monto ni hora». D8 dice que el monto solo se dice cuando ya se devolvió. D4 (`design.md:163`) solo lista las claves. Quien escriba el contrato público o la prueba de claves permitidas tiene que adivinar si `cents` va nulo, se omite o lleva la cifra.
- Prueba: las líneas de arriba.
- Arreglo: «`refunds` con `status`, `cents` y `at`, estos dos últimos null en una `DUE`». Repetirlo en la fila «Vista pública» de la tabla D4.

### [MENOR] Textos de 409 no escritos, y tres contradicciones de claridad
- Dónde: `design.md:273`; `specs/order-refunds/spec.md:127`, `:168`; `specs/admin-orders/spec.md:107`, `:145` y `:159-161`; `specs/order-desk/spec.md:6`; `tasks.md:13`, `:38`
- Qué falla: cuatro cosas distintas.
  - **Textos de 409.** `tasks.md:13` dice que los textos van «tal cual están en las specs». Solo hay texto para registrar con otra persona (`admin-orders:107`). `ORDER_REFUND_CONFLICT` también sale al abrir con el mismo número, al corregir tarde y al volver un paso (`order-refunds:127`, `:168`; `order-delivery:34`), y esas pantallas no dicen nada. Lo mismo pasa con el «Deshacer» del tablero (`dispatch-board/spec.md:101`), que solo sabe decir «ya está En camino».
  - **Devolución quitada.** AO `:145` dice «Una devolución quitada sale del bloque», y el escenario de `:159-161` muestra «No había nada que devolver» dentro del bloque. Falta «salvo que sea la única».
  - **Orden de «Por devolver».** DK `:6` dice «(`refund`, al revés)» sin decir de qué fecha. El escenario sí ordena por la devolución abierta más antigua. Falta decirlo en la descripción.
  - **Nombre repetido.** «The database keeps the rule» existe como escenario en `order-refunds:23` y en `dispatch-board/specs/order-delivery:20`. `tasks.md:38` lo cita como si fuera un requisito.
- Prueba: las líneas de arriba.
- Arreglo: un escenario en AO con una frase por cada 409 de devolución. Añadir «salvo que sea la única» al requisito de quitar. Escribir «ordenado por la hora de su devolución abierta más antigua» en DK. En `tasks.md:38`, citar «A refund has its own state» («The database keeps the rule»).

No comprobado: los conteos exactos de caracteres, y todo el código fuera de `openspec/` salvo las pocas búsquedas de texto que hice.
