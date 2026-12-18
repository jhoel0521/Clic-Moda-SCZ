LEÍDO: instrucciones.md, feature-spec-standard.md, proposal.md, design.md, tasks.md, specs/order-refunds, admin-orders y shop-checkout (completas), y el código de `order-confirm.ts`, `order-cancel.ts`, `order-return.ts`, `order-reconcile.ts:80`, `order-delivery.ts:55`, `retention-conditions.ts` y `apps/shop/src/lib/order-status.ts`. Las demás specs de `specs/` no las leí. No comprobé nada contra Postgres, la cola de inventario ni el panel real.

VEREDICTO: Con las reglas del plan sigo unas veinte situaciones reales (rebaja por chat, pago doble, pedido vencido con pago, dos pedidos con un QR, par dañado, pares iguales, clienta que no contesta, cierre por error, entre otras). Siete terminan en dinero devuelto dos veces, un monto que nadie ve mal, un pedido muerto o un texto falso para la clienta. El resto queda bien cubierto por D9.

### [MAYOR] Una cuenta compartida devuelve el dinero dos veces sin recibir 409
- Dónde: design.md:108 y spec order-refunds:149; design.md:331 (Risks)
- Qué falla: la salvaguarda contra devolver dos veces es que la segunda persona reciba 409. Pero si el mismo registro llega de la misma persona con el mismo monto y medio, el plan responde 200 `SAME`. Los Risks admiten que hay cuentas compartidas («el nombre es el de la cuenta»). Dos personas de Atención con la misma cuenta abren la misma devolución de Bs 280, las dos mandan el QR y las dos tocan «Ya devolví». La segunda recibe 200, el panel dice «Devuelto» y la clienta cobra Bs 560. El plan solo aceptó el riesgo del nombre, no el de la protección rota.
- Prueba: «`DONE` de la misma persona con el mismo monto y medio, `SAME`» (design.md:108); «Con cuentas compartidas el nombre es el de la cuenta» (design.md:331).
- Arreglo: que `done` lleve una clave de intento (`attemptId`, uuid que genera la ventana al abrirse y que se reenvía en cada reintento). Se guarda en la fila registrada. `SAME` solo aplica si la clave coincide. Con otra clave, 409 `ORDER_REFUND_CONFLICT` aunque la persona sea la misma. En D4 sumarla al cuerpo de `/done`.

### [MAYOR] Confirmar otra vez un pago de un pedido cerrado abre una segunda deuda aunque ya se devolvió
- Dónde: design.md:120 (`confirmClosed`) y spec order-refunds:43-55
- Qué falla: `confirmClosed` abre `UNUSED` «si no hay una `DUE`». Caso: un `CANCELLED` con pago tiene su `UNUSED` y Gerente ya la registró como `DONE`. Atención, con una pestaña vieja o reintentando un 409 que no entendió, toca otra vez «Confirmar pago». Como ya no hay una `DUE`, se abre una `UNUSED` nueva por el total y vuelve el caso de atención. La fila reaparece en «Por devolver» con un monto que ya se pagó, y alguien puede devolverlo de nuevo. El escenario del plan solo prueba el reintento mientras la primera sigue `DUE`.
- Prueba: `order-confirm.ts:49-52` (`claim` es una sola vez, no distingue pagos) y `order-confirm.ts:66-70` (la rama cerrada siempre devuelve CONFLICT). Texto del plan: «abre `UNUSED` por el total si no hay una `DUE`» (design.md:120).
- Arreglo: abrir solo si el pedido no tiene ninguna `UNUSED` viva (`DUE` o `DONE`). Añadir el escenario «Payment confirmed again after the refund was done»: 409, sigue una sola `UNUSED` y no vuelve el caso de atención. Si la clienta pagó de verdad otra vez, se abre `EXTRA` a mano.

### [MAYOR] Devolver en dos partes no se puede registrar y la clienta lee «gracias» con dinero pendiente
- Dónde: design.md:45 («Se devuelve de una sola vez y por un solo medio»), spec order-refunds:130-138, shop-checkout spec:118-122
- Qué falla: la QR tiene un tope o la clienta pide parte en efectivo. Atención manda Bs 150 de Bs 280 y registra 15000 con nota «primera parte». La devolución queda `DONE`, sale de «Por devolver» y la clienta lee «Te devolvimos Bs 150,00… Gracias por tu confianza». El sistema no distingue esto de una rebaja acordada (que también es `DONE` con menos y nota). Los Bs 130 solo siguen en la memoria de quien la registró. Esto contradice la meta del plan: «que no se pierda de vista ningún dinero por devolver».
- Prueba: «queda `DONE` con 25000 y no queda nada por devolver» (spec order-refunds:138); D9 solo cubre «la rebaja ya devuelta» (design.md:315).
- Arreglo: en la ventana de registrar, si el monto es menor que lo debido, pedir una elección «Fue una rebaja» o «Falta devolver el resto». La segunda abre en la misma transacción una `EXTRA` `DUE` por la diferencia, con la nota «Resto de la devolución N». Si no se quiere cambiar el modelo, al menos añadir a D9 y a la ventana: «Si solo devolviste una parte, regístrala y abre “Otro motivo” por lo que falta».

### [MAYOR] La ventana propone devolver el precio de lista; nada avisa de la rebaja y la suma de lo devuelto puede pasar de lo pagado
- Dónde: design.md:45 y D7 (hoja «Registrar», monto ya puesto); spec admin-orders:91; `order.entity.ts:621` (total = suma de líneas)
- Qué falla: el pedido guarda el precio de lista. Una rebaja de Bs 30 pactada por chat en un pedido de dos pares (Bs 480, pagó 450) no queda en ningún dato. Al apartar un par, el sistema dice «Hay que devolverle Bs 200,00» y el botón es «Ya devolví Bs 200,00». Quien no recuerda el chat devuelve el monto entero, y la nota solo es obligatoria si baja el monto. Después `RETURN` por los Bs 280 restantes. Total devuelto, Bs 480 de los 450 que pagó. Ni la ventana ni la API avisan, y el texto solo sugiere la rebaja al registrar menos, no al abrir.
- Prueba: «Devolver menos que el monto pide una nota» (design.md:37); ningún texto de la ventana de abrir ni de cerrar menciona la rebaja (design.md:219-251, admin-orders:24 y 114).
- Arreglo: añadir en las tres ventanas, bajo el monto: «¿Hubo rebaja en el chat? Devuelve solo lo que ella pagó y explícalo en la nota.» (cabe en la descripción). Opcional y mejor: que el registro muestre «Ya devuelto en este pedido: Bs X de Bs Y pagados» sumando las `DONE`.

### [MAYOR] Un pedido cerrado por error no tiene salida: queda muerto, con stock inflado y un texto falso para la clienta
- Dónde: spec admin-orders:24 («el cierre no se puede deshacer»); order-delivery spec:67-69; design.md:112 y spec order-refunds:173-175
- Qué falla: Atención toca «Cerrar con devolución» en el pedido equivocado, uno `PREPARED` que sí iba a salir. Pasa esto:
  - El cierre es final y los pares marcados ya subieron al stock (`order-return.ts:100-101`, evento `order.returned`).
  - El pedido sale del tablero, así que el par ya empacado no se despacha.
  - Quitar la devolución (`VOID`) deja el pedido en `RETURNED`.
  - La clienta, que pagó y espera su par, lee «Pedido con devolución. Si tienes alguna duda, escríbenos» (shop-checkout spec:136-138).
  - Para recuperar la venta hay que armar un pedido nuevo y confirmar su pago a mano, sin QR que lo respalde.
  - El único caso previsto es «pago de otro pedido», donde la clienta no esperaba nada.
- Prueba: `order-delivery-back.ts` no menciona `RETURNED` (la búsqueda no encontró coincidencias), y la spec solo trae el escenario del pago ajeno.
- Arreglo: elegir una de dos.
  - (a) Añadir a la spec de order-refunds el escenario «Order closed by mistake» con el procedimiento exacto: quitar la devolución con nota, abrir el pedido nuevo, descontar a mano el stock sumado y avisar a la clienta por el chat. Poner ese texto en `docs/operacion.md`, no en un comentario.
  - (b) Permitir quitar una `RETURN` `DUE` de un pedido `RETURNED` sin entregar para devolverlo a «Por preparar». Esto es una regla nueva que hay que cuidar.
  - También: en `VOID` de un `RETURN`, que la página diga algo verdadero para quien no esperaba devolución y no «Pedido con devolución».

### [MAYOR] Al publicar, todos los pedidos viejos prometen dinero y los que se registren dirán una fecha falsa
- Dónde: design.md:210, 325, 339-341; spec order-refunds:233-238; shop-checkout spec:118-130
- Qué falla: la migración deja como `DUE` todo `RETURNED` y todo `CANCELLED` o `REJECTED` con caso de pago, aunque el equipo ya devolvió ese dinero antes de este cambio. No comprobé cuántos son. Pasa en dos tiempos:
  - Entre publicar la API y la tienda y la revisión del equipo (paso 3, que solo existe cuando sale el panel), la página de cada clienta vieja dice «Tu dinero está seguro y te lo devolvemos completo». Es una promesa de algo ya cumplido.
  - Al registrarlas, `doneAt` es hoy y la página dice «Te devolvimos Bs 280,00 el 17/12.» por un dinero devuelto en septiembre. Para evitarlo, el equipo las quita con «No había nada que devolver», que también es falso.
- Prueba: «Pedidos cerrados antes de este cambio: Aparecen “Por devolver”» (design.md:325); el cuerpo de `/done` no trae fecha (design.md:145).
- Arreglo: en Migration Plan, ordenar panel antes que tienda y revisar «Por devolver» antes de publicar la tienda. Además, que `done` acepte `doneAt` opcional (no futura, no anterior a `openedAt`), para las devoluciones que la migración abrió. Alternativa más simple: la migración marca esas filas `legacy` y la tienda no les muestra texto hasta que el equipo las revise.

### [MENOR] D9 dice que apartar el par que falta resuelve el problema; la spec dice que sigue abierto
- Dónde: design.md:305 vs spec order-refunds:99-101
- Qué falla: D9 afirma «el problema se da por resuelto». La spec, el escenario «With an open problem», dice que «el problema sigue abierto hasta que alguien lo resuelve». Con la spec, el pedido bloquea todo avance porque `order-delivery.ts:55` devuelve `PROBLEM_OPEN` mientras haya problema. Atención aparta el par y ve que el pedido ya no sale hasta que otra acción manual cierre el problema, algo que D9 no avisa. Quien construye sigue el escenario y la tabla D9 queda mal.
- Prueba: `order-delivery.ts:55`; las citas de arriba.
- Arreglo: corregir D9 a «el problema sigue abierto: ciérralo para que el pedido avance», o, si se quiere lo otro, cambiar la spec y 1.2 para que `openRefundChange` cierre el problema (`PROBLEM_SOLVED`) en la misma transacción. Elegir una y alinear las dos.
