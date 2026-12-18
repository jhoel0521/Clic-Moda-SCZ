LEÍDO: proposal.md, design.md, specs/order-refunds/spec.md y review/ronda-1/instrucciones.md. No leí tasks.md (excepción de la tarea), ni código, ni otras specs.
VEREDICTO: El recorrido principal se entiende, pero hay una contradicción (problema abierto o resuelto) y cinco puntos donde tuve que adivinar. Todos pueden hacer que dos personas construyan comportamientos distintos.

## Lo que entendí (24 líneas)

**What this proposes**
1. Cada dinero que se le debe a la clienta es una «devolución» con estado propio, aparte del estado del pedido y del paso de la entrega.
2. Nace en DUE («por devolver»). Una persona devuelve el dinero fuera del sistema (QR, transferencia o efectivo) y lo anota. La devolución pasa a DONE, con monto devuelto, medio, quién y cuándo.
3. Si no había nada que devolver, se quita (VOID) con una nota obligatoria.
4. Un registro equivocado se corrige y vuelve a DUE. Una PAIRS quitada no vuelve; se abre otra.
5. Un pedido puede tener varias devoluciones. Ninguna acción cambia el estado del pedido.
6. El panel las lista en la pestaña «Por devolver», la más antigua primero y con aviso si pasó el día. La clienta ve el monto solo cuando ya se devolvió.

**Los cuatro motivos**
- RETURN: nace sola al cerrar con devolución, por los pares que aún iban en el pedido.
- UNUSED: nace sola al cancelar con pago anotado o al confirmar un pago en un pedido cancelado o rechazado, por el total.
- PAIRS: la abre una persona para apartar pares de un pedido pagado.
- EXTRA: la abre una persona con monto y nota obligatorios (pagó dos veces, rebaja).

**Par apartado antes de la entrega** (pedido pagado, por preparar o listo)
- Se abre una PAIRS DUE por el precio de esos pares, y el pedido sigue con los demás.
- Debe quedar al menos un par. Si el pedido estaba listo, vuelve a «por preparar» para que el almacén saque el par del paquete.
- El stock cambia solo si se marca «vuelve a la venta».
- Quitar la devolución devuelve el par al pedido, y solo si el pedido sigue por preparar o listo.
- Si el pedido ya va en camino, apartar da 409.

**Par apartado después de la entrega**
- El pedido sigue «Entregado» y se guarda afterDelivery.
- Si el par está bien y se marca, entra al inventario.
- Se puede quitar mientras siga entregado.
- Mientras exista esa devolución, el pedido no puede retroceder un paso.

**How the existing system works, per this document**
1. Existen «Cerrar con devolución» (RETURNED) y cancelar con pago anotado (CANCELLED_WITH_PAYMENT), y ninguno dice si el dinero volvió.
2. modify bloquea la fila, guarda, publica eventos y anota el historial en una transacción.
3. El inventario convierte order.returned en ingresos, uno por línea.
4. Los estados y pasos del pedido (PAID, PENDING, SENT, etc.) se usan sin listarse en estos tres archivos.

## Hallazgos

### [MAYOR] Cerrar un pedido entregado: dos caminos para devolver todo, y el paso necesario no está escrito
- Dónde: proposal.md:26; design.md:121; spec.md:28 y spec.md:72-74
- Qué falla: la propuesta dice «Ya no hay que volver el pedido hasta «Listo» para cerrarlo». Eso implica que antes sí había que hacerlo, y nada dice desde qué pasos se puede cerrar con devolución.
  - Un pedido entregado de un solo par admite dos caminos. «Cerrar con devolución» deja el pedido RETURNED con una RETURN. «Apartar» el par (spec.md:72-74) deja el pedido DELIVERED con una PAIRS.
  - No se dice cuál usar. Tampoco se dice qué pasa si ya hay una PAIRS afterDelivery y design.md:121 bloquea retroceder.
- Prueba: «Ya no hay que volver el pedido hasta «Listo» para cerrarlo». El cierre solo se ejemplifica sin entregar.
- Arreglo: una tabla paso por paso de qué acción vale (cerrar, apartar, retroceder). Una regla para el caso «devuelve todos los pares de un pedido entregado».

### [MAYOR] El problema abierto: resuelto en D9, abierto en la spec
- Dónde: design.md:305 y spec.md:99-101
- Qué falla: D9 dice, para «Pagó dos pares y aparece uno», «el problema se da por resuelto». La spec dice que con PAIR_MISSING abierto, «el problema sigue abierto hasta que alguien lo resuelve».
  - Un constructor no sabe si apartar el par cierra el problema solo. El almacén vería el aviso o no según quién tenga razón.
- Arreglo: elegir una. Si sigue abierto, cambiar D9 a «se aparta el otro; el problema lo cierra una persona».

### [MAYOR] «Vuelve solo al inventario» contra una casilla manual, y su sentido antes de entregar
- Dónde: proposal.md:27; spec.md:197-213 y spec.md:66; design.md:244 (wireframe)
- Qué falla: la propuesta dice que el par en buen estado «vuelve solo». La spec exige que una persona marque restock en cada línea.
  - Antes de la entrega el par nunca salió. No se explica cuándo baja el stock de un pedido pagado, así que no se sabe qué suma «Vuelve a la venta».
  - El escenario «Paid two, one goes out» dice que el stock no cambia.
  - Quitar la devolución no descuenta (design.md:178), así que el lector no puede saber si hay doble conteo.
- Arreglo: aclarar «marcado por la persona, no automático». Escribir qué mueve restock antes y después de entregar, y cuándo se descuenta el stock de un pedido pagado.

### [MAYOR] «Pago anotado» no dice si el dinero llegó
- Dónde: proposal.md:18; spec.md:43-59; design.md:123 y design.md:210
- Qué falla: UNUSED se abre «por el total» cuando hay «pago anotado», pero no se define el término. No se sabe si es lo que dijo la clienta o lo que verificó el equipo, y si el dinero llegó.
  - La propuesta dice que nace sola también al rechazar con pago. La spec solo cubre cancelar con pago anotado y confirmar un pago de un pedido cerrado.
  - Un pedido que se rechaza con pago anotado y sin confirmar no tiene regla escrita.
- Arreglo: definir «pago anotado» y «pago confirmado» en un párrafo. Listar con una tabla los orígenes de UNUSED (cancelar, confirmar tras cerrar, rechazar con pago ya anotado).

### [MAYOR] amountCents y cents significan cosas distintas
- Dónde: spec.md:17, 104 y 130; design.md:143-144 y 163; design.md:41
- Qué falla: amountCents es lo que se debe en la devolución. En POST /done es lo devuelto (returnedCents).
  - En la vista pública, cents no dice si es lo debido o lo devuelto. Si la clienta pagó Bs 250 de 280, «Te devolvimos Bs X» podría mostrar 280 o 250.
  - Design.md:41 dice que antes de devolver no se le muestra el monto, pero el contrato de DUE no dice si cents va nulo.
  - La spec de privacidad (spec.md:226-231) no cubre este caso.
- Arreglo: renombrar el campo de /done (returnedCents) o aclararlo. En la vista pública, cents es lo devuelto y va null en DUE. Añadir un escenario.

### [MAYOR] reopen con otra hora sobre una devolución ya en DUE
- Dónde: spec.md:160; design.md:110
- Qué falla: la spec dice «Ya DUE MUST responder 200 sin cambios; con otra hora, 409». Se puede leer que «con otra hora» también aplica a DUE.
  - D2 revisa DUE primero y responde SAME sin mirar la hora.
  - Caso: el Gerente corrige y deja la devolución en DUE, y Atención corrige con su hora vieja. Según la lectura recibe 200 o 409, y Atención no sabría que otro ya la tocó.
- Arreglo: escribir en la spec el orden exacto («una DONE o VOID con otra hora da 409; una ya DUE da 200 sin mirar la hora»), o cambiar D2.

### [MENOR] Vocabulario sin definir o con dos sentidos
- Dónde: proposal.md:19-21; design.md:24-29, 103, 123; spec.md:17, 42, 181
- Qué falla:
  - «Estado del pedido» (PAID, RESERVED, EXPIRED, REJECTED) y «paso» (PENDING, PREPARED, SENT, DELIVERED, RETURNED) se usan sin listarse. Se mezclan «Listo», «Por preparar», «Entregado» y los códigos.
  - «Cerrado» vale RETURNED, o todo pedido final (spec.md:42, que incluye CANCELLED y REJECTED).
  - «Motivo» es el kind de la devolución (spec.md:17) y también el motivo de atención (design.md:123).
  - VOID significa «no había nada que devolver» (spec.md:17), pero también «el par volvió al pedido» (spec.md:181).
  - Los verbos «corregir», «deshacer» y «reopen» son lo mismo. La propuesta (líneas 19-21) lista dos estados, y la spec tiene tres.
  - No comprobado: otras specs de openspec/specs/ pueden definir esto, y yo no las leí.
- Arreglo: un glosario corto al inicio de design.md con esos términos, sus códigos y sus sinónimos.
