# Proposal

## Why

Hoy el negocio puede prometer el mismo par a dos clientas mientras confirma un pago manual, y anota los pedidos en un cuaderno. El agente de ventas (bloque 2), la tienda con carrito (bloque 3) y el panel de pedidos (bloque 4) necesitan antes una base en la API que aparte pares sin vender de más, lleve cada pedido por estados claros, registre a la clienta por su teléfono y traduzca un carrito de la tienda en un código que el agente pueda leer.

## What Changes

- **Reservas en la cola de stock.** Cuatro tipos de comando nuevos (`RESERVE`, `RELEASE`, `EXPIRE`, `SELL`) entran a la misma cola y al mismo carril por variante que los ingresos, salidas y ajustes. Cada reserva es una fila con su vencimiento según el reloj del servidor. Vender un par reservado deja la reserva vendida y baja en una sola transacción la existencia y las unidades reservadas, con su movimiento de tipo `SALE`. Una misma línea de un pedido nunca queda reservada ni vendida dos veces.
- **Reloj de la reserva.** Una reserva dura 30 minutos por defecto. Al confirmar el pago, el sistema congela las reservas del pedido por un plazo corto (15 minutos por defecto) mientras se aplica la venta. Un barrido periódico (cada 15 s, y sin esperar mientras haya más trabajo) encola el vencimiento de las reservas vencidas y lo reintenta, una vez por minuto, hasta que se aplique; nunca cambia un estado por su cuenta.
- **Pedidos.** Contexto nuevo `orders` con el pedido, sus líneas y una máquina de estados explícita: `RESERVING`, `RESERVED`, `CONFIRMING`, `PAID`, `CANCELLED`, `EXPIRED` y `REJECTED`. Confirmar el pago y cancelar son escrituras directas que publican su hecho; lo que toca stock va por la cola y vuelve como evento. Confirmar dos veces no cobra ni descuenta dos veces. Un pago sobre una reserva vencida vuelve a apartar: si el par está libre, el pedido vuelve a apartado con el pago anotado y una persona confirma otra vez; si no, el pedido queda vencido y marcado para atención. El pedido decide siempre con el estado real de sus reservas, que lee al recibir cada aviso de inventario, así que un aviso perdido, repetido o fuera de orden no lo deja en un estado equivocado. Una conciliación periódica recorre los pedidos abiertos y los concilia igual, por si un aviso se perdió; un pedido que sigue apartando 2 minutos o más vence. Crear un pedido es idempotente con una clave obligatoria (sin ella, repetir la petición tras un corte crearía un pedido doble), y los resultados de los casos de uso llevan solo el identificador de la clienta (nunca su teléfono, su nombre ni el nombre de quien recibe).
- **Límite por teléfono.** El tope de 2 pares apartados se revisa solo al crear un pedido de origen `AGENT`, pero cuenta los pares de la clienta en pedidos abiertos de cualquier origen, también los del personal. Las acciones del personal (sus pedidos y el pago tardío) no revisan el tope. Un carrito se aparta entero o no se aparta.
- **Código del carrito.** La tienda envía las variantes y cantidades del carrito y recibe un código corto de 40 bits aleatorios que vale 24 horas. Leerlo no lo gasta; se consume al crear el pedido. Precio y disponibilidad se recalculan en el servidor. La emisión tiene límite por IP de la clienta y tamaño máximo, y los carritos vencidos sin usar se purgan.
- **`ref` del enlace.** Se guarda en el carrito y pasa al pedido.
- **Clientas.** Contexto nuevo `customers` con el caso de uso de registrar o encontrar a una clienta por su teléfono, sin ruta HTTP en este bloque.
- **Rutas nuevas:** `POST /public/carts`, `GET /carts/:code`, `POST /orders`, `GET /orders/:id`, `POST /orders/:id/confirm-payment` y `POST /orders/:id/cancel`.
- **Eventos.** Los suscriptores de eventos se registran al arrancar la API, antes de aceptar peticiones, también con el despachador apagado. Hasta ahora se registraban en cada pasada del despachador.
- **Piezas compartidas.** El reloj del servidor pasa de `inventory` a `shared`, la configuración HTTP (`trust proxy`) se arma en una sola función que usan el arranque y las pruebas, y el límite de peticiones se registra una sola vez para el inicio de sesión y para los carritos.

## Capabilities

### New Capabilities
- `stock-reservations`: reservar, liberar, vencer y vender pares reservados a través de la cola de stock, con una fila por reserva (con su motivo de rechazo y si su venta falló), la lectura de las reservas de un titular, su vencimiento, el congelamiento interno al confirmar el pago, el barrido de vencidas, la conversión de los eventos del pedido en comandos y los eventos de reserva.
- `order-lifecycle`: pedido con líneas, origen, modalidad de entrega y `ref`; su máquina de estados, que decide con el estado real de las reservas; confirmar pago, cancelar, el pago tardío y la conciliación periódica; el límite de pares por clienta; la creación idempotente, la respuesta en la misma petición con su umbral de latencia y las rutas HTTP del pedido.
- `cart-codes`: emisión del código del carrito con límite por IP y tamaño máximo, lectura con precio y disponibilidad recalculados, consumo al crear el pedido, vigencia de 24 horas y purga.
- `customer-registry`: registro idempotente de la clienta por su teléfono en formato E.164.

### Modified Capabilities
- `stock-command-queue`: la cola acepta comandos de reserva en el mismo carril por variante, creados por el sistema y no por las rutas de inventario; un comando aplicado ya no implica siempre un movimiento; un `RESERVE` o un `SELL` que agota sus reintentos queda registrado en su reserva (rechazada, o con la venta fallida) y avisa a quien lo espera; el tipo de movimiento se exige solo a los comandos de las rutas; una clave de idempotencia repetida devuelve el comando original solo en los comandos de movimiento; el estado de la cola cuenta las reservas retenidas de más.
- `stock-events`: el rechazo de un comando de movimiento no crea evento de cambio de stock, mientras que los comandos de reserva publican sus propios avisos; un aviso de reserva repetido o viejo no cambia el resultado del pedido; la venta de un par reservado sí publica `stock.applied`; el número de orden se exige solo a los eventos de cambio de stock; los suscriptores quedan registrados antes de aceptar peticiones.
- `warehouse-stock`: reservar cambia las unidades reservadas sin movimiento; Atención sigue sin poder registrar movimientos por las rutas de inventario, pero confirmar el pago de un pedido descuenta la existencia del par vendido.
- `product-catalog`: el cambio de SKU también se rechaza si la variante tiene reservas.
- `movement-types`: el tipo «Venta» tiene el código `SALE` y la clase salida; un tipo inactivo se rechaza en los comandos de las rutas de inventario, pero la venta de un par reservado usa `SALE` aunque esté desactivado.

## Impact

- **API (`services/api`):** `inventory` crece (entidad de reserva, `ReservationPolicy`, comandos de reserva, manejador en el adaptador de procesamiento, barrido, suscriptor de eventos del pedido y repositorio de reservas). Contextos nuevos `orders` y `customers`. `shared` recibe el reloj con su módulo, los espacios de candado, un código propio por subclase en los errores de dominio, `configureHttp`, el módulo de límites de peticiones y el registro de suscriptores al arrancar. `catalog` exporta su condición de «publicado». Migraciones: amplía `stock_commands` y crea `stock_reservations`, `customers`, `carts`, `orders` y `order_lines`. Variables de entorno nuevas para duraciones, límites, el barrido y `TRUST_PROXY`. Fakes y suites de contrato nuevas y ampliadas.
- **Datos:** `docs/database.dbml` suma las cinco tablas y las columnas nuevas de `stock_commands`.
- **Tienda y panel:** sin cambios en este change. La tienda llamará a `POST /public/carts` en el bloque 3 y el panel mostrará los pedidos en el bloque 4.
- **Fase del roadmap:** Bloque 1 de `openspec/ROADMAP.md` («Reservas, pedidos, clientes y código del carrito»). Su puerta de salida es el criterio de aceptación de este change.

## Out of scope

- Pantallas del panel y de la tienda.
- El canal de WhatsApp, el agente y sus herramientas (bloque 2).
- Congelar una reserva a mano, con su tope de 24 horas, y la prórroga única de 30 minutos: pasan a `admin-orders-crm` (bloque 4).
- «Reintentar» un pedido vencido: si un pedido vence sin pago, la persona crea uno nuevo.
- El tablero de casos: aquí solo se guarda el motivo en el pedido y se publica `order.attention_required` (el tablero llega en el bloque 4).
- Listado y búsqueda de pedidos y pantalla de clientas (bloque 4), y la lista de pedidos abiertos de una clienta para el agente (`sales-agent`, bloque 2).
- Reenviar de forma automática un aviso del pedido a inventario que quedó en revisión, y reintentar de forma automática una venta agotada: en este bloque los resuelve una persona (ver los riesgos del design).
- Dirección de entrega, estados «preparado» y «entregado», devoluciones y reembolsos.
- Guardar comprobantes de pago.
- Cupones.
- Editar duraciones y límites desde el panel: por ahora son variables de entorno.
