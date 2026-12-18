LEÍDO: design.md, proposal.md y tasks.md enteros; order-delivery/spec.md (cierre, ingreso, estado del ingreso); admin-orders/spec.md (cierre y «A closed order says whether each pair is back in stock»); review/ronda-1/*. Código: inventory/application/use-cases/enqueue-stock-command.use-case.ts, inventory/infrastructure/events/order-event.reader.ts y order-events.subscriber.ts, stock-command.entity.ts, typeorm-stock-commands.repository.ts, stock-policy.ts, command-values.ts, stock-values.vo.ts, movement-type-seed.ts, shared/application/events/delivery-policy.ts, review-event-deliveries.use-cases.ts, orders/domain/events/order-events.ts. No leí el despachador de eventos ni docs/operacion.md.

CONFIRMADOS: DB-04, DB-05, DB-37, DB-38
A MEDIAS: DB-06 — el aviso «No volvió a Inventario» no sabe si alguien ya registró el par a mano; se queda para siempre y empuja a registrarlo otra vez (abajo como hallazgo).
VEREDICTO: el flujo de punta a punta es correcto y ningún orden de eventos suma un par dos veces ni lo pierde sin aviso por sí solo; la suma doble solo aparece si una persona registra a mano algo que el sistema ya hizo o va a hacer.

Recorrido de punta a punta, orden por orden:
- Entrega repetida: la clave order-return:<id>:<n> más ON CONFLICT (idempotency_key) DO NOTHING devuelve el comando original (typeorm-stock-commands.repository.ts:20,61). No suma dos veces.
- Una línea falla y la otra no: cada enqueue es su propia transacción (:30). Al reintentar, la ya encolada devuelve created:false y la otra se encola. Cada una queda una vez.
- Tipo desactivado entre dos intentos: la huella incluye el typeCode solo si difiere de la clase (stock-command.entity.ts:60-61). CUSTOMER_RETURN y RECEIVE dan huellas distintas y lanzan IdempotencyConflictError (:68). D6:199 captura solo ese error y lo cuenta como ya encolado, así que no suma de nuevo. Vale en los dos sentidos.
- Comando rechazado: RECEIVE siempre aplica en StockPolicy (stock-policy.ts:16). Solo queda REJECTED por PROCESSING_FAILED tras 5 intentos de 500 ms a 4 s. Reintentar la entrega devuelve la fila REJECTED original y no encola nada. El aviso FAILED es honesto y la única salida es registrarlo a mano.
- Variante apagada: EnqueueOrderReturnUseCase no pasa por assertVariantUsable, así que ingresa igual. Correcto.
- Cierre en camino: OD:244 y 255-256, AO:252-254, D1:99 y D14:430 coinciden en que restockLines va vacía con SENT. Cierra DB-04.
- Cierre repetido: mismo motivo y mismas líneas da SAME, sin segundo evento; si no coinciden, 409. Cierra DB-37.
- Pérdida sin aviso: no hay. Un evento que nunca se entrega, o un comando rechazado, termina en FAILED a los 10 minutos con texto visible. stock_commands no se borra por retención (retention-conditions.ts:20 solo lo lee).

### [MAYOR] El aviso «No volvió a Inventario» no sabe del registro a mano y puede llevar a sumar el par dos veces
- Viene de: DB-06
- Dónde: specs/order-delivery/spec.md:297-302; specs/admin-orders/spec.md:268-272; design.md:135,203
- Qué falla: SqlReturnRestock mira solo la clave order-return:…, y un ingreso hecho a mano lleva otra clave. Después de registrar el par, la página sigue diciendo «No volvió a Inventario. Regístralo como Devolución de cliente». Atención o el Gerente, al abrir el pedido más tarde, pueden registrarlo otra vez. Con un REJECTED no hay forma de que el estado se corrija. Hay un segundo camino a la doble suma: si la entrega del evento llega pasados 10 minutos (por ejemplo, caída larga de la API), la página dice FAILED mientras el evento sigue por llegar. La persona lo registra a mano y después llega el automático. D6:203 dice que a los 10 minutos «ya no llega solo», y eso solo vale si la entrega agotó sus intentos. No comprobé qué hace el despachador tras una caída larga.
- Prueba: typeorm-stock-commands.repository.ts:20,61 (la clave es lo único que une el comando con el pedido); delivery-policy.ts:7 (5 intentos, unos 7,5 s); design.md:135 (FAILED si no existe a los 10 minutos).
- Arreglo: tres cambios de texto, sin código nuevo. (1) En AO:268 y OD:297, el texto de FAILED pasa a: «No volvió a Inventario. Mira en Inventario si ya lo registraron; si no, regístralo como Devolución de cliente con el motivo «Devolución pedido N».» (2) En 10.1 y D6:203, la frase de docs/operacion.md suma: «Antes de registrar a mano un par que dice "No volvió", mira en Inventario si ya está. Un FAILED sin comando puede ser una entrega demorada; si hay una entrega de order.returned pendiente o en revisión, espera o resuélvela antes de registrar». (3) Escenario nuevo en OD, «Registered by hand»: tras el FAILED, el estado no cambia y la página no oculta el aviso.

### [MENOR] «Mismo motivo y mismas líneas» no dice qué pasa con la nota ni con el orden de las líneas
- Viene de: DB-37
- Dónde: specs/order-delivery/spec.md:244; design.md:99; tasks.md:36
- Qué falla: con OTHER, un segundo cierre con otra nota da 200 y la nota nueva se descarta sin decirlo. returned_lines es un arreglo, así que [1,2] contra [2,1] puede dar 409 aunque sea lo mismo. Quien implemente tiene que adivinar las dos cosas.
- Prueba: OD:244 y D1:99 no definen la comparación.
- Arreglo: en OD:244 y D1:99, «mismas líneas» pasa a «el mismo conjunto de líneas, sin importar el orden; la nota no cuenta y se conserva la primera». Se suma al caso de prueba de 1.5.
