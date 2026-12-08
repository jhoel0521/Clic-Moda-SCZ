# Proposal

## Why

El dueño quiere vender ya con la línea de venta que conoce su equipo: la clienta arma el pedido en la tienda, lo confirma, el sistema aparta sus pares y ella paga por WhatsApp; una persona busca el pedido en el panel y confirma el pago. Hoy la API sabe apartar y confirmar (bloque 1), pero la tienda no tiene carrito, el pedido no tiene un código que una persona pueda dictar y el panel no tiene dónde ver ni buscar pedidos. Cada paso del recorrido de venta queda como una ruta de la API que hoy usa una persona y mañana podrá usar un bot.

## What Changes

- **Código del pedido.** Cada pedido muestra un código corto que sale de su número, sin columna nueva: `A-0001` a `A-9999`, luego `B-0001`, con 24 letras (sin `I` ni `O`), `AA` después de `Z` y tres letras después de `ZZ-9999`. Se lee sin importar mayúsculas, espacios, guion ni ceros a la izquierda (`a12` es `A-0012`). Va en toda respuesta de pedido, del personal y pública.
- **Pedido desde la tienda.** Ruta pública nueva `POST /public/orders`, sin sesión y con `Idempotency-Key`: nombre y WhatsApp obligatorios, líneas por SKU (el catálogo público no expone ids), modalidad y `ref`. Crea un pedido de origen nuevo `WEB` con las mismas reglas de `POST /orders` (aparta todo o nada, idempotencia, 201, 200 o 202) y tiene su propio límite por IP de la clienta, que no comparte cupo con el inicio de sesión ni con los carritos. Un pedido que llega sin la IP de la clienta se acepta y cuenta en un cupo aparte, con un aviso en el registro.
- **Tope de pares para la web.** El tope de 2 pares apartados por teléfono vale para `AGENT` y para `WEB`; `STAFF` sigue sin tope.
- **Tope global de la web.** Como máximo 200 pares apartados sin pago por pedidos web a la vez (`WEB_HOLD_PAIRS_LIMIT`, configurable). Al pasarlo, la tienda no crea el pedido y dice «Hay muchos pedidos en este momento. Intenta en unos minutos o escríbenos por WhatsApp». Es un tope blando: dos pedidos a la vez pueden pasarlo por poco.
- **Vista pública del pedido.** `GET /public/orders/:id`: el id del pedido es el enlace secreto, solo vale para pedidos `WEB` y nunca muestra teléfono, nombres ni la clienta. Trae el código, el estado, lo que pidió con foto, el total y hasta cuándo está apartado, y tiene su propio límite de lecturas por IP. `GET /public/checkout-rules` da el tope de pares, el máximo de líneas y la duración del apartado para que la tienda no repita esos valores.
- **Lista y búsqueda de pedidos para el personal.** `GET /orders` con grupos (esperando pago, atención, pagados, todos), 20 por página, y búsqueda por código (`a12` o `A-0012`), dígitos del teléfono, nombre de la clienta o de quien recibe, nombre del producto o SKU, para que el equipo encuentre el pedido aunque la clienta no sepa su código. Despacho solo ve pagados. Atención y Gerente ven además cuántos pares están apartados sin pago desde la web.
- **Líneas descritas.** La vista pública, el detalle y la lista del personal muestran por línea el producto, la talla, el color y la foto principal.
- **Tienda.** Carrito en una cookie propia, sin datos personales, que funciona sin JavaScript; en el detalle la acción principal pasa a ser «Agregar al carrito» y «Consultar por WhatsApp» queda como secundaria. En `/carrito` la clienta confirma con su nombre, su WhatsApp y la modalidad, y llega a `/pedido/<id>`, donde ve su código, lo que pidió, hasta qué hora está apartado y el botón «Pagar por WhatsApp» con el mensaje listo (el código primero y lo que pidió en palabras), que puede editar. La página se actualiza sola y no se indexa. El pie deja de decir «No guardamos datos personales» y pasa a «Usamos tu nombre y tu WhatsApp para atender tu pedido».
- **Panel.** Pantalla nueva «Pedidos»: entra en «Esperando pago», con buscador y pestañas; detalle con lo que pidió, el contacto, el motivo de atención en palabras y las acciones «Confirmar pago», «Cancelar pedido» y «Abrir chat». Un pedido vencido con el pago anotado lleva un aviso destacado con el procedimiento. Atención y Gerente operan; Despacho ve solo los pagados, con el nombre, el teléfono y «Abrir chat», y no confirma ni cancela. Atención deja de ser un rol de solo lectura en el panel.
- **Seguridad de la tienda.** La tienda declara su dominio, así la protección de origen de Astro valida los formularios detrás del proxy. La IP de la clienta sale del último valor de `X-Forwarded-For`, el que pone el proxy, y llega a la API para el límite.

## Capabilities

### New Capabilities
- `order-codes`: el código legible del pedido, su serie, su lectura tolerante y su presencia en toda respuesta de pedido.
- `web-checkout`: el pedido público creado por la tienda (origen `WEB`, líneas por SKU, nombre y WhatsApp), el tope global de la web, su vista pública por enlace secreto, las reglas de compra públicas y sus límites por IP.
- `order-desk`: la lista y la búsqueda de pedidos para el personal, el volumen apartado desde la web, la descripción de las líneas y los permisos de la lista.
- `shop-cart`: el carrito de la tienda en una cookie, agregar, cambiar y quitar sin JavaScript, sus límites y su lugar en la navegación.
- `shop-checkout`: confirmar el pedido desde el carrito, la página del pedido con sus estados y el mensaje de WhatsApp para pagar.
- `admin-orders`: la pantalla de pedidos del panel, con lista, búsqueda, detalle, confirmar pago, cancelar, abrir el chat y el aviso del pedido vencido con el pago anotado.

### Modified Capabilities
- `order-lifecycle`: el origen `WEB`; el tope de pares vale para `AGENT` y `WEB`; la ruta de lista entra en los permisos por rol; la respuesta del personal lleva `code` y las líneas descritas.
- `shop-catalog-pages`: la acción principal del detalle y de su barra fija pasa a «Agregar al carrito»; la explicación del cierre del flujo cambia; `robots.txt` excluye `/carrito` y `/pedido`; la barra inferior suma «Carrito»; el pie dice para qué se usan el nombre y el WhatsApp.
- `shop-product-inquiry`: la consulta por WhatsApp pasa a enlace secundario y no se muestra sin talla; la referencia del enlace viaja también en el pedido web, y la medición cuenta pedidos además de chats.
- `warehouse-admin`: Atención opera los pedidos (confirma el pago y cancela) y Despacho solo consulta los pagados, con el contacto para coordinar la entrega; en catálogo e inventario nada cambia.

## Impact

- **API (`services/api`):** `orders` suma el objeto de valor `OrderCode`, el origen `WEB` (migración del `CHECK` de `orders.source`), los casos de uso `PlaceWebOrder`, `GetPublicOrder`, `GetCheckoutRules`, `ListOrders` y `DescribeOrderLines`, los puertos `LineDescriptionsPort` y `OrderDeskReader` con sus adaptadores SQL, fakes y contratos, `CatalogPricingPort` ampliado con la resolución de SKU, `OrdersRepository` ampliado con el tope global, los controladores públicos y los throttlers `web-order`, `web-order-no-ip` y `web-order-read` (`WEB_ORDER_LIMIT`, `WEB_ORDER_WINDOW_SECONDS`; tope global `WEB_HOLD_PAIRS_LIMIT`). `GET /orders/:id` y las demás respuestas del personal suman `code` y líneas descritas.
- **Tienda (`apps/shop`):** carrito, `/carrito`, `/pedido/<id>`, navegación, detalle del producto, pie, `robots.txt`, `astro.config.mjs` (`security`) y su `Dockerfile` (dominio del sitio al construir), la IP de la clienta en el middleware, el icono `bag` y la comprobación `check:proxy` con su bloque en `eslint.config.mjs`.
- **Panel (`apps/admin`):** pantalla `/pedidos`, permiso `orders:write`, menú, icono `receipt`, reglas del proxy movidas a `apps/admin/src/lib/proxy-paths.ts` con `orders`, diálogo de confirmación nuevo y flujo de Playwright nuevo.
- **Datos:** `docs/database.dbml` (origen `WEB`, notas del código y de `products.slug`); sin tablas nuevas.
- **Fase del roadmap:** bloques 3 («Carrito y Pedir por WhatsApp», del change `shop-storefront-v2`) y 4 («Pedidos en el panel», del change `admin-orders-crm`) de `openspec/ROADMAP.md`, adelantados al lugar del bloque 2 por decisión del dueño del 2026-12-02. Cambia la línea de venta que describe el roadmap: el pedido nace en la tienda cuando la clienta lo confirma, no cuando el agente lee un código de carrito. La hoja de ruta se reescribe en esta ronda en otro encargo; una tarea del cierre de este plan solo marca su avance en ella al terminar de aplicarse. La tienda no se abre al público hasta que se aplique `paid-order-hold`, el plan que sigue a este.

## Supuestos

| Supuesto | Alternativa |
|---|---|
| Nombre y WhatsApp son obligatorios al confirmar. El dueño no lo respondió. | Confirmar sin datos: obliga a permitir pedidos sin clienta y deja el freno solo en el límite por IP. |
| El tope de la web es el mismo de 2 pares por teléfono que el del agente. | Un tope propio para la web, con su variable. |
| El enlace secreto del pedido es su id (uuid v4, 122 bits aleatorios). | Un token aparte guardado en el pedido, que obliga a una columna y a su índice. |
| «Pasa comprobante» del paso 4 se entendió como «le manda los datos para pagar». | Que la persona reciba y guarde el comprobante en el sistema; guardar comprobantes sigue fuera de alcance. |
| El límite por IP es de 20 pedidos en 10 minutos, igual que el de los códigos de carrito, mientras toda compra sea sin cuenta. | Un límite más bajo frena mejor los pedidos basura y puede rechazar a clientas reales que comparten la IP de su operadora. |
| La tienda está detrás de un solo proxy, que agrega la IP de la clienta al final de `X-Forwarded-For`. | Con otro proxy delante (una CDN), la tienda tendría que saltar también ese valor. |

## Out of scope

- Paso 7 de la línea: estados de despacho y entrega, dirección y pantalla de Despacho, en un change posterior.
- Reportes y resúmenes de ventas; costo y margen.
- Alargar la espera cuando una persona toma el pedido («en cobro»), que sigue en `admin-orders-crm`.
- Que un pedido con el pago anotado retenga su par y no venza: es una excepción temporal a la regla del dueño, escrita en los Risks del design, y la cierra `paid-order-hold`, el plan que sigue a este.
- Canal de WhatsApp, bot y agente (`whatsapp-channel`, `sales-agent`); reputación por teléfono.
- Cuentas de clienta y página de privacidad, que llegan con `customer-accounts`. En este change toda compra es sin cuenta; el límite por IP vale solo para quien compra sin cuenta (decisión del dueño, 2026-12-08).
- Plazo y borrado de los datos de quien nunca pagó (`privacy-retention`).
- Crear un pedido desde el panel: la API ya lo permite y queda como rescate, sin pantalla.
- Carga masiva de inventario; descuentos o precio manual; búsqueda sin acentos.
- El código de carrito (`cart-codes`) no cambia y esta línea no lo usa.
- Portada en bento y catálogo en masonry (resto de `shop-storefront-v2`), tablero de casos, pantalla de clientas y cola de aprobación (resto de `admin-orders-crm`).
