# Proposal

## Why

La línea de venta del dueño tiene siete pasos (2026-12-02); el séptimo es preparar y entregar el pedido pagado. Hoy un pedido termina en `PAID` y desde ahí el equipo vuelve al cuaderno: nada dice si el par ya se sacó del estante, si ya salió o si la clienta ya lo recibió, y un pedido «A domicilio» no guarda a dónde va. El dueño decidió (2026-12-08) que el equipo son 3 personas y no áreas, y que Despacho ve el teléfono de la clienta y abre el chat. Este change cierra la etapa 1 del roadmap con la puerta: «Despacho marca «preparado» y «entregado» desde el teléfono; un pedido a domicilio guarda su dirección; la página de la clienta muestra el estado.»

## Puerta de salida

Copiada de `openspec/ROADMAP.md` («`order-delivery`»): «Despacho marca «preparado» y «entregado» desde el teléfono; un pedido a domicilio guarda su dirección; la página de la clienta muestra el estado.»

| Parte | Escenarios | Tarea |
|---|---|---|
| Despacho marca «preparado» y «entregado» desde el teléfono | `admin-orders` «Prepare from the phone», «Deliver with confirmation» y «Dispatch screen on a phone»; `order-delivery` «Prepared then delivered» | 2.4, 6.3, 6.4 y 6.5 |
| Un pedido a domicilio guarda su dirección | `order-delivery` «Address of a home delivery» y «Home delivery without address» | 2.3, 2.4 y 4.1 |
| La página de la clienta muestra el estado | `shop-checkout` «Ready for pickup», «Ready to send» y «Delivered»; `shop-account-pages` «Delivered order in the list» | 5.1 y 4.1 |

## What Changes

- **El pedido pagado tiene un paso de entrega.** Un pedido `PAID` pasa por «Por preparar», «Preparado» y «Entregado». El estado del pedido sigue `PAID`: la entrega es un dato aparte, con la hora y la persona de cada paso; el panel muestra solo la hora. «Entregado» significa que la clienta, o quien recibe por ella, ya tiene el pedido en la mano, también a domicilio.
- **Rutas nuevas del personal.** `POST /orders/:id/prepared` y `POST /orders/:id/delivered` marcan cada paso. Los tres roles pueden marcarlos; Despacho solo sobre pedidos `PAID`, como ya lee. Repetir un paso no cambia nada.
- **La dirección de entrega del pedido a domicilio.** `PUT /orders/:id/delivery` cambia la modalidad (domicilio o recojo en el showroom) y guarda la dirección de entrega de un pedido a domicilio. La escribe el equipo en el panel, con lo que la clienta le dice por WhatsApp; Atención puede escribirla antes del pago. Un pedido a domicilio no se puede marcar «Preparado» sin dirección de entrega.
- **La lista del personal filtra por paso de entrega.** `GET /orders?delivery=pending|prepared|delivered` trae los pagados en ese paso: por preparar y preparados, del pago más antiguo al más nuevo; entregados, de la entrega más reciente a la más antigua.
- **«Pedidos» → «Pagados» es la pantalla de Despacho.** Tres filtros («Por preparar», «Preparados», «Entregados»); el buscador encuentra cualquier pedido pagado sin filtro de paso; cada fila muestra la modalidad, la dirección de entrega y el paso; el detalle tiene un bloque «Entrega» con la modalidad y la dirección de entrega editables y un solo botón para el paso siguiente. Funciona en un teléfono de 360 px.
- **La clienta ve el paso.** La página del pedido (`/pedido/<id>`) y «Mis pedidos» dicen «Listo para recoger», «Listo para enviar» o «Entregado». La vista pública suma el paso de entrega y nunca la dirección.
- **Base de datos.** Una migración suma a `orders` el paso de entrega, sus horas, quién marcó cada paso y la dirección de entrega, con CHECK que guardan sus reglas.
- **Glosario.** «Recojo» pasa a «retirar el pedido en el showroom, que es el almacén» en `.ux/standard/users.md`, como ya dicen la tienda y el panel.
- **Privacidad.** La política de privacidad suma la dirección de entrega a los datos que se guardan.

## Capabilities

### New Capabilities

- `order-delivery`: el paso de entrega de un pedido pagado, las rutas para marcarlo y la modalidad y la dirección de entrega.

### Modified Capabilities

- `order-lifecycle`: «Order routes are restricted by role» suma las tres rutas nuevas.
- `order-desk`: la lista filtra por paso de entrega y cada fila trae la entrega.
- `web-checkout`: la vista pública del pedido suma el paso de entrega.
- `shop-checkout`: la página del pedido explica el paso de entrega.
- `admin-orders`: la pestaña «Pagados» es la pantalla de Despacho y el detalle tiene el bloque «Entrega».
- `customer-order-history`: «Mis pedidos» en la API suma el paso de entrega, sin la dirección.
- `shop-account-pages`: la política de privacidad nombra la dirección de entrega y «Mis pedidos» nombra el paso de entrega.

## Impact

- **API (`services/api`):** contexto `orders` (entidad, casos de uso nuevos, rutas, lista, vista pública, lectura de «Mis pedidos»). Sin eventos nuevos.
- **Tienda (`apps/shop`):** `src/lib/order-status.ts`, `src/components/OrderStatusBlock.astro`, `src/pages/pedido/[id].astro`, `src/pages/cuenta/pedidos.astro`, `src/pages/privacidad.astro` y sus pruebas.
- **Panel (`apps/admin`):** `src/lib/orders.ts`, `src/components/OrdersBoard.tsx`, `src/components/OrderDetail.tsx`, el componente nuevo `src/components/DeliveryBlock.tsx`, `src/components/ui.tsx` (`TextAreaField`), `playwright.config.ts`, `e2e/support/session.ts` y el flujo Playwright nuevo `e2e/despacho.spec.ts`. Sin permiso nuevo y sin tocar `src/lib/proxy-paths.ts`.
- **Datos:** migración `1795200000002-AddOrderDelivery`; `docs/database.dbml`.
- **Documentos:** `services/api/ARCHITECTURE.md`, `.ux/standard/users.md` y `.ux/standard/CHANGELOG.md`.
- **Fase del roadmap:** Etapa 1 («La línea de venta con personas») de `openspec/ROADMAP.md`, paso 7 de la línea de venta. Se aplica después de `web-order-flow` (lo pide el roadmap) y de `customer-accounts` (este change toca su vista de «Mis pedidos» y su política de privacidad). Va después de `paid-order-hold` solo por el orden de las migraciones (`1795200000001` antes de `1795200000002`) y porque usa la prop `message` que ese change suma a `ConfirmDialog`; no depende de su comportamiento.

## Out of scope

- El costo del envío y su cobro (Open Questions del design): se acuerda en el chat, como hoy.
- Un paso «Enviado» entre «Preparado» y «Entregado».
- Cancelar un pedido `PAID` con devolución, por ejemplo con el par dañado o faltante (Open Questions del design). Mientras tanto, la devolución se hace fuera del sistema y el Gerente corrige el inventario desde «Inventario».
- Que la clienta escriba su dirección en la tienda (Open Questions del design).
- Deshacer un paso de entrega.
- Avisos automáticos a la clienta al preparar o entregar (WhatsApp, correo): llegan con el canal de WhatsApp.
- Repartidores, rutas, zonas o seguimiento del envío.
- Devoluciones y cambios de talla después de entregar.
- Ventas en el showroom sin pedido.
