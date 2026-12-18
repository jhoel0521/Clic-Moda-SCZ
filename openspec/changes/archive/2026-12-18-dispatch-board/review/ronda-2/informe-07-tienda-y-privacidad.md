LEÍDO: proposal.md, design.md, tasks.md; specs shop-checkout, shop-account-pages, order-delivery, admin-orders (partes), dispatch-board (partes), order-lifecycle; review/ronda-1 (informe, comprobación, resolución). Specs de live-order, long-sessions y las vigentes. Código: `apps/shop/src/lib/{order-status,orders,account-lists}.ts`, `pages/pedido/[id].astro`, `pages/cuenta/pedidos.astro`, `pages/privacidad.astro`, `components/OrderStatusBlock.astro`, `scripts/order-live.ts`, `pages/pedido/[id]/vivo.ts`, pruebas de la tienda; API `orders/application/support/public-order.ts`, `chat-order.ts`, `domain/events/order-events.ts`, `persistence/visible-state.ts`.

CONFIRMADOS: DB-13, DB-17, DB-18, DB-36, DB-40.

A MEDIAS: ninguno.

VEREDICTO: Los cinco están resueltos en el texto y en el código. No encontré textos falsos para la clienta ni datos personales nuevos en respuestas públicas, eventos, registros o direcciones del navegador. Solo quedan dos menores de tareas.

Comprobaciones que respaldan el veredicto:
- **DB-13.**
  - `design.md:111` hace que el `detail` de `DELIVERY_CHANGED` lleve solo nombres de campos.
  - `order-delivery/spec.md:213` hace que un problema distinto reemplace al anterior.
  - El mismo tipo con la misma nota da `SAME`, y `:313` prohíbe copiar dirección, ciudad y teléfono.
  - El escenario «Only the city changes» existe.
  - Las notas sí se copian, pero solo en el historial del personal.
  - Largo: la nota llega a 300 caracteres y el motivo más largo a 17, y `detail` admite 340. Cabe.
- **DB-17.**
  - SAP `:6` y su requisito nuevo coinciden con 9.2 y con `privacidad.astro:51,63-65,137-140`.
  - Dice que quien lleva el paquete recibe nombre, teléfono y dirección o ciudad.
  - La frase `:137-140` («sin nombre, sin teléfono y sin dirección» para quien tiene el enlace) sigue siendo cierta: la respuesta pública de `public-order.ts:36-40,58-62` copia campo por campo y solo suma `deliveryStatus` y `deliveryMode`.
  - Los dos escenarios vigentes de la política siguen en el requisito modificado.
- **DB-18.**
  - Texto «Pedido con devolución... tú eliges» vale para los cinco motivos, porque no culpa a nadie.
  - Coincide con lo que se le dice al personal en `admin-orders/spec.md:250` («Escríbele para acordar si se lo devuelves o queda para otra compra»).
  - «Mis pedidos» usa `orderStatusText(...).title` (`cuenta/pedidos.astro:62`), así que nombra igual, y 9.1 lo prueba en `account-lists.test.ts`.
- **DB-36.**
  - SC «Step the shop does not know» y D13 cubren el fallo real: `PREPARED_TEXT[deliveryMode]` da `undefined` con `TERMINAL` (`order-status.ts:80`) y rompe la página.
  - Los textos de terminal y de «En camino» están en SC, y «Listo para recoger» conserva «Muestra tu código al llegar».
- **DB-40.**
  - Seguimiento solo como enlace con `https:` sin usuario ni clave (AO «Unsafe link», D11).
  - Redirección de `?pedido=` solo con uuid (7.7).
  - La llave de `return-place` va sin `q` (D12).
- **Textos de la tienda, caso por caso.** Todos son ciertos.
  - Recojo sin cita: la frase «Si no tienes cita, escríbenos por WhatsApp» lo cubre.
  - Terminal listo y en camino: valen antes y después de la guía, porque no dependen de ella.
  - Cerrado tras cada motivo: vale.
  - «Entregado» también si fue a domicilio: vale.
  - Modalidad o paso desconocidos: «Pagado» sin línea de entrega.
- **Datos personales.**
  - Eventos: `order.returned` solo lleva campos comunes (`order-events.ts:24-31` no tiene teléfono ni nombres), `returnedBy` y las líneas.
  - Aviso en vivo: `visibleState` solo compara estado, paso y modalidad.
  - `/customer/orders` y `/public/orders/:id` no ganan campos de entrega.
  - `?q=` en la dirección del panel ya existe hoy en `OrdersBoard.tsx:97`. Despacho y Clientas solo lo repiten en el mismo panel, y el enlace externo lleva `noopener noreferrer`. No es hallazgo.

### [MENOR] 9.1 no nombra la prueba que fallará por los textos nuevos
- Viene de: DB-18 / DB-36 (arreglo nuevo de textos)
- Dónde: `tasks.md:9.1` («sus pruebas (`src/pages/order-page.test.ts` y `src/pages/account-lists.test.ts`)»)
- Qué falla: `apps/shop/src/lib/order-status.test.ts` también fija los textos viejos y 9.1 no la nombra. Fallaría en 11.1 y quien construye tendría que descubrirlo.
- Prueba: `order-status.test.ts:78` («Ya puedes recogerlo en el showroom...»), `:85` («Te escribimos por WhatsApp cuando salga.»), `:96` («Ya tienes tu pedido. Gracias por tu compra...»).
- Arreglo: en 9.1, cambiar «sus pruebas (`src/pages/order-page.test.ts` y `src/pages/account-lists.test.ts`)» por «sus pruebas (`src/lib/order-status.test.ts`, `src/pages/order-page.test.ts` y `src/pages/account-lists.test.ts`)». Sumar a «Comprueba»: `order-status.test.ts` con `SENT`, `TERMINAL`, `RETURNED` y una modalidad desconocida.

### [MENOR] «Se borra con un 401» de `return-place` no tiene tarea
- Viene de: DB-40
- Dónde: `design.md:388` frente a `tasks.md` 5.2 y 5.3
- Qué falla: D12 dice que las alturas guardadas se borran al cerrar la sesión y con un 401. 5.3 asigna solo el cierre de sesión (`SignOutDialog`), y 5.2 hace que el 401 guarde ruta y filtro, pero no borra nada. La sesión que vence por 401 deja las alturas en `sessionStorage`. Son solo números, sin datos personales, así que el costo es bajo.
- Prueba: `tasks.md` 5.2 («el 401 guarda ruta y filtro»), 5.3 («`SignOutDialog.tsx` (borra las alturas al salir)»).
- Arreglo: en 5.2, a `client-api.ts`: «el 401 guarda ruta y filtro y borra las alturas de `return-place.ts`». En 5.3, probarlo en `return-place.test.ts` con una llamada que responde 401.
