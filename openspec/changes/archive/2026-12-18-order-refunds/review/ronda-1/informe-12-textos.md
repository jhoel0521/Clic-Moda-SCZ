LEÍDO: proposal.md, design.md (D7, D8, D9), tasks.md, specs admin-orders y shop-checkout, apps/shop/src/lib/order-status.ts, apps/admin/src/components/pedidos/ (ReturnDialog.tsx, ActionBar.tsx), apps/admin/src/lib/delivery-steps.ts y .ux/standard/users.md.
No comprobado: users.md no tiene ningún término sobre devoluciones de dinero, así que no hay glosario con el que comparar «Por devolver» ni «Registrar devolución». Solo trae «Devolver al agente», que es otra cosa y comparte la raíz «devolver». No leí las specs order-refunds ni order-delivery, y de ahí salen textos que no revisé.

VEREDICTO: Los textos de la clienta son cálidos, pero prometen «completo» cuando el plan permite devolver menos. En el panel, «Devolución» nombra a la vez el cierre del pedido y el dinero, y tres botones sobre la misma acción tienen tres nombres. Hay varios textos de ventana que se pueden leer de dos maneras.

### [MAYOR] La clienta lee «completo» y después «Te devolvimos Bs 250» sin explicación
- Dónde: specs/shop-checkout/spec.md:30,126 (promete «te lo devolvemos completo»); design.md:37 y specs/admin-orders/spec.md:78-80 (permiten devolver menos).
- Qué falla: Ana pagó Bs 280. El equipo acordó una rebaja por chat y registra Bs 250. La página le dijo «completo» y ahora le dice «Te devolvimos Bs 250,00 el 17/12.». Parece que le descontaron algo a escondidas. Pasa igual con una PAIRS: «completo» no dice de qué.
- Prueba: la nota de la rebaja solo sale en las rutas del personal (design.md:334), así que la clienta no la ve.
- Arreglo: cambiar «completo» por «Tu dinero está seguro y te lo devolvemos. Te escribimos por WhatsApp para coordinarlo; si prefieres, escríbenos tú con tu código.». Cuando la devolución DONE sea menor que el monto, añadir «Es lo que acordamos por WhatsApp.» después de «Te devolvimos Bs 250,00 el 17/12.». Hace falta un campo público nuevo, por ejemplo `partial: boolean`, que no revele la nota.

### [MAYOR] «Devolución» nombra tres cosas distintas y «Devolver dinero» sugiere que el sistema paga
- Dónde: design.md:261-273; specs/admin-orders/spec.md:17,24,71,90,113.
- Qué falla: «Cerrar con devolución» cierra el pedido y los pares vuelven a la venta. El bloque «Devolución» habla del dinero. «Registrar devolución» anota dinero que ya se pagó. «Devolver dinero» solo abre una deuda. Quien toca «Devolver dinero» al final de la página puede creer que ahí se paga; su ventana se titula igual y la de registrar dice «esta pantalla no envía nada», así que se confunden entre sí. Una persona nueva o de Despacho no distingue «Registrar devolución» de «Cerrar con devolución».
- Prueba: el código vigente usa «con devolución» solo para el cierre (ReturnDialog.tsx:160, useOrderActions.ts:512). El plan reutiliza la palabra para el dinero.
- Arreglo, textos exactos:
  - Título del bloque: «Devolución» -> «Dinero por devolver» (vacío o con todo devuelto: «Dinero devuelto»).
  - Botón del bloque: «Registrar devolución» -> «Ya devolví el dinero».
  - Título de la ventana de registro: «Registrar devolución» -> «Anotar el dinero devuelto».
  - Botón del pie de página: «Devolver dinero» -> «Devolver una parte». Título de su ventana: «Devolver una parte del dinero».
  - «Cerrar con devolución» queda igual.
  - Hay que cambiar las specs, D7, las tareas 6.1 a 6.3 y los nombres de escenarios que los citan.

### [MAYOR] La misma acción tiene tres nombres, y «Dejar por devolver» se lee como «posponer»
- Dónde: specs/admin-orders/spec.md:46,152,161; design.md:250,278.
- Qué falla: quitar una devolución aparece como el enlace «No hay nada que devolver», como el botón «Quitar devolución» y como el estado «No había nada que devolver». El enlace parece una afirmación, no una acción. «Dejar por devolver», el botón de la ventana de abrir, parece «lo dejo para después» y en realidad crea la deuda. «Corregir» no dice que vuelve a «Por devolver».
- Arreglo, textos exactos:
  - Botón de la ventana de abrir: «Anotar Bs 200,00 por devolver» (con monto, igual que «Ya devolví Bs 280,00»).
  - Enlace del bloque y título de su ventana: «No hay nada que devolver».
  - Botón de confirmar: «Sí, no hay nada que devolver» (en lugar de «Quitar devolución»). El escenario Remove without a reason y la tarea 6.2 deben citarlo.
  - Botón en una devuelta: «Corregir: volver a Por devolver».

### [MAYOR] Dos mensajes de ventana confunden el verbo «volver» y no dicen qué botón tocar
- Dónde: specs/admin-orders/spec.md:32,130,126,122.
- Qué falla: «vuelve el pedido a Listo y ciérralo desde ahí» se lee como una orden o como «el pedido regresa». «el par se devuelve cuando llegue o si vuelves un paso» no dice cuál paso ni cuál botón. En el caso de un solo par la spec dice «dice que para devolverlo se cierra con devolución», sin el texto.
- Prueba: el botón real es «Volver a Listo» (apps/admin/src/lib/delivery-steps.ts:150,173).
- Arreglo, textos exactos:
  - «Va en camino: ningún par vuelve a la venta. Si el par ya volvió, toca «Volver a Listo» y ciérralo desde ahí.»
  - «Va en camino: no se puede apartar un par ahora. Hazlo cuando llegue o toca «Volver a Listo».»
  - «Es el único par: para devolverlo, usa «Cerrar con devolución».»
  - «Si no sale ningún par, usa «Cerrar con devolución».»

### [MAYOR] El aviso de «otra persona ya registró» no dice qué hacer si el dinero salió dos veces
- Dónde: specs/admin-orders/spec.md:107; design.md:319.
- Qué falla: «Si tú también devolviste el dinero, escríbele a la clienta» no dice qué escribirle. La clienta ya recibió el dinero dos veces y el equipo pierde ese dinero. Quien lo lee en el celular no sabe qué sigue.
- Arreglo: «Otra persona ya registró esta devolución. Si tú también devolviste el dinero, ella lo recibió dos veces: avisa al Gerente para ver cómo se arregla.»

### [MENOR] Textos de la clienta con tono de trámite, y un caso sin salida
- Dónde: specs/shop-checkout/spec.md:141,152,138; design.md:290-292.
- Qué falla: «Además, tienes una devolución: …» es lenguaje de trámite y no dice de qué. «Devolución en curso» en «Mis pedidos» es igual de frío y convive con «Pedido con devolución» como segundo nombre de lo mismo. En un pedido RETURNED con la devolución quitada (VOID, caso design.md:317) la página dice «Pedido con devolución» y «Si tienes alguna duda…»: nadie le dice que no hay dinero por devolver. El cierre RETURNED agradece sin reconocer que el pedido no se pudo cumplir.
- Arreglo, textos exactos:
  - DUE en un pedido que no es RETURNED: «Además, te vamos a devolver una parte de tu dinero. Te escribimos por WhatsApp para coordinarlo.»
  - «Mis pedidos» con DUE: «Te devolvemos tu dinero»; con solo DONE: «Dinero devuelto» (queda).
  - RETURNED con solo VOID: «No hay dinero por devolver en este pedido. Si tienes alguna duda, escríbenos por WhatsApp con tu código.»
  - RETURNED con DONE: «Sentimos que esta vez no se pudo. Gracias por tu confianza: aquí estamos cuando quieras tu próximo par.»

### [MENOR] «No debes dinero a nadie» y «Pedirle su QR» chocan con el tono y con los medios de pago
- Dónde: specs/admin-orders/spec.md:61,88; design.md:264,274.
- Qué falla: «No debes dinero a nadie» suena a deuda personal de quien lee. El mensaje del chat da por hecho que la clienta tiene QR, pero el registro también ofrece transferencia y efectivo (design.md:189, spec.md:91): una clienta que pagó en efectivo recibe un mensaje que no le corresponde. El texto del motivo UNUSED («Pagó un pedido cancelado» o «Pagó un pedido que no se pudo apartar») no cubre un pedido vencido, aunque confirmClosed también abre UNUSED (design.md:120). No comprobé qué estados cierra confirmClosed.
- Arreglo, textos exactos:
  - Lista vacía: «No hay dinero por devolver».
  - Mensaje del chat: «Hola Ana, te escribimos por tu pedido A-0012. Para devolverte tu dinero, mándanos por aquí tu QR o dinos cómo prefieres recibirlo.»
  - Motivo UNUSED de un pedido vencido: «Pagó un pedido vencido».
