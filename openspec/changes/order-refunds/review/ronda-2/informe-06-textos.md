INFORME: 06-textos
LEÍDO: review/ronda-2/instrucciones.md, agents/style.md, design.md (entero), proposal.md, tasks.md, specs/admin-orders, shop-checkout, shop-account-pages y order-refunds (enteras), review/ronda-1/consolidated_review_report.md (entero). En el código: apps/shop/src/lib/order-status.ts:30-99 y 103, apps/shop/src/pages/privacidad.astro (grep), apps/admin/src/lib/delivery-steps.ts:150 y 173 (grep).
CONFIRMADOS: OR-24, OR-36, OR-38, OR-05, OR-16, OR-20, OR-23. Los textos repetidos entre archivos coinciden letra por letra, salvo los pares del hallazgo 5. En el plan no quedan «Devolver dinero», «Dejar por devolver», «Quitar devolución», «No debes dinero», «completo», «a tu favor», «a su favor» ni «Otra persona ya registró». Las únicas apariciones de «a favor» son las prohibiciones. «Volver a Listo» es el botón real (`delivery-steps.ts:150`, `:173`).
A MEDIAS: OR-21 — el RETURNED y el CANCELLED quedaron bien, pero un REJECTED con su única devolución quitada sigue diciendo «No se te cobró nada» (hallazgo 1).
VEREDICTO: Los textos de la clienta y del equipo están bien arreglados. Quedan 6 menores, y ninguno rompe el cambio ni mueve dinero. El más importante es el 1, porque le dice a una clienta algo falso en un caso que el propio plan crea.

### [MENOR] Un REJECTED con la devolución quitada le dice a la clienta «No se te cobró nada» aunque pagó
- Viene de: OR-21
- Dónde: specs/shop-checkout/spec.md:49-50 y :118; design.md:344-351 y :387; apps/shop/src/lib/order-status.ts:42
- Qué falla: la vista pública no lleva las `VOID` (design.md:181). Un REJECTED cuya `UNUSED` se quitó con «Ya devuelto antes del cambio» (D9, fila de los cancelados o rechazados de antes) llega con cero devoluciones. La página usa entonces el texto de hoy, «No se te cobró nada. Mira el catálogo…». La clienta pagó y ya se le devolvió, así que el texto es falso. Además rompe el MUST NOT de shop-checkout:118: «decir que no se le cobró si hubo un pago». Pasa en la revisión del día de la publicación y en cualquier REJECTED con pago confirmado y devolución quitada.
- Prueba: `order-status.ts:42`; SC :49 «REJECTED y no tiene devoluciones … que no se le cobró nada»; design.md:181.
- Arreglo: elegir una de dos. (a) Para un REJECTED de antes del cambio que ya se devolvió, el equipo no usa «Quitar»: la clienta lo lee en WhatsApp, y se agrega a Risks: «[Un REJECTED con pago cuya devolución se quitó dice «No se te cobró nada»] → Se acepta; el equipo no quita los rechazados ya devueltos y le escribe a la clienta.» (b) La vista pública marca que hubo pago (un booleano), y con él el REJECTED omite «No se te cobró nada».

### [MENOR] «El pedido sale con 1 par» es falso cuando el par se aparta después de la entrega
- Viene de: no visto antes
- Dónde: design.md:271-273 (boceto de la hoja); specs/admin-orders/spec.md:223
- Qué falla: es el único texto previsto para la hoja de apartar: «Hay que devolverle Bs 200,00 a Ana. El pedido sale con 1 par.» El plan permite apartar en un pedido `DELIVERED` (AO:242, OR «Returned after delivery»). Ahí el pedido ya salió, y el texto lo contradice. Nadie define otra frase.
- Prueba: AO:223 contra AO:242 y design.md:365 («el pedido sigue «Entregado»»).
- Arreglo: agregar a AO:241-243 y a D7 el texto del entregado: «Hay que devolverle Bs 200,00 a Ana.», sin la segunda frase, o «Ya recibió el pedido: solo falta devolverle el dinero del par.»

### [MENOR] «El pedido ya salió sin ese par» es falso si el pedido se cerró o se canceló
- Viene de: OR-16
- Dónde: design.md:318; specs/order-refunds/spec.md:238 y :244-246
- Qué falla: al quitar una `PAIRS` abierta antes de la entrega, el 409 es `ORDER_TRANSITION_CONFLICT` en «otro paso». Un pedido con «Cerrar con devolución» (`RETURNED`) también cae ahí, y el texto dice «ya salió», que es falso: se cerró. La fila se llama «Quitar un par», que se lee como sacar el par del pedido, el sentido contrario al glosario (apartar es sacarlo). Además, la fila de design.md:315 dice «Tu registro se guardó…» para «Registrar o quitar», y una quita no es un registro.
- Prueba: design.md:318, :315; spec order-refunds :238.
- Arreglo: nombrar la fila «Quitar la devolución de un par» y poner el texto «Ese pedido ya no puede recibir el par: hay que devolver su dinero.» En la fila de :315, cambiar «Tu registro se guardó» por «Lo que hiciste se guardó».

### [MENOR] El 422 de `amountCents` dice «lo que se debe», y al abrir «Otro motivo» no se debe nada todavía
- Viene de: OR-27
- Dónde: tasks.md:69 (3.1; 3.2 la reutiliza en :73)
- Qué falla: el mismo texto sirve para registrar y para abrir. Al abrir una `EXTRA` el tope es Bs 20.000,00 (`REFUND_MAX_CENTS`, design.md:98), y «lo que se debe» no existe aún. Quien teclea Bs 25.000 lee un tope que no puede ubicar.
- Prueba: tasks.md:69 contra spec order-refunds:112, que fija «de 1 a 2.000.000 centavos».
- Arreglo: dos textos. Al registrar: «Escribe un monto entre Bs 0,01 y lo que se debe.» Al abrir: «Escribe un monto entre Bs 0,01 y Bs 20.000,00.»

### [MENOR] Pares de textos que no coinciden
- Viene de: arreglo nuevo
- Dónde y qué falla:
  - AO:196 «Elige cómo lo devolviste» y tasks.md:69 «Elige cómo lo devolviste.»: difieren en el punto final.
  - AO:282 «Escribe por qué» y tasks.md:69 «Escribe por qué, en 300 letras o menos.»: el mismo error de `note` con dos textos.
  - design.md:292 «1 de 2 · Mocasín 37 café» y design.md:299 / AO:255 «Mocasín 37 café, 1 de 2»: dos órdenes con sentidos distintos. En el bloque es «1 par de 2», y en la casilla es «el par n.º 1».
  - proposal.md:17 «Dinero devuelto» y el panel «Devuelto» (AO:173 y :192).
  - AO:21 (escenario «Dispatch opens Orders») omite «Anotar dinero por devolver», que AO:17 y :25 sí nombran.
  - design.md:88 dice que una `VOID` va «Solo en el historial», pero AO:274 y design.md:308 muestran la última quitada con «Corregir».
- Arreglo:
  - Poner el mismo texto en AO:196, AO:282 y tasks.md:69. Propuesta: «Elige cómo lo devolviste.» y «Escribe por qué, en 300 letras o menos.»
  - Bloque: «1 de 2 pares · Mocasín 37 café». Casilla: «Par 1 de 2 · Mocasín 37 café».
  - proposal.md:17 → «Devuelto».
  - AO:21 → sumar «ni «Anotar dinero por devolver»».
  - design.md:88 → «Solo en el historial, salvo la última que queda».

### [MENOR] Glosario: «apartar» tiene dos sentidos en textos que lee el equipo, y «anotar» y «estado» no coinciden con su definición
- Viene de: OR-36
- Dónde: design.md:26-33, :88, :291, :320; specs/admin-orders/spec.md:10 y :235; proposal.md:59; design.md:37 y :409
- Qué falla:
  - «Apartar un par» es sacarlo del pedido (glosario). Pero design.md:291 muestra en el bloque «Pagó un pedido que no se pudo apartar», que es reservar, el sentido de la tienda («Apartado», «Estamos apartando tus pares»; AO:10 «pedidos apartados»). Mientras tanto, el botón se llama «Anotar dinero por devolver», y los textos de AO:235 y design.md:320 dicen «ahora no se puede apartar un par». Ninguna etiqueta de la pantalla usa «apartar» para ese gesto.
  - «Anotar» sirve para cuatro cosas: el «pago anotado» del glosario; «Anotar dinero por devolver» (abrir); «Solo se anota la devolución» (design.md:37) y «la pantalla anota lo que una persona ya devolvió» (proposal.md:59), que es registrar; y «Antes se anotan los códigos» (design.md:409), que es apuntar en papel.
  - El glosario dice que «estado» es `status` (el del pedido), pero la misma sección y D1 llaman «estado» al `status` de la devolución («tres estados»).
- Arreglo: cambiar solo los textos de la pantalla. design.md:320 y AO:235 → «ahora no se puede anotar un par que no sale»; design.md:291 → «Pagó un pedido que no se pudo reservar». En el glosario agregar «**Registrar** es pasar una devolución a `DONE`; **anotar dinero por devolver** es abrirla.» y «**Estado** es `status`, del pedido o de la devolución, según se diga.» En proposal.md:59 y design.md:37 cambiar «anota» por «registra» donde se habla de lo que ya se devolvió.
