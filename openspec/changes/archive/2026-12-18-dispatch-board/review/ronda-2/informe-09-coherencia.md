LEÍDO: proposal.md, design.md, tasks.md, las 8 specs, review/ronda-1/resolucion.md y comprobacion.md, y los hallazgos DB-18, 22, 35, 38 y 43 del informe consolidado. Comparé con las specs vigentes de order-delivery, admin-orders, order-desk, order-lifecycle, case-board, shop-checkout, shop-account-pages y data-retention, y con los deltas de live-order y long-sessions. También miré nav.ts y order-events.ts. No corrí nada.

CONFIRMADOS: DB-18, DB-35, DB-38.
A MEDIAS: DB-22 — la tabla de D8 se copió bien en las specs, pero el boceto de D8 sigue con «Camino» y no dice qué línea de pasos muestra un pedido cerrado (hallazgo 2).
A MEDIAS: DB-43 — «hasta 14 días» queda ambiguo entre OD y AO (hallazgo 3). Al reescribir «The delivery is edited from the detail» se perdió «cancelado ni rechazado» (hallazgo 4).
VEREDICTO: El plan es coherente: plazos, números y nombres coinciden en los 11 archivos y los requisitos MODIFIED/REMOVED conservan lo vigente. Quedan 5 menores de claridad, sin bloqueantes ni mayores.

Lo que comprobé sin hallazgo:
- Plazos y números coinciden en todos los archivos: 10 s del paso, 3 s del toque, 500 ms de la columna, 2 minutos sin tocar, 10 minutos del ingreso, 300 pedidos (LIMIT 301), 1024 px, y avisos de 2 h, 3 h y 5 días.
- La tabla de nombres de D8 y las specs (DB, AO, SC) dicen lo mismo en pestañas, botones, «Llevar los N», columnas vacías y filtros de «Pagados».
- Las «diez rutas» de OL son exactamente las del D5.
- El escenario «la base rechaza los diez» corresponde uno a uno con los CHECK de D7. Los largos de columna caben (TERMINAL en varchar(8), CUSTOMER_DECLINED en 20, teléfono en 16).
- El menú del teléfono con MOBILE_NAV_MAX=5 da las dos vistas que dice CB. Despacho ve 5 enlaces sin «Más». Atención y Gerente ven Casos, Pedidos, Despacho e Inventario, y «Clientas» queda en «Más».
- El único escenario vigente que se pierde sin sustituto es «Receiver named in the dialog». REMOVED lo declara y el diálogo ya no existe.
- order-lifecycle:29 ya exige 422 al crear con otra modalidad, y OD «New orders ask only…» lo ratifica. La retención borra el pedido entero, así que las columnas nuevas no quedan huérfanas. Los requisitos de live-order y long-sessions sobre /privacidad y «estado final» no chocan.

Recorrido de un día (recojo con cita, Yango, terminal y las 30 filas de D14): en ninguna la persona queda sin saber qué hacer. Despacho no puede cerrar con devolución y la página le dice qué ofrecer por el chat.

### [MENOR] El título de «Despacho» en el teléfono: oculto en D9, visible en el boceto y en 6.4
- Viene de: DB-19 (arreglo)
- Dónde: design.md:339 («El título va sr-only»); design.md:257 (el boceto pinta «Despacho [buscar] [filtro]»); tasks.md:145 («en la misma fila que el título»).
- Qué falla: D9 oculta el título pero el boceto y 6.4 lo dan por visible. Quien construya tiene que adivinar cuál manda, y de eso depende el ancho de la fila y si caben dos tarjetas a 360 × 740.
- Prueba: las tres citas de arriba.
- Arreglo: en 6.4, cambiar «en la misma fila que el título» por «en una sola fila, con el título solo para lectores de pantalla». En el boceto de D8, poner «[buscar] [filtro]» sin «Despacho».

### [MENOR] El boceto sigue con «Camino» y la página de un pedido cerrado no dice qué línea de pasos muestra
- Viene de: DB-22 (a medias)
- Dónde: design.md:262 («Camino»); admin-orders/spec.md:136 («The page shows where the order is»).
- Qué falla: la tabla de D8 dice «En camino» y el boceto no se actualizó. El requisito lista cuatro pasos y no dice qué pasa con un RETURNED ni con un pedido sin pagar.
- Prueba: design.md:306-322 («Una sola tabla para todas las pantallas»).
- Arreglo: en el boceto, «En camino». Al final de la primera frase del requisito: «En un pedido cerrado con devolución, la línea termina en «Cerrado con devolución» en lugar de «Entregado»».

### [MENOR] «Hasta 14 días» se puede leer por hora o por día
- Viene de: DB-43 (a medias)
- Dónde: order-delivery/spec.md:184 («hasta 14 días después»); admin-orders/spec.md:112 («de hoy a 14 días»); tasks.md:18 y 20.
- Qué falla: un miércoles a las 16:10 el formulario ofrece el día 14 hasta las 22:00, que es 14 días y casi 6 horas después. Si el VO cuenta por hora, la API da 422 a una hora que la pantalla ofrece. Si cuenta por día, el requisito de OD está mal escrito.
- Prueba: las cuatro citas de arriba. La prueba «a 14 y a 15 días» de 1.1 no fija el borde.
- Arreglo: en OD: «hasta el día 14 contado desde hoy, en hora de La Paz». En 1.1: «a las 22:00 del día 14 vale; a las 8:00 del día 15, 422».

### [MENOR] Al reescribir «The delivery is edited from the detail» se perdió «cancelado ni rechazado»
- Viene de: DB-43 (a medias)
- Dónde: admin-orders/spec.md:80 («hasta que se entrega o se cierra»). La vigente decía «mientras el pedido no esté entregado, cancelado ni rechazado».
- Qué falla: un pedido CANCELLED o REJECTED ya no está nombrado y OD (order-delivery/spec.md:71) responde 409 para esos dos. La pantalla podría ofrecer «Cambiar» a un pedido cancelado y recibir siempre un error.
- Prueba: openspec/specs/admin-orders/spec.md (requisito «The delivery is edited from the detail») contra el texto de hoy.
- Arreglo: «hasta que se entrega, se cierra con devolución, se cancela o se rechaza».

### [MENOR] `?pedido=` con un valor que no es uuid: no se dice dónde se lee el mensaje
- Viene de: DB-40 (arreglo)
- Dónde: admin-orders/spec.md:129 («lee «No encontramos este pedido»»); design.md:382 y tasks.md:179 («redirige solo si es un uuid»).
- Qué falla: si no redirige, la persona se queda en /pedidos, que no tiene dónde mostrar ese mensaje. Quien construya tiene que decidir entre un aviso en la lista o redirigir a /pedidos/<valor>.
- Prueba: las tres citas de arriba.
- Arreglo: «Si no es un id de pedido, /pedidos redirige a /pedidos/<ese texto>, que lee «No encontramos este pedido»».
