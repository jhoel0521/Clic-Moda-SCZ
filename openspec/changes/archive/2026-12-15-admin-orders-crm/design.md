# Design

## Resumen

- Un caso es una conversación de `whatsapp-channel`. La columna del tablero se calcula al leer (estado del chat, borrador pendiente y pedido apartado del mismo teléfono); solo se guarda quién tomó el caso y cuándo.
- «En cobro» no congela: alarga `expires_at` de las reservas `ACTIVE`, con un tope de 24 horas desde la primera vez que una persona las tomó. Después de `paid-order-hold`, `FROZEN` significa «pagado, sin plazo» y no se reutiliza. Un adjunto alarga una sola vez 30 minutos (D3).
- La caja de respuesta y «Devolver al agente» son las rutas de `whatsapp-channel`; el tablero suma tomar, aprobar y rechazar borradores.
- «Confirmar pago» vive en la tarjeta: toque en el botón y toque en el diálogo.
- El tablero sondea cada 3 s y calcula el aviso de 5 minutos con la hora del servidor; el sonido se activa con un toque, porque el navegador no deja sonar sin un gesto.

## Context

Ver `proposal.md`. Los encabezados del formato de OpenSpec quedan en inglés.

### Decisiones del dueño y reglas que este change sigue

Citadas de `openspec/ROADMAP.md`:

- «2026-12-08: el equipo son 3 personas, no áreas. Despacho también ve el teléfono de la clienta y abre el chat.»
- «2026-12-02: un pedido pagado no vence y su par no se revende.» y «2026-12-02: la línea de venta de siete pasos. Se paga por WhatsApp, por ahora y siempre.»
- Tablero de casos: un caso es una conversación que necesita seguimiento; las cinco columnas y «gana la que pide que una persona actúe»; cada tarjeta con el motivo, quién la tomó y cuánto lleva esperando; la caja de respuesta; a los 5 minutos sin tomar, la tarjeta se marca y el panel emite un aviso sonoro y visual; Atención y Gerente confirman pagos y cancelan.
- Pedido y reservas: «Solo una persona congela el vencimiento, al tomar el caso o al marcar “comprobante recibido”, con un tope de 24 horas. Un adjunto en un chat con un par apartado da una sola prórroga de 30 minutos. Las dos cosas llegan con `admin-orders-crm`.»
- Modo copiloto: el agente escribe un borrador y una persona lo aprueba, lo corrige o lo rechaza desde el tablero.
- Reglas del agente: «Cuando una persona escribe en un chat, el agente deja de responder en ese chat hasta que la persona devuelve el caso o lo cierra.»
- Decisiones abiertas, con su valor inicial, que este plan usa: «Qué congela una reserva y tope del congelamiento» → «Una persona, prórroga única de 30 minutos por adjunto, tope de 24 horas»; «Horario de atención, mensaje fuera de horario y aviso de casos sin tomar» → «Sonido en el panel abierto».

Todo lo demás de este documento es decisión de diseño de este change.

### Estado verificado del código

Comprobado el 2026-12-15, con `whatsapp-channel` y `sales-agent` planificados como dicen sus `design.md`.

- **Reservas.** Tras `paid-order-hold`, una reserva `FROZEN` no tiene plazo y el barrido solo vence `ACTIVE` con `expires_at <= now`. Un `EXPIRE` ya encolado cuya clave no corresponde al vencimiento actual termina `NOT_DUE` y no escribe (`ReservationPolicy.decide`, `advanceExpiry`): alargar `expires_at` es seguro frente a la cola. `OrderReservationsPort` (`services/api/src/orders/application/ports/order-reservations.port.ts`) tiene `listByHolder` y `freezeAll`; lo implementa `InventoryOrderReservationsAdapter` sobre casos de uso de `inventory`; su contrato está en `services/api/src/orders/testing/order-reservations.contract.ts`.
- **Pedidos.** `POST /orders/:id/confirm-payment` y `POST /orders/:id/cancel` con `@Roles('ATENCION', 'GERENTE')`. «Confirmar pago» concilia y después decide por el estado (`CONFIRM_ROWS` en `services/api/src/orders/domain/entities/order-confirm.ts`): `RESERVED` congela y pasa a `CONFIRMING`; `EXPIRED` registra un pago tardío y vuelve a apartar (`RESERVING`); `CANCELLED` y `REJECTED` responden 409 y abren el caso `PAYMENT_ON_CLOSED_ORDER`; `PAID` y `CONFIRMING` no cambian. Con `paid-order-hold`, un `CONFIRMING` con `SALE_NOT_APPLIED` es una venta retenida (`isHeldSale`): sus reservas quedan `FROZEN` sin plazo (`frozen_until` nulo) y solo se cancela con las ventas bloqueadas; una persona la resuelve desde «Pedidos». `ConfirmDialog.tsx` y `OrderDetail.tsx` ya confirman y cancelan; `apps/admin/src/lib/orders.ts` tiene `canConfirm`, `money` y los textos de estado y motivo.
- **Clientas.** `customers` (`id`, `phone` único, `name`) sin ruta HTTP; `customers.module.ts` exporta `RegisterCustomerUseCase` y `FindCustomerUseCase`. `GET /orders?q=` ya busca por dígitos del teléfono.
- **Personal.** `users` tiene `id` y `name`.
- **Panel.** `AdminLayout.astro` filtra por `managerOnly` y `permission`; hoy las prioridades son Pedidos 1, Inventario 2, Categorías 3, Cuentas 4. `polling.ts` (de `whatsapp-channel`) tiene `watchVisibility` y `usePolling`. `AgentSwitch.tsx` y `AgentStatus.tsx` existen.

## Goals / Non-Goals

**Goals:**
- Pasar la puerta de `admin-orders-crm` tal como está escrita.
- Reutilizar las rutas de conversación, pedido y agente que ya existen; sumar solo lo que la puerta pide.

**Non-Goals:**
- Asignar casos a otra persona, etiquetas, notas internas, plantillas de respuesta.
- Avisos fuera del panel abierto.
- Métricas del piloto (las lee el piloto de las tablas del agente).

## Decisions

### D1. Migración

`1795400000003-AddCaseBoard`:

- `conversations`: `taken_by uuid NULL`, `taken_at timestamptz NULL`; CHECK `CK_conversations_taken`: los dos nulos o los dos con valor.
- `stock_reservations`: `held_since timestamptz NULL` (la primera vez que una persona la tomó para cobrar) y `attachment_extended_at timestamptz NULL` (la prórroga por adjunto ya usada).
- `conversation_messages`: `reviewed_by uuid NULL`, `reviewed_at timestamptz NULL`, `review_outcome varchar(8) NULL` con CHECK `IN ('APPROVED','EDITED','REJECTED')`, `review_reason varchar(220) NULL` (el código del motivo, con `: nota` si la hay), `original_body text NULL`.

### D2. Columnas del tablero

`CaseColumn = 'AGENT' | 'WAITING_PERSON' | 'PERSON' | 'HELD' | 'CLOSED'`. Función pura `caseColumn(facts)` (`services/api/src/conversations/domain/case-column.ts`), en este orden de prioridad:

1. `WAITING_PERSON` si el chat espera a una persona, tiene un borrador `DRAFT` (motivo `DRAFT_PENDING`, «Borrador por aprobar») o su teléfono tiene una venta retenida de `paid-order-hold` (motivo `SALE_NOT_APPLIED`, «La venta de un pago no se aplicó»);
2. `PERSON` si una persona lo atiende;
3. `CLOSED` si está cerrado;
4. `HELD` si el teléfono del chat tiene un pedido `RESERVED`;
5. `AGENT`.

`CaseBoardReader` (`…/domain/case-board.reader.port.ts`), implementado por `SqlCaseBoardReader` (`…/infrastructure/persistence/sql-case-board.reader.ts`): una consulta sobre `conversations` con, por chat, el último mensaje, si hay un `DRAFT`, el nombre de quien lo tomó (`users.name`), la venta retenida más vieja del mismo teléfono (un `CONFIRMING` con `attention_reason = 'SALE_NOT_APPLIED'`: `id` y `number`) y el pedido `RESERVED` más viejo del mismo teléfono (`orders` unido a `customers` por `phone`: `id`, `number`, `total_cents`, el menor `expires_at` de sus reservas `ACTIVE`). Lee tablas de otros contextos en solo lectura, como `SqlCatalogPricing`. `CLOSED` solo trae los cerrados de los últimos 7 días.

`ListCasesUseCase` arma `GET /cases?column=`: `{ serverNow, counts: { AGENT, WAITING_PERSON, PERSON, HELD, CLOSED }, items }` con 50 tarjetas como máximo por columna, `WAITING_PERSON` primero la que más espera. Cada tarjeta: `conversationId`, `contactName`, `contactPhone`, `column`, `reason`, `takenBy` (`{ id, name }` o nulo), `waitingSince` (`state_since` en `WAITING_PERSON`; si no, nulo), `lastMessage`, `heldOrder` (`{ id, code, totalCents, expiresAt }` o nulo), `retainedSale` (`{ id, code }` o nulo) y `draftId`. El `code` de la tarjeta sale de `OrderCode` de `orders/domain`, que `conversation.mappers.ts` importa en lugar de repetir el algoritmo. «En cobro» (D3) solo toca reservas `ACTIVE`: las `FROZEN` de una venta retenida no cambian.

Por qué calculada: el estado del chat y el del pedido ya existen y cambian por caminos distintos; guardar la columna obligaría a mantenerla en cada uno.

### D3. «En cobro» y la prórroga por adjunto

En `inventory` (`StockReservationsRepository` y tres casos de uso nuevos en `services/api/src/inventory/application/use-cases/collection-hold.use-cases.ts`), escrituras directas y condicionales sobre las reservas `ACTIVE` de un titular con `expires_at > now`, como `freezeAll`:

- `holdForCollection(holder, now, capSeconds)`: `held_since = COALESCE(held_since, now)`, `expires_at = GREATEST(expires_at, held_since + capSeconds)`. Tomar otra vez no pasa del tope: el tope se cuenta desde la primera toma.
- `releaseCollectionHold(holder, now, ttlSeconds)`: para las que tienen `held_since`, `expires_at = LEAST(expires_at, now + ttlSeconds)`. `held_since` queda, así que volver a tomar no da otras 24 horas.
- `extendForAttachment(holder, now, { seconds, capSeconds })`: si `attachment_extended_at` es nulo, `expires_at = expires_at + seconds` y `attachment_extended_at = now`. Una sola vez por reserva. Si la reserva tiene `held_since`, el vencimiento nuevo es como mucho `held_since + capSeconds`: en el tope no cambia nada, no cuenta como cambiada y deja `attachment_extended_at` nulo, así que si el caso se devuelve después la clienta conserva su prórroga. Nunca acorta un plazo.

`capSeconds` es `COLLECTION_HOLD_MAX_SECONDS` (86400), `ttlSeconds` es `RESERVATION_TTL_SECONDS` y `seconds` es `ATTACHMENT_EXTENSION_SECONDS` (1800).

Los tres casos de uso de inventario usan el reloj de la aplicación. `OrderReservationsPort` suma `holdForCollection(holder)`, `releaseCollectionHold(holder)` y `extendForAttachment(holder)`, sin `now`, cada uno con el número de reservas que cambió. `orders` suma, en `services/api/src/orders/application/use-cases/chat-order-holds.use-cases.ts`:

- `HoldChatOrdersUseCase({ phone })`, `ReleaseChatOrdersHoldUseCase({ phone })` y `ExtendChatOrdersForAttachmentUseCase({ phone })`: recorren los pedidos `RESERVED` de ese teléfono;
- `HoldOrderForCollectionUseCase({ orderId })`: un pedido `RESERVED`; otro estado da `OrderTransitionConflictError`.

`OrdersModule` los exporta.

En `conversations`, `ChatOrdersPort` (`…/application/ports/chat-orders.port.ts`) con `hold(phone)`, `release(phone)` y `extendForAttachment(phone)`; `ChatOrdersAdapter` (`…/infrastructure/orders/chat-orders.adapter.ts`) es la única importación de `orders` que hace `conversations`, sobre los casos de uso exportados.

- **Tomar** (`TakeCaseUseCase`): `Conversation.take(by, now)` (estado `PERSON`, `taken_by`, `taken_at`), y después `ChatOrdersPort.hold`.
- **Devolver** y **cerrar**: los casos de uso de `whatsapp-channel` limpian `taken_by` y llaman a `ChatOrdersPort.release`.
- **Adjunto**: `ProcessInboundUseCase`, después de derivar por `ATTACHMENT`, llama a `ChatOrdersPort.extendForAttachment`.
- **Comprobante recibido**: `POST /orders/:id/collection-hold` (Atención y Gerente), con `HoldOrderForCollectionUseCase`.

Un fallo del puerto al tomar, devolver o recibir un adjunto se registra y no deshace el cambio del chat: el chat ya quedó en manos de una persona, que ve el vencimiento en la tarjeta.

Por qué alargar en vez de congelar: `FROZEN` es hoy «pagado, sin plazo» (`paid-order-hold` D1); volver a darle plazo obliga a distinguir dos congelamientos en el barrido, la conciliación y la vista pública. Alargar `expires_at` usa el mecanismo que la cola ya respeta, y la tienda muestra la hora nueva sin cambios. Alternativa descartada: `FROZEN` con `frozen_until` para el congelamiento manual, que anticipaba `paid-order-hold`.

### D4. Tomar, responder y aprobar

Rutas nuevas en `CasesController` (`…/infrastructure/http/cases.controller.ts`), Atención y Gerente:

- `GET /cases?column=`.
- `GET /cases/alerts`: `{ serverNow, unclaimed: [{ conversationId, waitingSince }] }`, los casos en `WAITING_PERSON` sin dueño; una consulta indexada por `state`, para el aviso de todas las pantallas (D8).
- `POST /orders/:id/confirm-payment` acepta un cuerpo opcional `{ expectedStatus: 'RESERVED' }`. Con él, si el pedido, ya conciliado dentro de `modify`, no está en ese estado, `confirmPaymentChange` no anota nada, no abre ningún caso y la API responde 409 `ORDER_STATUS_CHANGED` con `details: { status }` (`OrderStatusChangedError`; `DomainErrorFilter` suma `details` al cuerpo solo cuando el error lo trae, así ninguna respuesta que ya existe cambia). Sin él, todo sigue como hoy («Pedidos» no lo manda). La tarjeta lo manda siempre: el servidor decide con el estado de ese momento, y la ruta lleva el `id` de la tarjeta, así que nunca confirma otro pedido de la misma clienta. Un pedido borrado por plazo responde 404.
- `POST /cases/:id/take`: 200 con la tarjeta. Tomar un caso que tomó otra persona lo pasa a quien toma (el equipo es de 3); un caso cerrado da 409.
- `POST /conversations/:id/drafts/:messageId/approve` `{ body? }`: sin `body` o con el mismo, `APPROVED`; con otro, `EDITED` y `original_body`. El mensaje pasa de `DRAFT` a `PENDING` con `reviewed_by` y se envía con `SendOutboundUseCase`. Un borrador revisado sale aunque el chat ya no esté en `AGENT`: `claimOutbound` exige el estado del chat solo a los mensajes `AGENT` sin `reviewed_by`. El texto corregido no pasa por el validador: lo escribe una persona.
- `POST /conversations/:id/drafts/:messageId/reject` `{ reason, note? }`: `reason` en `WRONG_DATA`, `TONE`, `NOT_NEEDED`, `OTHER` (con `note` obligatoria); el mensaje pasa a `DISCARDED` con `REJECTED`.
- Un borrador ya revisado da 409 `DRAFT_ALREADY_REVIEWED`.
- `GET /drafts`: los borradores pendientes de todos los chats, el más viejo primero.

`GET /conversations` suma el filtro `phone`. La caja de respuesta usa `POST /conversations/:id/staff-messages`, que ya pausa al agente. Si nadie tenía el caso, responder lo toma a nombre de quien escribe, con lo mismo que `TakeCaseUseCase` (también alarga la reserva); si lo tenía otra persona, el dueño no cambia. Así no queda un caso «Persona atendiendo» sin dueño.

### D5. Clientas

En `customers`: `CustomerSearchReader` (`services/api/src/customers/domain/customer-search.reader.port.ts`) y `SqlCustomerSearchReader`, que busca por nombre (sin importar mayúsculas ni tildes) o por dígitos del teléfono, 20 por página, con `ordersCount`, `lastOrderAt` y `conversationId` (lectura de `orders` y `conversations`). `GET /customers?q=&page=` (Atención y Gerente) en `CustomersController`. El detalle en el panel usa `GET /orders?q=<teléfono>` y `GET /conversations?phone=`.

### D6. Textos del agente

`agent` suma `SaveAgentTextUseCase` y `ResetAgentTextUseCase` (borra la fila: vuelve el genérico) con `PUT /agent/texts/:key` `{ body }` (1 a 4000 caracteres) y `DELETE /agent/texts/:key`, solo Gerente. Las corridas siguientes usan el texto nuevo; no hay caché.

### D7. Configuración

En `env.schema.ts`, sus pruebas y `.env.example`. En producción, `docker-compose.prod.yml` pasa cada variable al servicio `api` con `environment` y `${VARIABLE:-valor por defecto}` desde `deploy/.env` (D3 de `production-deploy`: ningún servicio usa `env_file`), y `deploy/.env.example` la lista con su comentario.

| Variable | Valores | Por defecto |
|---|---|---|
| `COLLECTION_HOLD_MAX_SECONDS` | 1800 a 172800 | 86400 |
| `ATTACHMENT_EXTENSION_SECONDS` | 60 a 7200 | 1800 |

### D8. Panel

- **Permisos** (`session.ts`): `texts:edit` (Gerente). `chats:work` (de `whatsapp-channel`) abre «Casos» y «Clientas».
- **Menú** (`AdminLayout.astro`): «Casos» (`/casos`, icono `inbox`, `chats:work`, prioridad 1), «Pedidos» 2, «Inventario» 3, «Clientas» (`/clientas`, icono `users`, `chats:work`, prioridad 4), «Categorías» 5, «Cuentas» 6, «Agente» (`/agente`, icono `bot`, `texts:edit`, sin prioridad). En el teléfono, Atención y el Gerente ven «Casos», «Pedidos», «Inventario», «Clientas» y «Más»; Despacho tiene 4 enlaces y no ve «Más» (`nav.test.ts` lo comprueba por rol).
- **Proxy:** `cases`, `cases/alerts`, `cases/<uuid>/take`, `drafts`, `conversations/<uuid>/drafts/<uuid>/(approve|reject)`, `orders/<uuid>/collection-hold` (ya pasa por `orders/…`), `customers` y `agent/texts`, `agent/texts/<clave>`.
- **`/casos`** (isla `CaseBoard.tsx`, lógica pura en `apps/admin/src/lib/cases.ts`):
  - Arriba, `AgentSwitch.tsx` y `AgentStatus.tsx`.
  - Pestañas por columna con su número, en el teléfono, con nombres cortos que caben en dos filas a 360 px: «Esperan», «Con persona», «Apartados», «Agente» y «Cerrados» (en ese orden), y el nombre completo de la columna como encabezado de la lista abierta; en pantallas de 1024 px o más, las cinco columnas una al lado de la otra con su nombre completo. Por defecto, «Esperan».
  - Tomar un caso que tenía otra persona anuncia «Ahora lo atiendes tú (lo tenía Ana)».
  - Cada tarjeta: nombre o teléfono, motivo en palabras, «Tomado por Ana» o «Sin tomar», «Esperando hace 6 min» (con la hora en `title` y en un `time`), el pedido apartado con su código, total y «Vence a las 18:30», y sus acciones: «Tomar» (si no lo tomó quien mira), «Confirmar pago» (con `heldOrder` y `orders:write`) y «Abrir». La acción principal de la tarjeta es «Tomar» en `WAITING_PERSON` y «Confirmar pago» en `HELD`.
  - **Confirmar pago desde la tarjeta:** la tarjeta dice «Datos de las 10:42» (la `serverNow` del sondeo que la trajo). El botón abre `ConfirmDialog` («¿Confirmar el pago de A-0012 por Bs 349,90?», «Datos de las 10:42», «Confirmar pago» y «Volver»); aceptar llama a `POST /orders/<id de la tarjeta>/confirm-payment` con `{ expectedStatus: 'RESERVED' }`. Son 2 toques desde el tablero. Al terminar se anuncia «Pago confirmado: A-0012» y el foco vuelve a la tarjeta. Un 409 `ORDER_STATUS_CHANGED` deja el diálogo abierto con un texto por estado: `EXPIRED` «A-0012 venció después de esa lectura. No se confirmó nada: ábrelo en Pedidos para registrar el pago tardío»; `CANCELLED` o `REJECTED` «A-0012 ya no está apartado. No se confirmó nada»; `CONFIRMING` o `PAID` «El pago de A-0012 ya estaba confirmado»; un 404 «A-0012 ya no existe. No se confirmó nada». Cerrar el diálogo pide los casos otra vez.
  - Una tarjeta con `retainedSale` dice «La venta de un pago no se aplicó» y enlaza «Revisar en Pedidos» (`/pedidos?pedido=<id>`); no ofrece «Confirmar pago» para ese pedido.
  - **Sin tomar:** `minutesWaiting(card, serverNow)` con la hora del servidor de la respuesta. Con 5 minutos o más y sin tomar, la tarjeta lleva el borde con el token `warning`, icono y el texto «Sin tomar hace 5 min» (nunca solo color, sin parpadeo); el aviso general y el sonido son los de `UnclaimedAlert` (abajo), que también está en esta pantalla.
  - Sondea `GET /cases` cada 3 s con la pestaña visible (`usePolling`). El sondeo no mueve el foco ni el desplazamiento, y no cierra un diálogo ni el detalle abiertos. Si un sondeo falla, el tablero sigue mostrando lo último con «Sin conexión: datos de las 10:42» y vuelve a pedir en el siguiente.
- **Aviso de casos sin tomar en todo el panel** (isla `UnclaimedAlert.tsx` en `AdminLayout.astro`, solo con `chats:work`; el panel no usa `ClientRouter`, así que cada página la monta de nuevo). El panel abierto en cualquier pantalla cuenta como «panel abierto».
  - Sondea `GET /cases/alerts` cada 3 s con la pestaña visible. Con `newlyOverdue` de `apps/admin/src/lib/cases.ts` (hora del servidor, 5 minutos) decide qué casos cruzaron el límite.
  - Muestra una franja bajo la cabecera con icono, «Hay 1 caso sin tomar hace más de 5 minutos» y el enlace «Ver casos», en una región `aria-live="polite"` que habla solo cuando ese número cambia.
  - «Activar sonido» (botón con su estado en texto, «Sonido activado»), en la franja y en «Casos». La preferencia se guarda en `localStorage`. El navegador exige un gesto por página: `apps/admin/src/lib/alert-sound.ts` crea el `AudioContext` y lo reanuda en el primer `pointerdown` o `keydown` de cada página. Si toca sonar y el sonido sigue suspendido, la franja dice «Toca la pantalla para oír los avisos».
  - Suena una vez por caso al cruzar los 5 minutos (un tono de 0,3 s, sin archivo de audio). Los casos que ya sonaron se guardan en `sessionStorage`, para no volver a sonar al cambiar de pantalla.
- **Detalle del caso** (`CaseDetail.tsx`, en una hoja como el detalle de pedidos, con `?caso=<id>`): los mensajes (reutiliza la vista de mensajes del simulador, que pasa a `apps/admin/src/components/ChatMessages.tsx`), la caja «Responder» (`textarea` con etiqueta, «Enviar»), «Tomar», «Devolver al agente», «Cerrar chat», el pedido apartado con «Confirmar pago» y «Comprobante recibido», y el borrador pendiente con «Aprobar y enviar», «Corregir» (abre el texto en un `textarea`, «Enviar corregido») y «Rechazar» (diálogo con el motivo en radios y la nota). Aprobar o rechazar un borrador ya revisado dice «Otra persona ya revisó este borrador» y lo quita de la vista. Un 409 de la ventana de 24 horas dice «Pasaron más de 24 horas desde su último mensaje: escríbele desde la app de WhatsApp».
- **`/clientas`** (isla `CustomersBoard.tsx`): buscador «Nombre o WhatsApp», resultados con nombre, WhatsApp, pedidos y último pedido; al abrir una, sus pedidos (con el detalle de pedidos existente) y «Ver chat», que abre `/casos?caso=<id>`.
- **`/agente`** (isla `AgentTextsEditor.tsx`): un formulario por texto con su etiqueta («Envíos», «Pagos», «Cambios», «Guía de tallas», «Horarios», «Dirección»), «Texto genérico» o «Texto del negocio» en palabras, contador de caracteres, «Guardar» y «Volver al genérico» (con diálogo). Guardar desactiva su botón y anuncia «Guardado».
- **Estados.** Cada pantalla tiene cargando, vacío con su texto, error de red con «Reintentar» y errores de campo bajo el campo con `aria-invalid`; lo escrito se conserva.
- **Teléfono.** A 360 px, sin desplazamiento horizontal; controles de 44 px o más; las acciones de una tarjeta, separadas 8 px.
- **Leyes de UX.** Hick: una acción principal por tarjeta y por pantalla («Tomar», «Confirmar pago», «Enviar», «Buscar», «Guardar»), las demás secundarias. Fitts: controles de 44 × 44 px o más; en el teléfono, la caja de respuesta y «Enviar» al pie del detalle. Final de cada flujo: confirmar el pago termina con «Pago confirmado: A-0012»; responder, con el mensaje al final del chat; guardar un texto, con «Guardado».
- **Términos nuevos.** «Caso», «Tomar», «Devolver al agente», «Comprobante recibido», «Borrador», «Clientas». Se suman al glosario de `.ux/standard/users.md` con `ux-discover`, fuera de este change.

## Risks / Trade-offs

- **[Sonido bloqueado por el navegador]** Sin «Activar sonido», o sin un toque en la página nueva, no suena. El aviso visual vale igual; la puerta se prueba con el sonido activado y un toque en la página.
- **[Panel cerrado]** Con el panel cerrado no hay aviso. Es el valor inicial de la hoja de ruta («Sonido en el panel abierto»); los socios deciden si hace falta más antes del piloto.
- **[Un par apartado 24 horas]** Tomar un caso y olvidarlo retiene el par hasta un día. Devolver o cerrar lo vuelve a 30 minutos; la tarjeta muestra el vencimiento.
- **[El teléfono une chat y pedido]** Un pedido hecho con otro número no aparece en el chat. La persona lo busca en «Pedidos».
- **[Sondeo cada 3 s]** Con 3 personas y la pestaña visible, son unas 60 lecturas por minuto de cada ruta: poco para la API. Tiempo hasta ver un caso derivado: el trabajador lo toma en `CONVERSATION_POLL_MS` (250 ms), deriva sin llamar al modelo en un adjunto, y el tablero lo lee en el siguiente sondeo (3 s como mucho): queda bajo 5 s.

## Migration Plan

1. Desplegar la API: la migración corre sola; las variables tienen valor por defecto.
2. Desplegar el panel.
3. Vuelta atrás: el `down` borra las columnas nuevas. Una reserva alargada sigue con su `expires_at` y vence a su hora.

## Open Questions

| Pregunta | Opciones | Valor inicial | Quién decide |
|---|---|---|---|
| ¿Qué pasa con la reserva al devolver o cerrar un caso tomado? | (a) vuelve a 30 minutos; (b) sigue hasta su tope de 24 horas | (a) | Los socios, con la decisión abierta del congelamiento |
| ¿Responder desde el panel toma el caso si nadie lo tenía? | (a) sí, y alarga la reserva; (b) no, queda «Persona atendiendo» sin dueño | (a) | El dueño |
| ¿Tomar un caso que tomó otra persona? | (a) se lo pasa a quien toma; (b) pide confirmación; (c) no se puede | (a) | El dueño |

## Para los changes siguientes

- **Piloto:** mide aprobados, corregidos y rechazados con su motivo en `conversation_messages`, y los bloqueos en `agent_runs`.
- **Segunda fase de las cuentas:** la pantalla de clientas puede sumar la cuenta validada del número.

## Anexo A. Ubicación de cada pieza

| Pieza | Capa | Archivo |
|---|---|---|
| `caseColumn`, `Conversation.take` | domain | `services/api/src/conversations/domain/case-column.ts`, `entities/conversation.entity.ts` |
| `CaseBoardReader` | domain | `services/api/src/conversations/domain/case-board.reader.port.ts` |
| `ChatOrdersPort` | application | `services/api/src/conversations/application/ports/chat-orders.port.ts` |
| `ListCasesUseCase`, `TakeCaseUseCase`, `ApproveDraftUseCase`, `RejectDraftUseCase`, `ListDraftsUseCase` | application | `services/api/src/conversations/application/use-cases/` |
| `SqlCaseBoardReader` (con la lectura de `GET /cases/alerts`), `ChatOrdersAdapter`, `CasesController` | infrastructure | `services/api/src/conversations/infrastructure/` |
| Escrituras de «en cobro» | domain e infrastructure de `inventory` | `services/api/src/inventory/domain/stock-reservations.repository.port.ts`, `…/infrastructure/persistence/typeorm-stock-reservations.repository.ts` |
| Casos de uso de «en cobro» | application de `inventory` | `services/api/src/inventory/application/use-cases/collection-hold.use-cases.ts` |
| `OrderReservationsPort` ampliado, casos de uso del chat | application de `orders` | `services/api/src/orders/application/` |
| `CustomerSearchReader`, `SqlCustomerSearchReader`, `CustomersController` | `customers` | `services/api/src/customers/` |
| `SaveAgentTextUseCase`, `ResetAgentTextUseCase` | application de `agent` | `services/api/src/agent/application/use-cases/` |
| Migración | shared | `services/api/src/shared/infrastructure/database/migrations/1795400000003-AddCaseBoard.ts` |

## Anexo B. Pruebas de contrato por puerto

| Puerto | Implementación | Fake | Contrato |
|---|---|---|---|
| `CaseBoardReader` (nuevo) | `SqlCaseBoardReader` | `InMemoryCaseBoardReader` | `caseBoardReaderContract` |
| `ChatOrdersPort` (nuevo) | `ChatOrdersAdapter` | `FakeChatOrders` | `chatOrdersContract` |
| `CustomerSearchReader` (nuevo) | `SqlCustomerSearchReader` | `InMemoryCustomerSearchReader` | `customerSearchReaderContract` |
| `StockReservationsRepository` (ampliado) | `TypeOrmStockReservationsRepository` | `InMemoryStockReservations` | su contrato, con casos de las tres escrituras |
| `OrderReservationsPort` (ampliado) | `InventoryOrderReservationsAdapter` | `FakeOrderReservations` | su contrato, con los mismos casos |
| `ConversationMessagesRepository` (ampliado) | `TypeOrmConversationMessages` | `InMemoryConversationMessages` | su contrato, con aprobar, corregir, rechazar y el reclamo de un borrador revisado |

Cada contrato corre contra el fake en un `*.spec.ts` y contra Postgres en una e2e; primero los casos que siembran y leen.
