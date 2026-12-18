# Proposal

## Why

Hoy un pedido se puede cerrar con devolución o cancelar con el pago anotado, pero nada dice si el dinero ya volvió a la clienta: depende de que alguien se acuerde. Además, los textos le ofrecen dejar el dinero «a tu favor», y la tienda no quiere retener dinero de nadie.

Completa la parte 2, «Almacén y despacho», de «Lo que sigue: pedidos, chat y cobro» en `openspec/ROADMAP.md`. Se publica junto con `dispatch-board`.

## What Changes

**La regla**

- Toda devolución es en dinero. No hay saldo, crédito ni nota a favor. Si ella quiere otro par, hace un pedido nuevo.

**Cada devolución tiene su estado**

- «Por devolver» → «Dinero devuelto». Va aparte del estado del pedido y del paso de la entrega.
- **Nace sola** en dos casos: al cerrar con devolución y cuando un pedido cancelado o rechazado tiene un pago anotado.
- **La abre una persona** en otros dos: un par que no sale o que ella devolvió, y otro motivo (pagó dos veces, una rebaja por un detalle, el resto de una devolución en dos partes).
- **Se registra** cuánto, por dónde (QR, transferencia o efectivo), quién y cuándo. El sistema no mueve dinero: lo devuelve una persona y después lo anota.
- **Se corrige:** un registro equivocado vuelve a «Por devolver». Si no había nada que devolver, se anota el motivo. Todo queda en el historial.

**Un par suelto**

- Si pagó dos pares y sale uno, el otro pasa a devolución y desaparece del tablero: el almacén prepara solo el que va.
- Si devuelve un par que ya recibió, el pedido sigue «Entregado». Ya no hay que volver el pedido hasta «Listo» para cerrarlo.
- Si se marca «Vuelve a la venta», el par vuelve solo al inventario.

**Panel**

- Pestaña «Por devolver» en «Pedidos», con su número: primero la más antigua, y en aviso la que no se devolvió el mismo día.
- Bloque «Devolución» en la página del pedido, con el botón para registrarla y el chat para pedirle su QR.

**Tienda**

- La página del pedido dice que su dinero está seguro y se lo devolvemos, y después «Te devolvimos Bs 280,00 el 17/12.». Un pedido cancelado o rechazado con pago deja de decir solo «Cancelado» o «no se te cobró nada».
- Se quita la oferta de dejar el dinero a favor, en la tienda y en el panel.

## Capabilities

### New Capabilities

- `order-refunds`: cuándo se debe dinero, sus estados, registrar, corregir y quitar una devolución, los pares sueltos que vuelven y quién puede hacerlo.

### Modified Capabilities

- `order-delivery`: cerrar con devolución deja el dinero por devolver y no cuenta los pares que ya se apartaron, tampoco al devolverlos al inventario; un entregado con un par devuelto no vuelve un paso; el historial suma las devoluciones.
- `order-lifecycle`: los roles de las rutas nuevas; el caso de un pedido cerrado con pago se cierra con su devolución; confirmar otra vez ese pago no abre una segunda.
- `order-desk`: el grupo `refund`, cuántos pedidos tienen dinero por devolver y cuánto debe cada fila.
- `dispatch-board`: el tablero muestra solo los pares que salen.
- `admin-orders`: la pestaña, el bloque «Devolución», sus ventanas, los textos del cierre y lo que cambia en la página del pedido: qué va en ventana, el botón del final y cuándo se ofrece volver un paso.
- `web-checkout`: la vista pública lleva las devoluciones, sin personas, medio ni notas.
- `shop-checkout`: los textos y hasta cuándo se actualiza sola la página.
- `shop-account-pages`: la privacidad nombra los datos de una devolución y que una cuenta con dinero por devolver no se borra.
- `data-retention`: una cuenta con dinero por devolver no se borra por falta de uso.

## Fuera de alcance

- Mover dinero: la pantalla anota lo que una persona ya devolvió.
- Caja: ingresos, egresos, arqueo o reportes. Se puede sumar después sin cambiar los estados.
- Guardar el QR o la cuenta de la clienta, o la foto del comprobante de la devolución: van por el chat.
- Cambiar un par por otro dentro del mismo pedido.
- Que la clienta pida la devolución desde la tienda, y avisarle por WhatsApp o por el navegador.
- Que el agente de ventas hable de devoluciones.
- **Borrar los datos de una clienta cuando lo pide,** conservando la venta. Va en su propio cambio.

## Impact

- **API:** módulo `orders` (dominio, cuatro casos de uso, un controlador, lecturas), el suscriptor de `inventory`, una condición en `privacy`, una migración con su reversa y `docs/database.dbml`. Ningún puerto nuevo.
- **Panel:** lista de pedidos, página del pedido y ventana del cierre.
- **Tienda:** página del pedido y privacidad.
- **Dependencias nuevas:** ninguna.
- **Orden:** parte del código y de los requisitos de `dispatch-board`. Se archiva después de `live-order`, `long-sessions` y `dispatch-board`, en ese orden.
