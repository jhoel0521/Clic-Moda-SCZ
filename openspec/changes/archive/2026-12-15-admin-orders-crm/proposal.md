# Proposal

## Why

Con el canal y el agente funcionando, el equipo de 3 personas necesita ver en un solo lugar qué chats necesitan a alguien, quién atiende cada uno y cuánto llevan esperando, y poder cobrar sin que la reserva venza mientras habla con la clienta. Es el último change de la etapa 4 de `openspec/ROADMAP.md` y reutiliza la lista de «Pedidos» de `web-order-flow`.

## What Changes

- **Tablero de casos** (`/casos`): un caso es una conversación. Cinco columnas: agente atendiendo, espera a una persona, persona atendiendo, apartado en espera de pago y cerrado; si a un caso le corresponden dos, gana la que pide que una persona actúe. Cada tarjeta muestra el motivo, quién lo tomó y cuánto lleva esperando. El tablero se actualiza cada 3 s.
- **Tomar y devolver un caso.** Tomar lo deja «persona atendiendo» a nombre de quien lo toma. Devolverlo al agente o cerrarlo lo libera.
- **«En cobro».** Tomar un caso alarga las reservas de los pedidos apartados de ese chat hasta 24 horas desde la primera vez; «Comprobante recibido» hace lo mismo desde el pedido. Un adjunto en un chat con un pedido apartado da una sola prórroga de 30 minutos. Devolver o cerrar el caso vuelve a dejar 30 minutos.
- **Caja de respuesta** en el detalle del caso: la persona escribe y la clienta lo recibe como mensaje de una persona.
- **Confirmar el pago desde la tarjeta:** «Confirmar pago» y su diálogo, 2 toques a 360 px.
- **Aviso de casos sin tomar:** a los 5 minutos, en cualquier pantalla del panel abierto, aparece el aviso y, con el sonido activado, el panel suena; la tarjeta queda marcada.
- **Pantalla de clientas** (`/clientas`): buscar por nombre o WhatsApp y ver sus pedidos y su chat.
- **Textos del agente** (`/agente`): el Gerente edita los seis textos del negocio o vuelve al genérico.
- **Cola de aprobación del modo copiloto:** los borradores del agente esperan en el tablero; una persona los aprueba, los corrige o los rechaza con un motivo.

## Puerta de salida

La de la hoja de ruta, copiada tal cual («Etapa 4», «`admin-orders-crm`»):

- confirmar un pago en 2 toques o menos a 360 px de ancho;
- un caso derivado aparece en el tablero en 5 s o menos, con su motivo;
- un caso sin tomar se marca y suena a los 5 minutos, con el panel abierto;
- tomar un caso congela su reserva, y un adjunto da 1 sola prórroga de 30 minutos;
- la respuesta escrita en el panel llega al simulador como mensaje de una persona;
- flujos de Playwright en verde.

## Capabilities

### New Capabilities
- `case-board`: el tablero de casos en la API y en el panel: columnas, tarjetas, tomar, devolver, cerrar, caja de respuesta, confirmar el pago desde la tarjeta y el aviso de casos sin tomar.
- `collection-hold`: «en cobro»: alargar las reservas al tomar el caso o con «Comprobante recibido», la prórroga única por adjunto y lo que pasa al devolver.
- `copilot-approval`: la cola de borradores y aprobar, corregir o rechazar.
- `admin-customers`: la pantalla de clientas y su búsqueda.
- `agent-texts-editing`: la edición de los textos del agente.

### Modified Capabilities
- `order-lifecycle`: «Confirmar pago» acepta el estado que se leyó y responde 409 si ya cambió, sin anotar nada (la tarjeta del tablero lo usa). Se suma como requisito nuevo; los que existen no cambian.

Los cambios a rutas de `whatsapp-channel` y `sales-agent` suman comportamiento sin cambiar sus requisitos.

## Impact

- **API (`services/api`):** migración `1795400000003-AddCaseBoard` (`conversations.taken_by` y `taken_at`; `stock_reservations.held_since` y `attachment_extended_at`; columnas de revisión en `conversation_messages`); `conversations` suma el lector del tablero, tomar, aprobar y rechazar, y un adaptador hacia `orders`; `orders` suma tres casos de uso, amplía `OrderReservationsPort` y suma el estado esperado a «Confirmar pago»; `inventory` suma tres escrituras de reservas; `customers` suma su búsqueda; `agent` suma guardar y borrar textos; `ARCHITECTURE.md` y `docs/database.dbml`.
- **Panel (`apps/admin`):** `/casos`, `/clientas` y `/agente`; permisos `texts:edit`; menú con prioridades nuevas; proxy.
- **Tienda (`apps/shop`):** sin cambios.
- **Fase del roadmap:** etapa 4, «Automatizar con WhatsApp», tercer change. Empieza con `whatsapp-channel` y `sales-agent` cerrados, y con `paid-order-hold` archivado (la venta retenida).

## Out of scope

- El adaptador real de WhatsApp, el piloto y su medición.
- Aviso al celular o al número del equipo, horario de atención y mensaje fuera de horario (decisión abierta de los socios; valor inicial: sonido con el panel abierto).
- Borrar chats y comprobantes viejos (decisión abierta, 90 días de valor inicial).
- Reintentar la venta desde el panel (`paid-order-hold`, Open Questions).
- La segunda fase de las cuentas y `growth-seo-analytics`.
