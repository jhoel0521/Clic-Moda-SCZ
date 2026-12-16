# Proposal

## Why

El dueño hizo una compra de prueba (2026-12-16) y encontró cuatro fallas. La página del pedido deja de actualizarse cuando el pedido queda pagado, y desde ahí hay que recargar para ver «Listo» o «Entregado»: «no es posible tener a un cliente con f5 f5 para eso esta ws». El enlace del pedido es largo y no va en el mensaje de WhatsApp. De dos pedidos hechos en el mismo navegador, solo el último entró a la cuenta nueva. Y la foto no cambia al elegir otro color, aunque 33 de los 47 modelos del catálogo real tienen varios colores.

Este change también pone la base de avisos en vivo que usará el chat de la parte 3.

## What Changes

- **El estado cambia solo hasta «Entregado».** Cuando el pedido cambia, la API avisa y la página lo muestra en segundos, sin recargar. El aviso solo dice «cambió»: no lleva datos. Si la conexión en vivo no está, la página vuelve a leer cada 10 segundos, como hoy.
- **La página sigue atenta después de «Pagado» y de «Venció el apartado».** Un pago tardío revive un pedido vencido, y hoy la clienta no se entera sin recargar.
- **Enlace corto que no se puede adivinar.** Cada pedido tiene un código de enlace de 10 caracteres al azar, distinto de `A-0012`. La página queda en `/pedido/<código de enlace>`. Los enlaces largos que ya se mandaron siguen abriendo.
- **El mensaje de WhatsApp lleva ese enlace**, en una línea «Ver pedido: …».
- **Todos los pedidos del navegador entran a la cuenta.** La tienda recuerda hasta 20 pedidos durante 30 días, no solo el último, y los reclama todos al entrar o crear la cuenta.
- **«Agregar a mi cuenta» desde el enlace.** Con la sesión abierta, la página de un pedido sin cuenta ofrece ese botón. Sirve para un pedido hecho en otro teléfono. Nunca se agrega solo ni por un teléfono sin validar.
- **Cada foto puede tener su color.** El Gerente lo elige en el panel entre los colores del producto, o la deja en «Todos los colores».
- **La foto sigue al color.** Al elegir un color, la galería va a la foto de ese color. El carrito, el pedido y el panel muestran la foto del color pedido. El catálogo filtrado por un color muestra la foto de ese color.
- **BREAKING (interno):** las fotos de un producto se guardan y se leen como `photos: [{ mediaId, color }]` en lugar de una lista de identificadores. Solo la usan el panel y los scripts de carga, que cambian en el mismo PR.

## Capabilities

### New Capabilities

- `live-updates`: los avisos en vivo de que algo cambió, sin datos, con sus límites y su comportamiento ante cortes. Hoy los usa el pedido; después, el chat.
- `order-link`: el código de enlace de cada pedido, cómo se genera y cómo se lee.

### Modified Capabilities

- `web-checkout`: la vista pública suma `linkCode`, se lee por cualquiera de los dos enlaces y la foto de la línea es la del color pedido.
- `shop-checkout`: la página del pedido se actualiza hasta «Entregado», el mensaje lleva el enlace, la tienda recuerda todos los pedidos del navegador y ofrece «Agregar a mi cuenta».
- `customer-order-history`: la cuenta puede saber si un pedido ya es suyo o se puede agregar, y su lista trae `linkCode`.
- `shop-account-pages`: al entrar se reclaman todos los pedidos del navegador, «Mis pedidos» usa el enlace corto y la política de privacidad nombra los pedidos recordados.
- `product-photos`: cada foto puede tener un color del producto.
- `public-catalog`: las fotos públicas llevan su color y el listado filtrado por color muestra la foto de ese color.
- `shop-catalog-pages`: la galería sigue al color elegido y la tarjeta abre el color de su foto entre los de menor precio.
- `shop-cart`: la línea muestra la foto del color elegido.
- `order-desk`: la descripción de una línea trae la foto del color pedido.
- `order-lifecycle`: las respuestas del personal traen esa misma foto.
- `production-deployment`: los avisos en vivo pasan por el proxy sin demora.

## Impact

- **Fase del roadmap:** parte 1, «Pedido en vivo», de «Lo que sigue: pedidos, chat y cobro» en `openspec/ROADMAP.md`. No depende de datos de los socios.
- **API (`services/api`):** pieza compartida nueva de avisos en vivo; contexto `orders` (código de enlace, vista pública, aviso al guardar, ruta en vivo, consulta de la cuenta); contexto `catalog` (color de la foto).
- **Tienda (`apps/shop`):** página y guion del pedido, ruta que reenvía los avisos, mensaje, cookie de pedidos, entrada a la cuenta, «Mis pedidos», galería, tarjeta, carrito y política de privacidad.
- **Panel (`apps/admin`):** editor de fotos del producto.
- **Datos:** dos migraciones (`orders.link_code` y `product_photos.color`). Los pedidos que ya existen reciben su código; las fotos quedan en «Todos los colores» hasta elegirlo.
- **Catálogo real:** el dato de color de las 102 fotos ya está en el catálogo privado. Se carga con el script privado, que queda fuera de Git.
- **Dependencias:** ninguna nueva.

## Out of scope

- El estado «En camino», la pantalla de almacén y despacho y el cambio de la ventana de «Pedidos» (parte 2).
- El chat, la bandeja y «visto» (parte 3). Aquí solo queda lista la base de avisos.
- QR, comprobantes y aviso del banco (partes 4 y 5); perfiles (parte 6); medidas y promociones (parte 7); el bot y WhatsApp oficial (partes 8 y 9).
- Avisos a la clienta con la página cerrada: correo, WhatsApp o notificaciones del navegador.
- Actualización en vivo de «Mis pedidos» y de las pantallas del panel: se leen al abrirlas, y la lista del panel ya se refresca sola.
- Unir pedidos por el teléfono escrito sin validarlo: mostraría pedidos ajenos.
- Pasar a otra cuenta un pedido que ya tiene cuenta.
