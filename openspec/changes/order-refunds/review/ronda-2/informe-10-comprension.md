INFORME: 10-comprension
LEÍDO: `review/ronda-2/instrucciones.md`, `proposal.md`, `design.md`, `tasks.md`, `specs/order-refunds/spec.md` y `specs/admin-orders/spec.md`, enteros. Después, de la ronda 1, solo los hallazgos OR-01, OR-09, OR-27 y OR-36, más `comprobacion.md`. En código miré `order-values.ts:30`, `order-return.ts:56` y `order-reconcile.ts:171-183`.
CONFIRMADOS: OR-36, OR-01 (la claridad; queda un resto en el primer hallazgo), OR-09
A MEDIAS: OR-27 — `refundDetail` y los datos de `addRefund` no tienen firma ni campos (repetido abajo como hallazgo)
VEREDICTO: Se puede construir casi todo sin preguntar. Quedan una contradicción sobre la `key` al abrir, un campo sin definir y la regla del caso de atención, que pide una decisión antes de escribirla.

### [MAYOR] La ventana de abrir manda una `key` que la ruta de abrir no recibe
- Viene de: arreglo nuevo (OR-01)
- Dónde: design.md:157 contra design.md:305 y tasks.md:132
- Qué falla: D4 define el cuerpo de abrir como `{ no, kind, lines?, amountCents?, note? }`, sin `key`. D7 dice «Cada ventana fija al abrirse su `key` … y, la de anotar, su `no`», y 6.4 pide «la llamada de abrir, con el `no` y la `key`». Hay que adivinar si la ruta de abrir recibe `key`. Si la recibe, falta decir qué hace con ella. Si no, la hoja de anotar no necesita crearla. La spec «Opening a refund twice leaves one» usa solo `no`, los mismos datos y la misma persona.
- Prueba: design.md:157, :305; tasks.md:132; spec `order-refunds` «Opening a refund twice leaves one».
- Arreglo: en design.md:305 y tasks.md:132, decir que la hoja de anotar fija solo `no`, y que `key` es de registrar y quitar.

### [MAYOR] Dos campos que el panel y el historial usan no están definidos
- Viene de: OR-27 (a medias) y OR-09
- Dónde: design.md:180 (`refundDue.since`), design.md:182-184 (`detail` de `REFUND_BACK`), design.md:99 (`addRefund(change, data, …)` y `refundDetail`)
- Qué falla:
  - **`since`.** El plan no dice qué devolución marca el «desde». Un pedido con una `DUE` de hace 3 días y otra de hoy dice «desde hoy» o «hace 3 días» según se elija. La pestaña ordena por la `opened_at` más antigua (design.md:148) y la fila suma las pendientes (design.md:385), pero eso no define `since`.
  - **`REFUND_BACK`.** El texto de `detail` es `<código> <centavos>: <nota>`. No dice qué centavos ni qué nota lleva al corregir una `DONE`: `returnedCents` o `amountCents`, `doneNote` o la nota de la devolución. `refundDetail` no tiene argumentos y `data` de `addRefund` no tiene campos.
- Prueba: design.md:99, :148, :180, :182-184, :385; tasks.md:21.
- Arreglo: en D4 sumar «`since` es la `openedAt` más antigua de sus `DUE`». Y «`REFUND_BACK` lleva `returnedCents` y `doneNote` de lo que se borra; si venía de `VOID`, `amountCents` y `voidNote`». En D2 escribir la firma `refundDetail(code, cents, note)`.

### [MAYOR] D2 usa «motivo» con tres sentidos y no dice cuál es en la regla del caso de atención
- Viene de: no visto antes
- Dónde: design.md:133 (junto a :184, :288 y :300)
- Qué falla: «motivo» es el `kind` (tabla «Motivo» de :288; «el motivo en `REFUND_DUE`» en :184). También es el motivo de atención (`attentionReason`, :133) y el motivo del cierre. La regla de :133 dice «si el motivo es `CANCELLED_WITH_PAYMENT`…», «sin otro motivo abierto» y «cualquier otro motivo», sin decir que es `attentionReason`. `flagAttention` y «el caso» tampoco se definen en «Palabras de este documento». Esta es la regla como la entendí:
  - Al registrar o quitar, si `attentionReason` es uno de esos dos y ninguna `UNUSED` está `DUE`, se pone `attentionReason = null` sin evento.
  - Al corregir una `UNUSED`, si `attentionReason` es null, se escribe `CANCELLED_WITH_PAYMENT` si el pedido está `CANCELLED` y `PAYMENT_ON_CLOSED_ORDER` si está `REJECTED`.
  - La duda es si «sin otro motivo abierto» significa solo `attentionReason` null o también un `SALE_AFTER_CLOSE` abierto. Tampoco sé si en un `CANCELLED` que tenía `PAYMENT_ON_CLOSED_ORDER` debe volver ese y no `CANCELLED_WITH_PAYMENT` (spec `order-refunds`, «Payment confirmed after the refund was removed»).
- Prueba: design.md:133; spec `order-refunds` «Payment confirmed after the refund was removed».
- Arreglo: en :133 escribir «motivo de atención (`attentionReason`)», y en «Palabras» sumar «**Caso:** el motivo de atención del pedido». Decir si al corregir se restaura el motivo que había o el de la tabla.

### [MENOR] «Rechazar con pago» se escribe como una acción que no existe
- Viene de: no visto antes
- Dónde: proposal.md:18; design.md:39; diagrama D1 (:70)
- Qué falla: dicen que la devolución nace sola «al cancelar o rechazar con pago». En el código, un pedido con pago nunca pasa a `REJECTED`: `rejectedRule` lo manda a `EXPIRED` (`order-reconcile.ts:178-182`). Un `REJECTED` con pago solo existe por `confirmClosed`, que ya está en D2 :130. Quien construye puede buscar un camino de rechazo que abra una `UNUSED`, y chocaría con «Un pedido vencido con pago no abre una» (design.md:39).
- Prueba: `order-reconcile.ts:178-182`; spec `order-refunds` «A payment on a closed order is due back», que nombra solo cancelar y confirmar.
- Arreglo: en proposal.md:18, design.md:39 y el diagrama, escribir «al cancelar con pago o al confirmar un pago en un pedido cancelado o rechazado».

### [MENOR] `RETURNED` es un paso y se mezcla con los estados
- Viene de: arreglo nuevo (OR-36)
- Dónde: design.md:7; design.md:31; tabla de D8 (:344-348); spec `order-refunds`, escenario «The money never arrived»
- Qué falla: D2 define «Paso es `deliveryStatus`, y estado, `status`». `RETURNED` es un paso, porque el cierre deja `status` en `PAID` (`order-return.ts:56`). Aun así :7 lo pone junto a `CANCELLED_WITH_PAYMENT`, que es un motivo de atención. La tabla de D8, con la columna «Pedido», lo mezcla con `CANCELLED` y `REJECTED`, que sí son estados. La spec dice «el pedido sigue `RETURNED`». Quien lee D2 :112 («El pedido no está `PAID`… o el paso es `SENT` o `RETURNED`») tiene que adivinar que `RETURNED` no es un estado.
- Prueba: `order-values.ts:30`; `order-return.ts:56`; design.md:7, :31, :112, :344-348.
- Arreglo: en «Palabras» sumar «`RETURNED` es un paso, no un estado: un pedido cerrado con devolución sigue `PAID`».
