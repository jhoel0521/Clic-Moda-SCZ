LEÍDO: `proposal.md`, `design.md` entero, `tasks.md` (1 a 5, y el resto en lo que toca a `orders`), `order-delivery` entera, `order-desk` y `order-lifecycle`, y las partes de `admin-orders` sobre cerrar con devolución. De la ronda 1, `consolidated_review_report.md` (DB-01 a 08, 12, 13, 34 y 37), `comprobacion.md` y `resolucion.md`. Código leído: `orders/domain/entities/order-delivery.ts`, `order-events.ts`, `1795200000002-AddOrderDelivery.ts`, `1794900000003-CreateOrders.ts` (columnas y `CHECK`), `1794400000003-CreateStockCommands.ts` y `test/orders/delivery-migration.e2e-spec.ts`. No comprobado: `test/orders/*migration*` más allá de ese archivo, y las tareas 6 a 11 en lo que no toca `orders`.

CONFIRMADOS: DB-01, DB-02, DB-03, DB-04, DB-07, DB-08, DB-12, DB-13, DB-34, DB-37

A MEDIAS: ninguno

VEREDICTO: Las reglas del pedido, los `CHECK` y la reversa quedan bien. Solo encontré 2 menores de claridad.

Recorrí los diez escenarios de «The database keeps the rule» contra los `CHECK` de D7, con las columnas nulas evaluadas como las evalúa Postgres, y los diez se rechazan. En `terminal`, `(mode='TERMINAL') = (city IS NOT NULL)` nunca da NULL, así que no hay hueco. Recorrí los escenarios de `order-delivery` contra los siete pasos de D1, y cada uno da el código que dice la spec.

Recorrí la reversa de D7 con un pedido en cada modalidad (recojo, domicilio, terminal) y en cada paso. Cubrí los cierres desde `PENDING`, `PREPARED` y `SENT`, y los `DELIVERED` con y sin `sentAt`. En ningún caso un `CHECK` original rechaza el resultado. Un `RETURNED` desde `PENDING` recibe `prepared_*` de `returned_*`. `TERMINAL` pasa a `DELIVERY` con dirección antes de volver `ready_address`, y `CK_orders_delivery_address` se mantiene. Los largos de columna caben: `delivery_status` varchar(10) con `DELIVERED`, `problem_kind` varchar(12) con `PAIR_MISSING`, `delivery_mode` varchar(8) con `TERMINAL`, y `detail` varchar(340) con motivo más nota.

### [MENOR] `null` en un dato obligatorio del modo no tiene respuesta definida
- Viene de: DB-11 (el arreglo dejó el caso sin cubrir)
- Dónde: `design.md:97` y `design.md:186`; `order-delivery/spec.md:71`
- Qué falla: D1 y la spec dicen que `null` borra el dato. D5 dice que con `DELIVERY` y «sin `address`» vale la guardada, y lo mismo para `city` y `recipientName` con `TERMINAL`. «Sin» puede ser ausente o `null`. Un `PUT` con `address: null` sobre un `DELIVERY` ya `PREPARED` o `SENT` borraría la dirección y violaría `CK_orders_delivery_ready_address`. El código de hoy lanza un `Error` plano (`order-delivery.ts:50-51`), que sale como 500. Con `city: null` y `TERMINAL` pasa lo mismo con `CK_orders_delivery_terminal`.
- Prueba: la cita exacta de D5, «Con `DELIVERY` y sin `address`, vale la guardada; si no, 422», y la regla de D1, «`undefined` no toca, null borra».
- Arreglo: en D5, tras «Igual `city` y `recipientName` con `TERMINAL`», agregar: «Un `null` en `address` con `DELIVERY`, o en `city` o `recipientName` con `TERMINAL`, es 422 en su campo: solo `undefined` conserva lo guardado». Añadir ese caso a «Address too short or missing», o una línea a «Missing data».

### [MENOR] La última frase de «Staff responses carry the delivery» choca con `order.returned`
- Viene de: arreglo nuevo (DB-03 y DB-37 dejaron `order.returned` con `returnedBy`)
- Dónde: `order-delivery/spec.md:114`, contra `order-delivery/spec.md:275`
- Qué falla: la primera dice que la hora y la persona de cada paso, el motivo del cierre y el resto «MUST NOT aparecer en una respuesta pública, en "Mis pedidos" ni en un evento». La segunda manda que `order.returned` lleve «quién lo cerró». Quien escriba la prueba del evento no sabe cuál manda. `OrderConfirmed` ya lleva `confirmedBy` (`order-events.ts:46`), así que `returnedBy` en el evento es correcto.
- Prueba: `order-delivery/spec.md:114` y `:275`, citados arriba.
- Arreglo: en `spec.md:114`, cambiar «ni en un evento» por «ni en un evento, salvo `returnedBy` y `lines` de `order.returned`». La descripción sigue por debajo de 500 caracteres.
