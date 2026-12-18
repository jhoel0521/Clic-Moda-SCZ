LEÍDO: proposal.md, design.md (entero), tasks.md (1-7, 9-11), dispatch-board/spec.md (entera), case-board/spec.md, líneas de order-delivery/spec.md y admin-orders/spec.md sobre step-back, ronda-1/consolidated_review_report.md y comprobacion.md. Código: lib/polling.ts, lib/client-api.ts, ui/toast.tsx, puntos de contacto de CaseBoard.tsx. resolucion.md no lo leí: comprobé cada hallazgo en el texto del plan.

CONFIRMADOS: DB-23, DB-24, DB-25, DB-30, DB-31, DB-35

A MEDIAS: DB-07 — el tablero y el lote de terminal mandan `at` (tasks.md:133, design.md:363), pero la página del pedido no (tasks.md:155 y admin-orders/spec.md:201 no lo nombran). Va abajo como hallazgo 3.

VEREDICTO: Las reglas de D10 no se contradicen entre sí. Siguiendo el orden de hechos de D10 no encontré una tarjeta en un lugar falso ni un toque que caiga en otro pedido por esas reglas. Quedan 5 hallazgos menores, ninguno bloqueante ni mayor.

Orden de hechos que recorrí (toque, petición, respuesta, lectura en vuelo, reordenar, 500 ms, foco, deshacer, terminal a medias, corte a 10 s):
- Toque con una lectura en vuelo: la lectura espera mientras el dedo está abajo y luego mientras el paso está en vuelo. Después se descarta, porque empezó antes del paso guardado (design.md:366). Consistente.
- Corte a 10 s: el paso abortado no cuenta como guardado, así que la lectura diferida se aplica con datos viejos. La tarjeta vuelve a su columna y la siguiente lectura la corrige. Sin falla.
- «Reintentar» tras un guardado perdido: da SAME, sin error ni duplicado.
- Terminal a medias: una fila que llega a DELIVERED da SAME o un CONFLICT en el deshacer. Los escenarios de spec.md:130-136 lo cubren.
- Foco, 500 ms y aria-disabled no chocan con `inert`, que solo está en las columnas ocultas del teléfono (design.md:348,364).

### [MENOR] El «Deshacer» del mensaje breve puede cambiar de pedido bajo el dedo
- Viene de: arreglo nuevo (mensaje `single`, design.md:372)
- Dónde: design.md:372; dispatch-board/spec.md:101
- Qué falla: con mala señal, la persona marca A-12 y ve «A-0012 listo · Deshacer». Marca A-13 y, antes de que responda, toca el «Deshacer» de A-12. Si la respuesta de A-13 llega justo antes del toque, el mensaje nuevo reemplaza al anterior y el toque deshace A-13.
- Prueba: design.md:372 solo dice «uno nuevo reemplaza al anterior» y que se queda con el dedo o el foco encima. No dice qué pasa con un toque ya empezado.
- Arreglo: añadir a D10 que, si el dedo o el foco están en «Deshacer», el mensaje nuevo espera a que lo suelten, o que el botón de un mensaje recién reemplazado ignora 500 ms.

### [MENOR] La regla de 500 ms no cubre una tarjeta que cambia de botón en su lugar
- Viene de: DB-24
- Dónde: dispatch-board/spec.md:242; design.md:364
- Qué falla: la regla solo se activa si la lectura cambia las tarjetas o su orden. Si Atención cambia la modalidad de un pedido listo, la tarjeta sigue donde estaba y su botón pasa de «Salió» a «Entregado». Quien miró «Salió» toca otra acción y entrega un pedido que no salió. Es deshacible.
- Prueba: design.md:416 («Cambia la entrega ya empacada: sigue "Listo" con la modalidad nueva») y spec.md:242 («cada tarjeta en su lugar»).
- Arreglo: en spec.md:242 y design.md:364, cambiar «cambia de tarjetas o de orden» por «cambia de tarjetas, de orden o del paso que ofrece alguna tarjeta».

### [MENOR] La página del pedido no manda `at` en «Deshacer» ni en «Volver a…»
- Viene de: DB-07, a medias
- Dónde: tasks.md:155,158-159; admin-orders/spec.md:201
- Qué falla: `POST step-back` sin `at` da 422 (order-delivery/spec.md:146). Solo 6.1 y D10 nombran `at`, y son del tablero. Quien construya 7.1 y 7.2 no lee que la página también debe mandarlo.
- Prueba: tasks.md:133 y design.md:363 lo dicen para el tablero. `useOrderActions` (tasks.md:155) y `ActionBar` (tasks.md:159) no.
- Arreglo: en 7.1, tras «el corte a los 10 s», añadir: «`step-back` manda `from` y `at` con la hora del paso que trae el pedido leído». En admin-orders/spec.md:201, tras «ofrece "Deshacer"», añadir: «y volver un paso envía la hora del paso que se vio».

### [MENOR] El grupo de terminal no dice si el lote se fija al tocar «Llevar los N»
- Viene de: DB-30
- Dónde: dispatch-board/spec.md:112; design.md:370-371
- Qué falla: «Llevar los N» envía una petición tras otra, y con mala señal cada una tarda hasta 10 s. Si la persona desmarca una fila que aún no salió, el resultado depende de cómo se construya: si el lote se lee en vivo, la fila se queda; si se fijó al tocar, sale igual.
- Prueba: design.md:371 solo habla de las casillas antes del toque y de un pedido nuevo «mientras eliges» (spec.md:142).
- Arreglo: añadir en spec.md:112: «El lote queda fijado al tocar "Llevar los N"; durante el envío las casillas y el botón llevan `aria-disabled` y las filas pendientes dicen "Esperando"».

### [MENOR] «Deshacer» devuelve la tarjeta «a su lugar» sin decir cuál
- Viene de: DB-24
- Dónde: design.md:368; dispatch-board/spec.md:242
- Qué falla: «su lugar» es la posición vieja, pero entre el paso y el «Deshacer» una lectura puede haber quitado o sumado tarjetas en esa columna. El builder tiene que adivinar si es un índice, el vecino de arriba o el final.
- Prueba: design.md:368 («la devuelve a su lugar») frente a «las nuevas entran al final» (spec.md:242).
- Arreglo: añadir en design.md:368: «su lugar es debajo de la tarjeta que estaba encima al salir; si ya no está, al final».
