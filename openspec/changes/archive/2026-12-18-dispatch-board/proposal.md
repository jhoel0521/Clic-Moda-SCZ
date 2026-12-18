# Proposal

## Why

Hoy, para preparar un pedido, hay que abrir una ventana encima de la lista, tocar un botón, cerrarla y buscar el siguiente. El equipo trabaja casi todo desde el celular y despacha de tres formas distintas (recojo con cita, Yango y terminal), pero el sistema solo conoce «recojo» y «a domicilio», y no sabe qué pedidos ya salieron.

Es la parte 2, «Almacén y despacho», de «Lo que sigue: pedidos, chat y cobro» en `openspec/ROADMAP.md`.

## What Changes

**Pantalla «Despacho» (nueva)**

- **Tres columnas con su número:** «Por preparar», «Listos» y «En camino». Cada tarjeta trae la foto, la talla, el color y el estante, y pasa de columna con un toque, sin ventana encima.
- **En el celular, una columna a la vez.** Las tres pestañas se ven siempre; se cambia tocando o deslizando. En la computadora se ven las tres columnas juntas.
- **Todo toque se puede deshacer** con «Deshacer» en el mensaje, o después desde la página del pedido. Si otra persona ya lo rehízo, no se pierde su trabajo.
- **Los de terminal van en grupo:** se marcan con casillas y salen juntos con «Llevar los N».
- **Lo que necesita atención se ve primero:** una cita que pasó, un envío que nadie confirmó o un par que no aparece.

**Página del pedido (reemplaza la ventana)**

- Cada pedido tiene su dirección, `/pedidos/<id>`, desde el pago hasta la entrega: pasos, pares con su estante, quién recibe, nota, seguimiento e historial.
- Las ventanas quedan solo para decidir lo que no se deshace: confirmar el pago, cancelar y cerrar con devolución.

**Lo que el pedido aprende**

- **El paso «En camino»,** para Yango y terminal. El recojo pasa directo de «Listo» a «Entregado».
- **La modalidad «Terminal»,** con ciudad, nombre y teléfono de quien recibe. La pone el equipo; la tienda sigue ofreciendo domicilio y recojo.
- **Corregir los datos en camino:** una dirección mal escrita se arregla sin perder la guía del viaje.
- **La cita del recojo,** el número de guía o enlace del envío, y una nota para el almacén.
- **Un problema reportado** detiene el pedido hasta resolverlo.
- **Cerrar con devolución:** un pedido pagado que no se puede entregar se cierra con su motivo. Los pares en buen estado vuelven solos al inventario, y la página dice si alguno no entró. Cuánto queda a favor de la clienta se ve al cerrar; registrar cómo se le devuelve va en el cambio de devoluciones.

**Tienda**

- La página del pedido dice «En camino» y quién paga el viaje, nombra el envío por terminal y, en un pedido con devolución, que su dinero está seguro y ella elige qué hacer con él.

## Capabilities

### New Capabilities

- `dispatch-board`: la pantalla de despacho y su lectura: columnas, orden, avisos, filtros, grupo de terminal, uso en el celular y qué pasa sin conexión.

### Modified Capabilities

- `order-delivery`: paso «En camino», volver un paso, modalidad terminal, cita, seguimiento, nota, problema, cierre con devolución, ingreso de los pares devueltos, con su estado, e historial.
- `order-desk`: dos valores nuevos en el filtro por paso, `open` y `closed`, y la lista trae la hora de cada paso, la cita y la ciudad.
- `order-lifecycle`: los roles de las rutas nuevas.
- `admin-orders`: el detalle pasa de ventana a página; «Pagados» se divide en «Por entregar» y «Entregados y cerrados»; «Entregado» ya no pregunta, se deshace.
- `case-board`: el menú del teléfono suma «Despacho».
- `shop-checkout`: textos de los pasos nuevos y cómo se entrega el pedido.
- `shop-account-pages`: la página de privacidad nombra los datos del envío y dice cuáles recibe quien lleva el paquete.

## Fuera de alcance

- Etiquetas e impresora.
- Cambiar un pedido pagado por otra talla u otro par: se coordina por el chat.
- **Devoluciones:** registrar el dinero devuelto o la nota a favor, usar esa nota en otra compra y devolver un solo par de un pedido. Va en un cambio propio, que se publica junto con este.
- **Borrar los datos de una clienta cuando lo pide,** conservando la venta sin su nombre. Va en otro cambio propio.
- Costo del envío y su cobro.
- Avisos por WhatsApp o por el navegador cuando cambia un paso.
- Elegir «terminal» o la cita desde la tienda, y mostrarle a la clienta su cita o su guía.
- Que el agente de ventas hable del paso de la entrega: hoy solo conoce el estado del pago.
- Arrastrar tarjetas.
- Pasar a página la ficha de la clienta y el detalle del caso: van con la parte 3.

## Impact

- **API:** módulo `orders` (dominio, casos de uso, rutas y lectura), un caso de uso nuevo en `inventory`, un lector del estado de esos ingresos, una migración con su reversa y `docs/database.dbml`.
- **Panel:** pantalla `/despacho`, página `/pedidos/<id>`, menú y mensaje breve. Se retira la ventana `OrderDetail`: la lista, los casos y la ficha de la clienta pasan a enlazar la página.
- **Tienda:** textos del estado, modalidad y privacidad.
- **Dependencias nuevas:** ninguna.
- **Orden:** este cambio parte del texto que dejó `live-order` en `shop-checkout`. `live-order` y `long-sessions` se archivan antes.
