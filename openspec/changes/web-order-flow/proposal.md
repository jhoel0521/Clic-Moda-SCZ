# Proposal

## Why

El dueño quiere vender ya con la línea que conoce su equipo: la clienta arma el pedido en la tienda, lo confirma, el sistema aparta sus pares y ella paga por WhatsApp; una persona busca el pedido en el panel y confirma el pago. Hoy la API sabe apartar y confirmar (bloque 1), pero la tienda no tiene carrito, el pedido no tiene un código que una persona pueda dictar y el panel no tiene dónde ver ni buscar pedidos. Cada paso de esta línea es una acción del sistema que hoy hace una persona y mañana podrá hacer un bot.

## What Changes

- **Código del pedido.** Cada pedido muestra un código corto que sale de su número, sin columna nueva: `A-0001` a `A-9999`, luego `B-0001`, con 24 letras (sin `I` ni `O`) y `AA` después de `Z`. Se lee sin importar mayúsculas, espacios, guion ni ceros a la izquierda (`a12` es `A-0012`). Va en toda respuesta de pedido, del personal y pública.
- **Pedido desde la tienda.** Ruta pública nueva `POST /public/orders`, sin sesión y con `Idempotency-Key`: nombre y WhatsApp obligatorios, líneas por SKU (el catálogo público no expone ids), modalidad y `ref`. Crea un pedido de origen nuevo `WEB` con las mismas reglas de `POST /orders` (aparta todo o nada, idempotencia, 201, 200 o 202) y tiene su propio límite por IP, que no comparte cupo con el inicio de sesión ni con los carritos.
- **Tope de pares para la web.** El tope de 2 pares apartados por teléfono vale para `AGENT` y para `WEB`; `STAFF` sigue sin tope.
- **Vista pública del pedido.** `GET /public/orders/:id`: el id del pedido es el enlace secreto, solo vale para pedidos `WEB` y nunca muestra teléfono, nombres ni la clienta. Trae el código, el estado, lo que pidió con foto, el total y hasta cuándo está apartado. `GET /public/checkout-rules` da el tope de pares, el máximo de líneas y la duración del apartado para que la tienda no repita esos valores.
- **Lista y búsqueda de pedidos para el personal.** `GET /orders` con grupos (esperando pago, atención, pagados, todos), 20 por página, y búsqueda por código, posición en la serie, dígitos del teléfono, nombre de la clienta o de quien recibe, nombre del producto o SKU, para que el equipo encuentre el pedido aunque la clienta no sepa su código. Despacho solo ve pagados.
- **Líneas descritas.** La vista pública, el detalle y la lista del personal muestran por línea el producto, la talla, el color y la foto principal.
- **Tienda.** Carrito en una cookie propia, sin datos personales, que funciona sin JavaScript; en el detalle la acción principal pasa a ser «Agregar al carrito» y «Consultar por WhatsApp» queda como secundaria. En `/carrito` la clienta confirma con su nombre, su WhatsApp y la modalidad, y llega a `/pedido/<id>`, donde ve su código, lo que pidió, hasta qué hora está apartado y el botón «Pagar por WhatsApp» con el mensaje listo (el código primero y lo que pidió en palabras), que puede editar. La página se actualiza sola y no se indexa. El pie deja de decir «No guardamos datos personales», porque el pedido guarda el nombre y el WhatsApp.
- **Panel.** Pantalla nueva «Pedidos»: entra en «Esperando pago», con buscador y pestañas; detalle con lo que pidió, el contacto, el motivo de atención en palabras y las acciones «Confirmar pago», «Cancelar pedido» y «Abrir chat». Atención y Gerente operan; Despacho ve solo los pagados, sin acciones. Atención deja de ser un rol de solo lectura en el panel.
- **Seguridad de la tienda.** La tienda declara los dominios en los que confía, así la protección de origen de Astro valida los formularios detrás del proxy y la IP de la clienta llega a la API para el límite.

## Capabilities

### New Capabilities
- `order-codes`: el código legible del pedido, su serie, su lectura tolerante y su presencia en toda respuesta de pedido.
- `web-checkout`: el pedido público creado por la tienda (origen `WEB`, líneas por SKU, nombre y WhatsApp), su vista pública por enlace secreto, las reglas de compra públicas y su límite por IP.
- `order-desk`: la lista y la búsqueda de pedidos para el personal, la descripción de las líneas y los permisos de la lista.
- `shop-cart`: el carrito de la tienda en una cookie, agregar, cambiar y quitar sin JavaScript, sus límites y su lugar en la navegación.
- `shop-checkout`: confirmar el pedido desde el carrito, la página del pedido con sus estados y el mensaje de WhatsApp para pagar.
- `admin-orders`: la pantalla de pedidos del panel, con lista, búsqueda, detalle, confirmar pago, cancelar y abrir el chat.

### Modified Capabilities
- `order-lifecycle`: el origen `WEB`; el tope de pares vale para `AGENT` y `WEB`; la ruta de lista entra en los permisos por rol; la respuesta del personal lleva `code` y las líneas descritas.
- `shop-catalog-pages`: la acción principal del detalle y de su barra fija pasa a «Agregar al carrito»; la explicación del cierre del flujo cambia; `robots.txt` excluye `/carrito` y `/pedido`; la barra inferior suma «Carrito»; el pie deja de decir que no se guardan datos personales.
- `shop-product-inquiry`: la referencia del enlace viaja también en el pedido web, y la medición cuenta pedidos además de chats.
- `warehouse-admin`: Atención opera los pedidos (confirma el pago y cancela) y Despacho solo los consulta pagados; en catálogo e inventario nada cambia.

## Impact

- **API (`services/api`):** `orders` suma el objeto de valor `OrderCode`, el origen `WEB` (migración del `CHECK` de `orders.source`), los casos de uso `PlaceWebOrder`, `GetPublicOrder`, `GetCheckoutRules` y `ListOrders`, los puertos `LineDescriptionsPort` y `OrderDeskReader` con sus adaptadores SQL, fakes y contratos, `CatalogPricingPort` ampliado con la resolución de SKU, los controladores públicos y el throttler `web-order` (`WEB_ORDER_LIMIT`, `WEB_ORDER_WINDOW_SECONDS`). `GET /orders/:id` y las demás respuestas del personal suman `code` y líneas descritas.
- **Tienda (`apps/shop`):** carrito, `/carrito`, `/pedido/<id>`, navegación, detalle del producto, pie, `robots.txt`, `astro.config.mjs` (`security`) y su `Dockerfile` (dominio del sitio al construir).
- **Panel (`apps/admin`):** pantalla `/pedidos`, permiso nuevo para pedidos, menú y proxy (`orders`), flujo de Playwright nuevo.
- **Datos:** `docs/database.dbml` (origen `WEB`, notas del código y de `products.slug`); sin tablas nuevas.
- **Fase del roadmap:** bloques 3 («Carrito y Pedir por WhatsApp», del change `shop-storefront-v2`) y 4 («Pedidos en el panel», del change `admin-orders-crm`) de `openspec/ROADMAP.md`, adelantados al lugar del bloque 2 por decisión del dueño del 2026-12-02. Cambia la línea de venta que describe el roadmap: el pedido nace en la tienda cuando la clienta lo confirma, no cuando el agente lee un código de carrito. El roadmap se pone al día en la última tarea.

## Supuestos

| Supuesto | Alternativa |
|---|---|
| Nombre y WhatsApp son obligatorios al confirmar. El dueño no lo respondió. | Confirmar sin datos: obliga a permitir pedidos sin clienta y deja el freno solo en el límite por IP. |
| El tope de la web es el mismo de 2 pares por teléfono que el del agente. | Un tope propio para la web, con su variable. |
| El enlace secreto del pedido es su id (uuid v4, 122 bits aleatorios). | Un token aparte guardado en el pedido, que obliga a una columna y a su índice. |
| «Pasa comprobante» del paso 4 se entendió como «le manda los datos para pagar». | Que la persona reciba y guarde el comprobante en el sistema; guardar comprobantes sigue fuera de alcance. |
| El límite por IP es de 20 pedidos en 10 minutos, igual que el de los códigos de carrito, mientras toda compra sea sin cuenta. | Un límite más bajo frena mejor los pedidos basura y puede rechazar a clientas reales que comparten la IP de su operadora. |

## Out of scope

- Paso 7 de la línea: estados de despacho y entrega, dirección y pantalla de Despacho, en un change posterior.
- Reportes y resúmenes de ventas; costo y margen.
- Alargar la espera cuando una persona toma el pedido («en cobro»), que sigue en `admin-orders-crm`, y el hueco conocido del pedido con el pago anotado que puede vencer antes de confirmarse (Risks del design archivado de `orders-reservations`), que se corrige en un change posterior.
- Canal de WhatsApp, bot y agente (`whatsapp-channel`, `sales-agent`); reputación por teléfono.
- Cuentas de clienta. En este change toda compra es sin cuenta. Queda decidido por el dueño (2026-12-08) para `customer-accounts`, el change que las trae: el límite por IP vale solo para quien compra sin cuenta, y la tienda invita a crearla.
- Crear un pedido desde el panel: la API ya lo permite y queda como rescate, sin pantalla.
- Carga masiva de inventario; descuentos o precio manual; búsqueda sin acentos.
- El código de carrito (`cart-codes`) no cambia y esta línea no lo usa.
- Portada en bento y catálogo en masonry (resto de `shop-storefront-v2`), tablero de casos, pantalla de clientas y cola de aprobación (resto de `admin-orders-crm`).
