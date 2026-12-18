LEÍDO: proposal.md, design.md, tasks.md, specs/order-refunds/spec.md, review/ronda-1/instrucciones.md. También, de dispatch-board: specs/order-delivery/spec.md:29, specs/admin-orders/spec.md:140, specs/dispatch-board/spec.md:231, y apps/admin/src/lib/polling.ts y useDispatch.ts.
VEREDICTO: Dos de los cuatro riesgos aceptados se eliminan con un cambio chico: el par que vuelve al stock y luego se quita, y el almacén que empaca justo cuando se aparta un par. Los otros dos (dos personas devuelven, registro sin pago) no tienen una forma más simple que valga su costo.

### [MAYOR] Quitar un par ya devuelto al stock deja una unidad de más
- Dónde: design.md:178, design.md:177, specs/order-refunds/spec.md:181-198
- Qué falla: abrir PAIRS con restock sube el stock enseguida, sin esperar el dinero. Si luego se quita (aparece el par que faltaba, o se apartó por error), el pedido recupera su par y el stock conserva el ingreso. Ese par queda contado dos veces y se puede vender dos veces. El plan solo lo avisa en la ventana y manda a Inventario a corregirlo a mano. No está en «Risks», solo dentro de D5.
- Prueba: design.md:178 («Quitar una devolución no descuenta el stock: el par pudo venderse»); spec:182 permite quitar y spec:196 publica order.pairs_returned al abrir.
- Arreglo: publicar order.pairs_returned al registrar (DONE), no al abrir. Una PAIRS solo se quita estando DUE, así que quitar nunca llega a un par ya ingresado. Bloquear también quitar una PAIRS con alguna línea APPLIED o PENDING, con 409 «corrige primero». Es el mismo evento, la misma clave order-refund:<orderId>:<refundNo>:<lineNo> y el mismo suscriptor. Cambia el disparador (de order-refund-open.ts a order-refund-settle.ts) y el escenario «Good pair back on sale». El plazo de 10 minutos de restockState (design.md:177) se cuenta desde done_at.
- Costo: el par que devolvió la clienta no vuelve a la venta hasta que alguien registra la devolución del dinero; si Atención se demora, el par espera en el showroom sin poder venderse. Además, una DONE corregida a DUE ya habría ingresado el par: hay que bloquear «Corregir» en una PAIRS con ingreso aplicado, o aceptar ese camino de dos pasos.

### [MAYOR] «Listo» no sabe que se apartó un par, así que el paquete sale con los dos
- Dónde: design.md:308,330; spec order-refunds:88-97; dispatch-board/specs/order-delivery/spec.md:29
- Qué falla: Atención aparta un par de un pedido PENDING. El almacén ya sacó los dos del estante y toca «Listo» con la pantalla de hace 15 s o con un toque en curso. /prepared pasa a PREPARED sin comparar nada. Queda un paquete con dos pares y una devolución por uno, y la clienta recibe el par que se le iba a devolver. «Se corrige en 15 s» arregla la pantalla, no el paquete ya armado.
- Prueba: design.md:308; dispatch-board/specs/dispatch-board/spec.md:231 (una lectura no se aplica con un toque en curso, hasta 3 s); order-delivery/spec.md:29 (la ruta no admite más parámetros que el id).
- Arreglo: POST /orders/:id/prepared acepta `pairs` opcional, los pares que salen según la pantalla del almacén. Si no coincide con sum(units - outUnits), responde 409 ORDER_TRANSITION_CONFLICT con el pedido nuevo. Sin `pairs` se comporta como hoy, así una pestaña vieja sigue funcionando. Añadir a la tarea 3.7 la prueba «listo con pares viejos contra abrir PAIRS».
- Costo: toca el contrato de dispatch-board (se publica junto, código escrito sin probar): cliente del tablero, caso de uso prepared y pruebas con y sin `pairs`. El almacén ve un 409 más que hay que explicar («Cambió: ahora sale con 1 par»). Si empacó y tocó «Listo» antes de que se abra la devolución, ya está cubierto: abrir PAIRS devuelve el pedido a PENDING (design.md:106).

### [MENOR] Dos personas devuelven el dinero: sin forma más simple que valga el costo
- Dónde: design.md:329
- Qué falla: el 409 llega cuando la segunda persona ya pagó, porque la hoja dice «Primero devuelve el dinero y después regístralo» (design.md:249). Lo único que lo previene es la lectura cada 15 s y al volver a ver la pestaña (polling.ts:18-21; useDispatch.ts:234), que cubre bien el caso común. Queda la ventana de dos personas que pagan en el mismo minuto.
- Arreglo: dejarlo. Eliminarlo exige una marca «la está devolviendo X» (columna, ruta y estado), el paso extra que el plan descartó con razón. Mejora gratis: que el bloque se relea al volver la pestaña y muestre «Registrada por Ana, hace 2 min» sin esperar los 15 s. No comprobado si useOrderActions ya lo hace en la página del pedido.
- Costo: ninguno en datos, solo una lectura al evento visibilitychange.

### [MENOR] Registrar sin haber pagado: dejar una pista revisable
- Dónde: design.md:331,55
- Qué falla: la clienta ve «Te devolvimos Bs X» sin que haya llegado dinero; solo queda el nombre. No se puede eliminar sin banco ni comprobante, ambos fuera de alcance.
- Arreglo: pedir en la nota el número de operación cuando el medio es QR o TRANSFER, opcional en CASH. Sin columna nueva: va en done_note (300 caracteres). Aclarar en la ventana que el número de operación sí se puede escribir, ya que design.md:334 pide no escribir cuentas ni teléfonos.
- Costo: un campo más que teclear en el celular. Es fácil de burlar escribiendo cualquier cosa, así que no previene el fraude: solo lo hace deliberado y auditable. Aplicarlo solo si el dueño quiere esa fricción; si no, aceptar el riesgo como está.
