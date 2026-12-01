# Proposal

## Why

Hoy el negocio puede prometer el mismo par a dos clientas mientras confirma un pago manual, y anota los pedidos en un cuaderno. El agente de ventas (bloque 2), la tienda con carrito (bloque 3) y el panel de pedidos (bloque 4) necesitan antes una base en la API que aparte pares sin vender de más, lleve cada pedido por estados claros, registre a la clienta por su teléfono y traduzca un carrito de la tienda en un código que el agente pueda leer.

## What Changes

- **Reservas en la cola de stock.** Cuatro tipos de comando nuevos (`RESERVE`, `RELEASE`, `EXPIRE`, `SELL`) entran a la misma cola y al mismo carril por variante que los ingresos, salidas y ajustes. Cada reserva es una fila con su vencimiento según el reloj del servidor. Vender un par reservado descuenta la existencia y libera la reserva en una sola transacción, con su movimiento de tipo «Venta».
- **Reloj de la reserva.** Una reserva dura 30 minutos, admite una sola prórroga de 30 minutos y una persona puede congelarla hasta 24 horas. Un barrido periódico (cada 15 s) encola el vencimiento de las reservas vencidas; nunca cambia un estado por su cuenta.
- **Pedidos.** Contexto nuevo `orders` con el pedido, sus líneas y una máquina de estados explícita: `RESERVING`, `RESERVED`, `CONFIRMING`, `PAID`, `CANCELLED`, `EXPIRED` y `REJECTED`. Confirmar el pago y cancelar son escrituras directas que publican su hecho; lo que toca stock va por la cola y vuelve como evento. Confirmar dos veces no cobra ni descuenta dos veces. Un pago sobre una reserva vencida vuelve a apartar si el par está libre y, si no, deja el pedido marcado para atención.
- **Límite por teléfono.** Una clienta puede tener como máximo 2 pares apartados en pedidos que crea el agente. Un carrito se aparta entero o no se aparta.
- **Código del carrito.** La tienda envía las variantes y cantidades del carrito y recibe un código corto, imposible de adivinar, que vale 24 horas. Leerlo no lo gasta; se consume al crear el pedido. Precio y disponibilidad se recalculan en el servidor. La emisión tiene límite por IP y tamaño máximo, y los carritos vencidos se purgan.
- **`ref` del enlace.** Se guarda en el carrito y pasa al pedido.
- **Clientas.** Contexto nuevo `customers` con el caso de uso de registrar o encontrar a una clienta por su teléfono, sin ruta HTTP en este bloque.
- **Rutas nuevas:** `POST /public/carts`, `GET /carts/:code`, `POST /orders`, `GET /orders/:id`, `POST /orders/:id/confirm-payment`, `POST /orders/:id/cancel`, `POST /orders/:id/freeze` y `POST /orders/:id/retry`.
- **Eventos.** Los suscriptores de eventos se registran al arrancar la API, antes de aceptar peticiones, también con el despachador apagado. Hasta ahora se registraban en cada pasada del despachador.

## Capabilities

### New Capabilities
- `stock-reservations`: reservar, liberar, vencer y vender pares reservados a través de la cola de stock, con una fila por reserva, su reloj (vencimiento, prórroga y congelamiento), el barrido de vencidas y los eventos de reserva.
- `order-lifecycle`: pedido con líneas, origen, modalidad de entrega y `ref`; su máquina de estados; confirmar pago, cancelar, congelar y reintentar; el límite de pares por clienta; la respuesta en la misma petición y las rutas HTTP del pedido.
- `cart-codes`: emisión del código del carrito con límite por IP y tamaño máximo, lectura con precio y disponibilidad recalculados, consumo al crear el pedido, vigencia de 24 horas y purga.
- `customer-registry`: registro idempotente de la clienta por su teléfono en formato E.164.

### Modified Capabilities
- `stock-command-queue`: la cola acepta comandos de reserva en el mismo carril por variante; un comando aplicado ya no implica siempre un movimiento; un comando de reserva que agota sus reintentos avisa a quien lo espera.
- `stock-events`: el rechazo de un comando de movimiento no crea evento de cambio de stock, mientras que los comandos de reserva publican sus propios hechos; la venta de un par reservado sí publica `stock.applied`; los suscriptores quedan registrados antes de aceptar peticiones.
- `warehouse-stock`: Atención sigue sin poder registrar movimientos por las rutas de inventario, pero confirmar el pago de un pedido descuenta la existencia del par vendido.

## Impact

- **API (`services/api`):** `inventory` crece (entidad de reserva, `ReservationPolicy`, comandos de reserva, manejador en el adaptador de procesamiento, barrido, suscriptor de eventos del pedido y repositorio de reservas). Contextos nuevos `orders` y `customers`. `shared/infrastructure/events` registra los suscriptores al arrancar. Migraciones: amplía `stock_commands` y crea `stock_reservations`, `customers`, `carts`, `orders` y `order_lines`. Variables de entorno nuevas para duraciones, límites y el barrido. Fakes y suites de contrato nuevas y ampliadas.
- **Datos:** `docs/database.dbml` suma las cinco tablas y las columnas nuevas de `stock_commands`.
- **Tienda y panel:** sin cambios en este change. La tienda llamará a `POST /public/carts` en el bloque 3 y el panel mostrará los pedidos en el bloque 4.
- **Fase del roadmap:** Bloque 1 de `openspec/ROADMAP.md` («Reservas, pedidos, clientes y código del carrito»). Su puerta de salida es el criterio de aceptación de este change.

## Out of scope

- Pantallas del panel y de la tienda.
- El canal de WhatsApp, el agente y sus herramientas (bloque 2).
- El tablero de casos: aquí solo se guarda el motivo en el pedido y se publica `order.attention_required` (el tablero llega en el bloque 4).
- Listado y búsqueda de pedidos y pantalla de clientas (bloque 4).
- Dirección de entrega, estados «preparado» y «entregado», devoluciones y reembolsos.
- Guardar comprobantes de pago.
- Cupones.
- Editar duraciones y límites desde el panel: por ahora son variables de entorno.
