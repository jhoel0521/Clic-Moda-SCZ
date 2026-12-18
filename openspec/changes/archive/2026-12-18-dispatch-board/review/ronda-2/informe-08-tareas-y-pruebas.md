LEÍDO: instrucciones.md, design.md, tasks.md, las 8 specs, review/ronda-1/{consolidated_review_report,comprobacion,resolucion}.md. Del código miré services/api/{src,test}, apps/admin/{src,e2e}, apps/shop/{src,e2e}, docs/operacion.md y docker-compose.coolify.yml.
CONFIRMADOS: DB-16, DB-31, DB-41, DB-42 (en DB-42 quedan las firmas de los métodos de `Order`, hallazgo 4).
A MEDIAS: DB-32 (la lista de tasks.md:9 sigue incompleta y los métodos de `Order` no tienen tarea, hallazgo 4). DB-33 (falta order-status.test.ts de la tienda, hallazgo 3).
VEREDICTO: tasks.md se puede construir en orden. Hay tres fallas reales: el estado «No encontramos este pedido» no tiene dueño, el historial de los pedidos de antes no tiene prueba, y una prueba existente de la tienda se rompe sin que ninguna tarea la nombre.

Punto 1 (firmas y tareas):
- `ReturnRestockPort` y `SqlReturnRestock` los crea 2.6, y `restockState` el 1.6. Los usa 3.1 después. Ninguna tarea anterior los necesita.
- `size` del botón, `single`/`tone` y `--toast-bottom` los crea 5.2, y los usan 6.x y 7.x. Bien.
- `mode` de `AdminLayout` y `return-place.ts` los crea 5.3, y los usan 6.2, 7.1, 7.6 y 7.7. Bien.
- `undoMany` lo crea 6.1, y lo usa 6.5. Bien.
- El 401 de `client-api.ts` (5.2) no puede borrar alturas porque `return-place.ts` nace en 5.3, y ninguna tarea lo asigna (hallazgo 5).
- Las firmas de D1 las crean 1.2 a 1.5, y `PICKUP_PAST` queda en 1.4.
- Todos los nombres de requisito y escenario citados en tasks.md existen en las specs. Todos los requisitos tienen dueño, salvo los dos eliminados.

### [MAYOR] El estado «No encontramos este pedido» no lo construye ninguna tarea
- Viene de: DB-40 y DB-42 (arreglo nuevo)
- Dónde: tasks.md:155 (7.1), tasks.md:179 (7.7), design.md:382
- Qué falla: AO «Each order has its own page» exige el mensaje con enlace a «Pedidos» en tres casos: id inexistente, pedido que el rol no ve (Despacho con un RESERVED) y `?pedido=` que no es uuid.
  - 7.1 no lo nombra, y D11 solo dice «con 404» al hablar del menú.
  - 7.7 redirige solo con uuid y no dice qué pasa en los demás casos. Con `?pedido=abc`, `pedidos.astro` pintaría la lista y el e2e «Old link» de 8.2 fallaría.
  - El escenario «Dispatch opens an unpaid order» no lo cita nadie por nombre. Solo lo cubre la cita parcial de 7.7 («Open from the customer»), que nombra otro escenario del mismo requisito.
- Prueba: apps/admin/src/components/pedidos/OrderDetail.tsx no tiene ningún texto de no encontrado (grep «encontr|404» sin resultados), así que no hay nada que conservar. admin-orders/spec.md:117-133.
- Arreglo: 7.1 suma «`OrderPage` muestra «No encontramos este pedido» con enlace a «Pedidos» cuando la API responde 404, y deja el menú abajo», y cita AO «Dispatch opens an unpaid order». 7.7 cambia a «`pedidos.astro` redirige `?pedido=<valor>` a `/pedidos/<valor>` con cualquier valor; la página muestra el mensaje si no es uuid o da 404».

### [MAYOR] El historial de los pedidos de antes no tiene tarea ni prueba
- Viene de: DB-33 / DB-42 (a medias)
- Dónde: tasks.md:45-47 (2.1), tasks.md:91-92 (3.5), design.md:237
- Qué falla: D7 manda llenar `order_delivery_log` con «preparado» y «entregado» de los pedidos que ya tenían esas horas.
  - 2.1 enumera lo que se construye «tal cual en D7» (CHECK, índices, tipos, reversa) y omite ese relleno. Su «Comprueba» tampoco lo prueba.
  - El nombre «Orders from before» está en dos requisitos de OD (order-delivery/spec.md:24 y :323), y la cita de 2.1 apunta al primero.
  - El escenario del historial (:323-325) solo lo cita 3.5, que prueba con falsos y filas sembradas, sin ejecutar la migración.
  - Si se olvida el relleno, un pedido entregado antes del cambio muestra solo el pago, y ninguna prueba lo detecta.
- Prueba: design.md:237; tasks.md:45-47.
- Arreglo: 2.1 suma «llena `order_delivery_log` con `PREPARED` y `DELIVERED` de los pedidos que ya tenían esas horas (D7)» y, en su «Comprueba», «OD «Each order keeps its delivery history» («Orders from before»): sembrar un `DELIVERED` y un `PREPARED` antes de subir y leer sus entradas después».

### [MAYOR] La prueba de textos de la tienda se rompe y 9.1 no la nombra
- Viene de: DB-33 (a medias)
- Dónde: tasks.md:197 (9.1)
- Qué falla: 9.1 enumera sus pruebas («order-page.test.ts y account-lists.test.ts») y deja fuera apps/shop/src/lib/order-status.test.ts.
  - Esa prueba fija los textos viejos. Con los nuevos de SC (shop-checkout/spec.md:14,18,34) fallan «Listo para recoger» (test:76-79), «Listo para enviar» (83-86) y «Entregado» (93-96).
  - También quedan cortos `isFinalOrder` con `RETURNED` (test:50-51) y la tabla de pasos de test:108, que no tiene `SENT` ni `RETURNED`.
  - Los textos nuevos se escriben en `order-status.ts`, su archivo hermano.
- Prueba: apps/shop/src/lib/order-status.ts:56-77; order-status.test.ts:50-51,76-96,108.
- Arreglo: 9.1 suma `src/lib/order-status.test.ts` a su lista y a «Comprueba»: textos de SENT, TERMINAL y RETURNED, `isFinalOrder` con RETURNED, y paso o modalidad desconocidos que se leen «Pagado».

### [MENOR] `Order` no tiene quién defina `setDelivery`, `setNote`, `setTracking` ni el cierre, y tasks.md:9 queda corta
- Viene de: DB-32 y DB-42 (a medias)
- Dónde: tasks.md:9,31,34-36 y design.md:79-83
- Qué falla:
  - 1.3 agrega «sus métodos en `Order`». 1.4 y 1.5 no dicen lo mismo para `setDelivery(input, by, now)`, nota, seguimiento ni cierre.
  - `Order.setDelivery(mode, address, now)` hoy la llaman 11 veces orders-repository.contract.ts (2.2) y set-delivery.use-case.ts:76 (3.3).
  - tasks.md:9 dice que los grupos 1 y 2 compilan al cerrar 2.3 y lista solo el controlador y los dos `orders.dto*`. En la práctica `set-delivery.use-case.ts` queda roto desde 1.4 hasta 3.3. `list-orders.use-case.ts` queda roto desde 2.3 hasta 3.1 si el filtro `delivery` cambia de tipo, y 2.3 no dice cuál es.
  - Quien compile al cerrar 2.3 verá errores que el plan no anunció.
- Prueba: order.entity.ts:276-281; orders-repository.contract.ts:934,969,980,981,1011; list-orders.use-case.ts:40,101-107.
- Arreglo:
  - 1.4 suma los métodos de `Order` (`setDelivery(input, by, now)`, `setNote`, `setTracking`).
  - 1.5 suma `Order.returnOrder`.
  - 2.2 suma reescribir las llamadas a `setDelivery` del contrato.
  - 2.3 define el tipo del filtro `delivery` como `pending|prepared|delivered|open|closed`.
  - tasks.md:9 completa su lista con `set-delivery.use-case.ts` y `list-orders.use-case.ts`.

### [MENOR] Nadie borra las alturas guardadas cuando la sesión vence (401)
- Viene de: DB-40 y DB-27 (a medias)
- Dónde: tasks.md:123,127; design.md:388,393
- Qué falla: D12 dice que `return-place` «se borra al cerrar la sesión y con un 401».
  - 5.3 solo hace que `SignOutDialog` las borre.
  - 5.2 hace que el 401 guarde ruta y filtro, sin borrar nada, y va antes de que exista `return-place.ts`.
  - Con sesión vencida, las alturas de la persona anterior quedan en `sessionStorage`. Son solo números, sin búsqueda, así que el dato es menor.
- Prueba: apps/admin/src/lib/client-api.ts:56-57 (hoy solo hace `assign` a `/login?next=…`).
- Arreglo: 5.3 hace que `return-place.ts` exporte `clearPlaces()`, modifica `client-api.ts` para llamarlo en el 401 y suma al «Comprueba» «en un 401 se borran las alturas». 5.2 conserva solo «guarda ruta y filtro».

### [MENOR] 7.3 cita un requisito entero y parte de sus escenarios los construyen 7.1 y 7.2
- Viene de: DB-41 (arreglo nuevo)
- Dónde: tasks.md:155-164; admin-orders/spec.md:90-96
- Qué falla: 7.3 cita AO «The delivery is edited from the detail» entero, y tasks.md:6 dice que los requisitos partidos entre tareas indican qué parte va en cada una.
  - «Network error while marking» («Reintentar», el paso no cambia) vive en `useOrderActions` y `ActionBar` (7.1 y 7.2).
  - «Delivery block before payment» y el final de «Add the address» («la acción principal vuelve a «Listo»») dependen de `ActionBar` (7.2).
  - Una prueba de `DeliverySection` o `DeliveryForm` no puede mostrarlos, y ninguna otra tarea cita esos escenarios.
- Prueba: tasks.md:156,160,164.
- Arreglo: 7.3 cita solo «Add the address» (hasta mostrar la dirección), «Address rejected», «Edit after someone delivered», «Order on the road», «Terminal form» y «Appointment choices». 7.1 cita «Network error while marking», y 7.2 cita «Delivery block before payment» y el final de «Add the address».
