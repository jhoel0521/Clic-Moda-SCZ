LEÍDO: proposal.md, design.md, tasks.md, specs/admin-orders/spec.md (más openspec/specs/admin-orders/spec.md), review/ronda-1/*. Código: OrderDetail.tsx, DeliveryBlock.tsx, OrdersBoard.tsx, CustomersBoard.tsx, CaseBoard.tsx, CaseCard.tsx, lib/orders.ts, lib/client-api.ts, lib/proxy-paths.ts, middleware.ts, login.astro, session.ts, AdminLayout.astro, get-order.use-case.ts.

CONFIRMADOS: DB-12, DB-22, DB-27, DB-28, DB-29 (con los menores de abajo).

A MEDIAS:
- DB-40 — `?pedido=` con un valor que no es uuid ya no muestra «No encontramos este pedido» en ningún lado.
- DB-42 — dos piezas de DeliveryBlock siguen sin dueño: cuándo se oculta el bloque y a dónde va el foco tras «Entregado».

VEREDICTO: la mecánica de «volver» funciona en todos los orígenes. Falta un mensaje que ninguna pieza muestra y dos reglas de la ventana vieja que nadie recibió; no hay bloqueantes.

Recorrido de «volver» con D12:
- Tablero: el referrer es /despacho?… y history.back() vuelve a esa dirección. Funciona.
- Lista con filtro y búsqueda: OrdersBoard.tsx:92-98 ya guarda todo con replaceState, así que el referrer lleva grupo, q y pagina. Funciona.
- Ficha de clienta: el referrer es /clientas?q&pagina&ficha=<id> y back() vuelve ahí. Si la clienta ya no está en la página leída, se ve la lista sin ficha. Funciona.
- Caso: el referrer es /casos?caso=<id> (CaseBoard.tsx:187-196); vuelve al mismo caso y «atrás» no regresa al pedido. Funciona.
- Pestaña nueva: el referrer llega y history.length es 1, así que navega al destino. Funciona.
- Enlace de fuera: el referrer viene vacío o de otro origen, así que va al destino por defecto. Funciona.
- Después de recargar: el referrer y la entrada anterior del historial se conservan, así que back() sigue valiendo. Funciona.
- Sesión vencida y reingreso: la ruta es /login?next=…, luego location.assign(next), y el referrer queda como /login. Cae en «Despacho» o «Pedidos» sin filtro ni altura (la altura se borra con el 401). «Atrás» desde ahí vuelve al pedido. Es coherente con D12, pero ningún escenario lo dice.

### [MAYOR] `?pedido=` que no es uuid: ninguna pieza dice «No encontramos este pedido»
- Viene de: DB-40
- Dónde: specs/admin-orders/spec.md:129; design.md:382; tasks.md:179 (7.7)
- Qué falla: la spec exige que /pedidos?pedido=<no-id> diga «No encontramos este pedido». D11 y 7.7 solo redirigen si es uuid, y si no, no hacen nada: la persona queda en la lista sin mensaje, y la prueba «Old link» de 8.2 no se puede cumplir. Además OrdersBoard.tsx sigue leyendo y escribiendo `pedido` en la dirección, y el grep «?pedido=» de 7.7 no lo encuentra porque ahí es params.get('pedido').
- Prueba: OrdersBoard.tsx:41 (`pedido` en View) y :60 (params.set('pedido')).
- Arreglo: en 7.7 añade «con un pedido= que no es uuid, pedidos.astro pasa notFound a OrdersBoard, que muestra «No encontramos este pedido» con un enlace a «Pedidos»». En 7.6 añade «OrdersBoard deja de leer y escribir pedido». Cambia el grep de 7.7 a uno que busque `pedido` en esos archivos.

### [MENOR] Dos reglas de DeliveryBlock quedaron sin dueño
- Viene de: DB-42
- Dónde: tasks.md 7.2 y 7.3 (líneas 158-164); specs/admin-orders/spec.md:201-205
- Qué falla: (1) isVisible (DeliveryBlock.tsx:299-300) oculta el bloque en CANCELLED y REJECTED, y antes del pago a quien no opera; el plan solo cubre «antes del pago» para el operador (AO:94-96), y 7.3 no menciona la regla, así que se vería «Entrega» en pedidos cancelados. (2) useFocusAfter (DeliveryBlock.tsx:262-271) manda el foco al texto del paso cuando ya no hay acción siguiente; la spec dice «lleva el foco a la acción siguiente» (AO:201), pero tras «Entregado» no existe y el foco se pierde en body porque el botón de la barra se desmonta.
- Arreglo: en 7.3 añade «DeliverySection no se muestra en CANCELLED ni REJECTED, ni antes del pago a quien no opera». En AO:201, después de «a la acción siguiente», añade «o, si ya no hay, al texto del paso».

### [MENOR] El destino por defecto manda a «Despacho» un pedido que el tablero no muestra
- Viene de: DB-27
- Dónde: design.md:390 y :393; specs/admin-orders/spec.md:174,185
- Qué falla: «Despacho con un PAID» incluye los entregados y cerrados con devolución; quien abre uno por enlace directo cae en un tablero donde ese pedido no está. Además «client-api.ts guarda la ruta con su filtro» (D12:393) no dice dónde; hoy client-api.ts:57 pone solo pathname en `next`.
- Arreglo: en D12 y AO:174 cambia a «/despacho con un PAID sin entregar ni cerrar; /pedidos con los demás». En D12:393: «con 401, client-api.ts pone en next la ruta con su consulta».

### [MENOR] Nombre del primer paso inconsistente y boceto con «Camino»
- Viene de: DB-22
- Dónde: design.md:261 y :312; specs/admin-orders/spec.md:136,201
- Qué falla: la tabla única de D8 no lista «Pagado», pero la línea de pasos (AO:136) y la fila (AO:65) lo usan; el mismo paso es «Pagado» en la línea y «Por preparar» en «Volver a…». El boceto D8:261 dice «Camino / Entreg.» frente a «En camino» / «Entregado» de spec y tabla, y quien construya puede copiar el boceto.
- Arreglo: en la fila «Paso» de D8 añade «Línea de la página: «Pagado», «Listo», «En camino», «Entregado». El primer paso se llama «Por preparar» en «Volver a…» y en la columna». En el boceto rotula «Pagado Listo En camino Entregado».

### [MENOR] El enlace de arriba usa document.referrer, que el servidor no conoce
- Viene de: arreglo nuevo (DB-27)
- Dónde: tasks.md:155 (7.1); design.md:390
- Qué falla: OrderPage es una isla client:load. Si el enlace se calcula en el render, en el servidor `document` no existe y revienta; si se protege con typeof document, la hidratación deja el href del servidor porque React no corrige atributos distintos. Tampoco se sabe qué destino poner mientras el pedido no ha cargado (depende de PAID).
- Arreglo: en 7.1 añade «el destino se calcula en un efecto, después de montar y de leer el pedido; hasta entonces el enlace dice «‹ Pedidos»».

Nada de OrderDetail.tsx ni DeliveryBlock.tsx queda sin dueño, salvo lo anotado. Tienen dueño: avisos de venta retenida, «Apartado hasta», «Abrir chat» con su pista, «Confirmando…» y sus 30 s, el texto del 409, la dirección bajo su campo con foco, «Reintentar» sin conexión, el anuncio a lectores de pantalla y «Cancelar pedido» con su mensaje. «Volver a Preparados» pasa al enlace de arriba. Las rutas orders/... ya pasan por proxy-paths.ts:4-5. El middleware no necesita cambios: /pedidos/<id> ya recibe no-store y el next con consulta.
