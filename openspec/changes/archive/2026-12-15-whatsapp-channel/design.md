# Design

## Resumen

- Contexto nuevo `conversations`: una conversación por número y canal, con todos sus mensajes, entrantes y salientes, en una tabla.
- **Serialización por conversación (decisión que pide la hoja de ruta):** los mensajes entrantes son la cola. Un trabajador reclama, con una sola sentencia ya confirmada, el mensaje pendiente más antiguo de una conversación que no tenga otro en proceso, y lo procesa fuera de toda transacción, con un plazo de reclamo (D4).
- **Salida como mucho una vez:** `PENDING` → `SENDING` (confirmado antes de llamar al canal) → `SENT`. Un `SENDING` que nadie marcó nunca se reenvía: pasa a `UNKNOWN` y el caso va a una persona (D5).
- La pausa por chat es el estado de la conversación: escribir como persona la deja en «persona atendiendo» en la misma transacción que guarda el mensaje, y el envío de una respuesta del agente vuelve a mirar ese estado al reclamarse (D6).
- `ChannelPort` con un adaptador, el simulador; `ConversationResponderPort` con un respondedor que siempre deriva, que `sales-agent` reemplaza.
- El panel suma «Simulador» para el Gerente.

## Context

Ver `proposal.md`. Los encabezados del formato de OpenSpec quedan en inglés.

### Decisiones del dueño y reglas que este change sigue

Citadas de `openspec/ROADMAP.md`:

- «Solo la API oficial de WhatsApp» (Decisiones cerradas, sin fecha) y «Solo la API oficial de WhatsApp. No se usan herramientas no oficiales que se conectan por código QR» (Reglas transversales).
- «El bucle del agente corre dentro de la API» (Decisiones cerradas).
- «2026-12-09: no se fijó un máximo de gasto mensual para WhatsApp. Lo que se quiere es el CRM. El chip para un número nuevo no se compró. Se aprovecha que la clienta es quien empieza el chat.»
- «2026-12-08: el equipo son 3 personas, no áreas.»
- Reglas del agente: «Todo adjunto pasa a una persona sin que el modelo lo interprete»; «Cuando una persona escribe en un chat, el agente deja de responder en ese chat hasta que la persona devuelve el caso o lo cierra»; «Un interruptor en el panel apaga el agente y pasa todos los chats a personas»; la respuesta fija «Te atiende una persona del equipo en unos minutos».
- Seguridad y datos: «Cada mensaje entrante se procesa una sola vez y en orden por conversación. La respuesta se guarda como pendiente antes de enviarse y, si no se sabe si salió, el caso pasa a una persona»; «Los adjuntos se guardan en almacenamiento privado, separado de las imágenes del catálogo, y los ven quienes confirman pagos».
- Conexión de WhatsApp: después del último mensaje de la clienta el negocio escribe con libertad durante 24 horas.
- Puertos y adaptadores: el canal tiene el simulador de chat en el panel como adaptador local; el real se construye «después de que los socios elijan la conexión».

Todo lo demás de este documento es decisión de diseño de este change.

### Estado verificado del código

Comprobado el 2026-12-15 sobre la rama `feat/customer-accounts`, con `web-order-flow` y `customer-accounts` aplicados y `paid-order-hold` y `order-delivery` por aplicar.

- **Cola de stock.** `TypeOrmStockProcessingAdapter` (`services/api/src/inventory/infrastructure/persistence/typeorm-stock-processing.adapter.ts`) elige con `CANDIDATES` el comando `PENDING` más antiguo de cada variante y lo procesa dentro de una transacción con `pg_try_advisory_xact_lock(NS_PROCESS, …)`; el intento se cuenta en otra transacción ya confirmada (`countAttempt`). `StockCommandProcessor` (`…/infrastructure/queue/stock-command-processor.ts`) es un bucle con `onApplicationBootstrap`, `STOCK_QUEUE_WORKER=off` y espera entre vueltas.
- **Entregas de eventos.** `EventDispatcher` (`services/api/src/shared/infrastructure/events/event-dispatcher.ts`) reclama con `EventDeliveriesPort.claimNext(now, leaseMs)` una entrega con el intento ya sumado y un plazo de reclamo (`DELIVERY_POLICY.leaseMs`), ejecuta al suscriptor fuera de la transacción y marca. Garantía: al menos una vez.
- **Candados.** `services/api/src/shared/infrastructure/database/advisory-locks.ts` define `NS_ENQUEUE`, `NS_PROCESS`, `NS_ORDER_CUSTOMER` y `NS_ORDER_IDEMPOTENCY`.
- **Errores.** `services/api/src/shared/domain/errors/domain.error.ts` tiene `ValidationError`, `NotFoundError`, `ConflictError`, `ForbiddenError` y `FieldValidationError`; `DomainErrorFilter` los traduce.
- **Roles.** `@Roles` está en `services/api/src/identity/infrastructure/http/roles.decorator.ts`.
- **Archivos subidos.** `MediaAdminController` (`services/api/src/media/infrastructure/http/media-admin.controller.ts`) usa `FileInterceptor('file', { limits })` de `@nestjs/platform-express`.
- **Reloj.** `ClockPort` (`services/api/src/shared/application/clock.port.ts`) con `SystemClock` y `FakeClock`; `ClockModule` no es global.
- **Última migración:** `1795100000001-CreateCustomerAccounts.ts`; `paid-order-hold` suma `1795200000001` y `order-delivery` `1795200000002`.
- **Panel.** El proxy (`apps/admin/src/pages/api/[...path].ts`) reenvía JSON y, para `isMedia`, los bytes sin interpretar. `apps/admin/src/lib/proxy-paths.ts` decide qué rutas pasan. `AdminLayout.astro` filtra `allLinks` por `managerOnly` y `permission`, y `splitNav` (`apps/admin/src/lib/nav.ts`) deja 4 enlaces y «Más» cuando hay más de 5. `OrdersBoard.tsx` tiene `watchVisibility` y `usePolling` (sondeo solo con la pestaña visible). `ConfirmDialog.tsx` es el diálogo de confirmación.
- **No existe** ningún código de canal, conversación, agente ni modelo.

## Goals / Non-Goals

**Goals:**
- Pasar los puntos de la puerta que son del canal (proposal, «Puerta de salida»).
- Dejar a `sales-agent` un solo punto de enchufe (`ConversationResponderPort`) y a `admin-orders-crm` las rutas de conversación que reutilizará.
- Reutilizar los patrones de la cola y del despachador en vez de crear otros.

**Non-Goals:**
- El adaptador real y su webhook, plantillas, horario de atención.
- Avisar en tiempo real al panel: el panel sondea, como «Pedidos».
- Borrar los chats de quien compró (Open Questions).

## Decisions

### D1. Contexto `conversations` y sus tablas

Migración `1795400000001-CreateConversations` (`services/api/src/shared/infrastructure/database/migrations/`):

- `conversations`: `id uuid PK`; `channel varchar(16) NOT NULL` (hoy solo `SIMULATOR`); `contact_phone varchar(16) NOT NULL` (E.164); `contact_name varchar(80) NULL`; `state varchar(16) NOT NULL` con CHECK `IN ('AGENT','WAITING_PERSON','PERSON','CLOSED')`; `handoff_reason varchar(32) NULL`; `state_since timestamptz NOT NULL`; `last_inbound_at timestamptz NULL`; `created_at`, `updated_at`. `UQ_conversations_contact` sobre `(channel, contact_phone)`; `IDX_conversations_activity` sobre `updated_at DESC`.
- `chat_attachments`: `id uuid PK`, `conversation_id` (`ON DELETE CASCADE`), `content_type varchar(32) NOT NULL`, `size_bytes int NOT NULL`, `bytes bytea NOT NULL`, `created_at`.
- `conversation_messages`: `id uuid PK`; `conversation_id` (`ON DELETE CASCADE`); `seq bigint GENERATED ALWAYS AS IDENTITY` (orden de llegada); `channel varchar(16) NOT NULL`; `direction varchar(3)` CHECK `IN ('IN','OUT')`; `author varchar(8)` CHECK `IN ('CUSTOMER','AGENT','STAFF','SYSTEM')`; `body text NULL` (hasta 4096 caracteres, CHECK); `attachment_id uuid NULL` (FK); `external_id varchar(128) NULL`; `status varchar(12) NOT NULL`; `reply_to uuid NULL`; `staff_id uuid NULL`; `attempts int NOT NULL DEFAULT 0`; `lease_until timestamptz NULL`; `provider_message_id varchar(128) NULL`; `failure varchar(32) NULL`; `created_at`, `sent_at NULL`.
  - CHECK de estados por dirección: `IN` admite `PENDING`, `PROCESSING`, `DONE`, `SKIPPED`; `OUT` admite `DRAFT`, `PENDING`, `SENDING`, `SENT`, `UNKNOWN`, `FAILED`, `DISCARDED`. `DRAFT` lo usa `sales-agent` en modo copiloto.
  - `UQ_conversation_messages_external` único sobre `(channel, external_id)` donde `direction = 'IN'`: la entrada sin duplicados.
  - `UQ_conversation_messages_reply` único sobre `(reply_to, author)` donde `reply_to IS NOT NULL`: una sola respuesta del agente y una sola respuesta fija por mensaje entrante.
  - `IDX_conversation_messages_inbound` sobre `(conversation_id, seq)` donde `direction = 'IN' AND status IN ('PENDING','PROCESSING')`.
- `channel_settings`: una fila (`id = 1`, CHECK), `agent_enabled boolean NOT NULL DEFAULT true`, `changed_at`, `changed_by uuid NULL`. La migración inserta la fila.
- `simulator_deliveries`: `id uuid PK`, `provider_message_id varchar(128)` único, `to_phone varchar(16)`, `body text`, `created_at`. Es lo que «recibió el teléfono» simulado.

Por qué una sola tabla de mensajes: el registro de la conversación, la cola de entrada y la salida pendiente son la misma fila vista en tres momentos; separarlas obliga a copiar y a juntar. `seq` da el orden aunque dos mensajes lleguen en el mismo milisegundo.

Por qué los adjuntos en `bytea`: el negocio recibe pocos comprobantes al mes; la base ya tiene copias y es privada. Un puerto de almacenamiento nuevo (o el bucket de `media`) sumaría una pieza que mantener y un riesgo de mezclarlos con las imágenes públicas. Tope: `CHANNEL_ATTACHMENT_MAX_BYTES` (por defecto 5 MB). Alternativa descartada: `MediaStoragePort` de `media`; su ruta pública sirve todo lo que guarda.

### D2. Dominio

En `services/api/src/conversations/domain/`:

- `value-objects/contact-phone.vo.ts`: `ContactPhone.of(raw)` acepta E.164 (`^\+[1-9]\d{7,14}$`) y lanza `FieldValidationError` en `phone`. `contact-name.vo.ts`: `ContactName.parse(raw)` limpia controles y espacios y corta a 80; vacío da nulo. `message-body.vo.ts`: `MessageBody.of(raw)` de 1 a 4096 caracteres tras recortar.
- `value-objects/conversation-values.ts`: `CONVERSATION_STATES`, `CHANNELS = ['SIMULATOR']`, `AUTHORS`, `INBOUND_STATUSES`, `OUTBOUND_STATUSES` y `HANDOFF_REASONS` (`ATTACHMENT`, `AGENT_OFF`, `SEND_FAILED`, `SEND_UNKNOWN`, `PROCESSING_FAILED`, `RESPONDER`); `sales-agent` suma los suyos. La columna no tiene CHECK: la lista vive en el dominio. `HANDOFF_TEXT = 'Te atiende una persona del equipo en unos minutos'`.
- `attachment-kind.ts`: `attachmentKind(bytes)` reconoce JPEG, PNG, WebP y PDF por sus primeros bytes; otro tipo da nulo.
- `entities/conversation.entity.ts`: `Conversation` con funciones puras que devuelven `{ conversation, changed }`:
  - `receive(now)`: guarda `lastInboundAt`; `CLOSED` pasa a `AGENT`.
  - `handOff(reason, now)`: `AGENT` o `CLOSED` pasan a `WAITING_PERSON` con el motivo y `sendFixedReply = true`; `WAITING_PERSON` o `PERSON` no cambian y `sendFixedReply = false`.
  - `staffWrote(now)`: cualquier estado pasa a `PERSON`; el motivo se conserva.
  - `returnToAgent(now)`: `WAITING_PERSON` o `PERSON` pasan a `AGENT` y limpian el motivo; `AGENT` no cambia; `CLOSED` da `CONFLICT`.
  - `close(now)`: todo pasa a `CLOSED`.
  - `agentMaySpeak()`: verdadero solo en `AGENT`.
  - `windowOpen(now)`: `lastInboundAt` existe y tiene menos de 24 horas.
- `conversations.repository.port.ts` (`CONVERSATIONS_REPOSITORY`) y `conversation-messages.repository.port.ts` (`CONVERSATION_MESSAGES`), con los métodos de D3 a D7.

### D3. Entrada sin duplicados

`ReceiveInboundUseCase` (`services/api/src/conversations/application/use-cases/receive-inbound.use-case.ts`) recibe `{ channel, externalId, phone, name, body, attachment: { bytes, contentType } | null, receivedAt }`:

1. Valida teléfono, nombre y cuerpo; un adjunto sin tipo reconocido o mayor que el tope da `FieldValidationError` en `file`. Un mensaje sin texto ni adjunto da error en `body`.
2. `ConversationMessagesRepository.receive(input, now)` hace en una transacción: busca o crea la conversación (`INSERT … ON CONFLICT (channel, contact_phone) DO UPDATE SET updated_at`), aplica `receive`, guarda el adjunto y el mensaje `IN` `PENDING` con `INSERT … ON CONFLICT (channel, external_id) WHERE direction = 'IN' DO NOTHING`. Si el mensaje ya existía, no cambia nada y devuelve `{ duplicate: true, messageId }` del existente.
3. Si la conversación tiene otro nombre de contacto, lo actualiza (el perfil de WhatsApp puede cambiar).

El simulador no da su propio `externalId`: lo manda el panel (un uuid por envío) para que «enviar dos veces» sea probable desde la pantalla y en las pruebas.

### D4. Serialización por conversación

Es la decisión que la hoja de ruta pide a este design.

- **Cola.** Los mensajes `IN` `PENDING` son la cola; `seq` da el orden.
- **Reclamo.** `ConversationMessagesRepository.claimNextInbound(now, leaseSeconds)` es una sola sentencia confirmada:

  ```sql
  UPDATE conversation_messages m
     SET status = 'PROCESSING', attempts = m.attempts + 1, lease_until = $2
   WHERE m.id = (
     SELECT i.id FROM conversation_messages i
      WHERE i.direction = 'IN'
        AND (i.status = 'PENDING' OR (i.status = 'PROCESSING' AND i.lease_until <= $1))
        AND NOT EXISTS (
          SELECT 1 FROM conversation_messages o
           WHERE o.conversation_id = i.conversation_id AND o.direction = 'IN'
             AND o.seq < i.seq AND o.status IN ('PENDING','PROCESSING'))
      ORDER BY i.seq LIMIT 1
      FOR UPDATE SKIP LOCKED)
  RETURNING *;
  ```

  Un mensaje solo se reclama si es el más antiguo sin terminar de su conversación; uno `PROCESSING` con plazo vivo frena a los siguientes de su conversación y no a las demás. Dos trabajadores no toman el mismo por `SKIP LOCKED`. No hace falta un candado consultivo.
- **Proceso fuera de transacción.** El agente tarda hasta 10 s; mantener una transacción abierta ese tiempo retendría una conexión y bloquearía filas. Por eso el patrón es el del despachador de eventos (reclamo con plazo e intento contado), no el de la cola de stock (todo en una transacción).
- **Fin.** `finishInbound(id, attempts, status)` marca `DONE` o `SKIPPED` solo si el mensaje sigue `PROCESSING` con ese `attempts`: un trabajador que perdió el plazo no pisa al que lo retomó.
- **Plazo y reintentos.** `CONVERSATION_LEASE_SECONDS` (por defecto 60, mayor que el tope de espera del modelo de `sales-agent`). Si un mensaje se reclama por cuarta vez, `ProcessInboundUseCase` no llama al respondedor: deriva con `PROCESSING_FAILED` y lo marca `DONE`.
- **Trabajador.** `ConversationWorker` (`services/api/src/conversations/infrastructure/queue/conversation-worker.ts`), copia de la forma de `StockCommandProcessor`: bucle desde `onApplicationBootstrap`, `CONVERSATION_WORKER=off` lo apaga (las pruebas avanzan con `drainConversations`), sondeo `CONVERSATION_POLL_MS` (por defecto 250). Cada vuelta llama a `ProcessInboundUseCase` y a `FailStaleSendingUseCase` (D5).

Alternativa descartada: un candado consultivo por conversación durante todo el proceso, como en la cola de stock. Retiene una conexión 10 s por chat activo. Alternativa descartada: entregar cada mensaje por `EventDispatcher`. Su garantía es «al menos una vez» y no ordena por conversación.

### D5. Salida como mucho una vez

`SendOutboundUseCase` (`…/application/use-cases/send-outbound.use-case.ts`) envía un mensaje `OUT` `PENDING` ya guardado:

1. `claimOutbound(id, now)`: `UPDATE … SET status = 'SENDING', attempts = attempts + 1 WHERE id = $1 AND status = 'PENDING'` y, si el autor es `AGENT`, además `AND EXISTS` la conversación en `AGENT`, `AND` `channel_settings.agent_enabled`. Confirma antes de seguir. Si no reclama y el mensaje es del agente, lo pasa a `DISCARDED` (el chat se pausó o se apagó el agente mientras se escribía).
2. Si la ventana de 24 horas está cerrada (`windowOpen`), pasa a `FAILED` con `failure = 'WINDOW_CLOSED'` sin llamar al canal. Si el autor es `AGENT`, además deriva la conversación a una persona con `SEND_FAILED` (`replyTo` nulo y sin respuesta fija, que tampoco saldría): si no, la clienta no recibiría nada y nadie lo vería. Con autor `SYSTEM` o `STAFF` no deriva: el chat ya está en `WAITING_PERSON` o `PERSON`, y `handOff` sobre esos estados no cambia nada.
3. `ChannelPort.send({ messageId, to, body })`.
4. `markSent(id, providerMessageId, now)`.

Si el canal lanza `ChannelRejectedError` (sabe que no salió), el mensaje queda `FAILED` y la conversación deriva con `SEND_FAILED`. Cualquier otra excepción, o una caída entre 3 y 4, deja el mensaje `SENDING`.

`FailStaleSendingUseCase`: cada vuelta del trabajador pasa a `UNKNOWN` los `SENDING` con más de `CONVERSATION_LEASE_SECONDS` y deriva su conversación con `SEND_UNKNOWN`. Nunca vuelve a `PENDING`. Así, una falla inyectada entre enviar y marcar no produce un segundo envío.

Las respuestas se crean con `UQ_conversation_messages_reply`: si el mensaje entrante se vuelve a procesar tras perder el plazo, la respuesta guardada se reutiliza y, si ya estaba `SENDING`, `SENT` o `UNKNOWN`, no se vuelve a enviar.

Alternativa descartada: reenviar con una clave de idempotencia del proveedor. La Cloud API de WhatsApp no la ofrece; no se puede contar con ella.

### D6. Procesar un mensaje, pausa y derivación

`ProcessInboundUseCase` (`…/application/use-cases/process-inbound.use-case.ts`), por mensaje reclamado:

1. Con adjunto: deriva con `ATTACHMENT` y termina. Nunca llama al respondedor.
2. Conversación fuera de `AGENT`: termina con `SKIPPED`. Los mensajes que llegan con el chat pausado quedan en el registro y no se responden después: al devolver el caso, el agente responde desde el siguiente mensaje.
3. Agente apagado (`channel_settings`): deriva con `AGENT_OFF`.
4. Con una respuesta guardada para este mensaje (reproceso): la envía si sigue `PENDING` y termina.
5. `ConversationResponderPort.respond({ conversationId, inboundMessageId })` devuelve `{ kind: 'REPLY', body }`, `{ kind: 'DRAFT', body }` o `{ kind: 'HANDOFF', reason }`. Un error del respondedor deriva con `RESPONDER`.
6. `REPLY`: guarda la respuesta `AGENT` `PENDING` y la envía (D5). `DRAFT`: la guarda `DRAFT` y no envía. `HANDOFF`: deriva.

`HandOffUseCase`: en una transacción aplica `handOff` y, si `sendFixedReply`, guarda un mensaje `SYSTEM` `PENDING` con `HANDOFF_TEXT` y `reply_to` el mensaje entrante (sin entrante, al apagar o en `SEND_UNKNOWN`, no hay respuesta fija); después lo envía. La respuesta fija sale una vez por derivación.

**Pausa.** `SendStaffMessageUseCase` guarda en una transacción el mensaje `STAFF` `PENDING` con `staff_id` y aplica `staffWrote` (estado `PERSON`); después lo envía. Desde que la petición responde, el reclamo de cualquier respuesta del agente de ese chat falla (D5, paso 1) y la respuesta queda `DISCARDED`. La pausa es inmediata; el límite de 5 s de la puerta se mide en la prueba con un respondedor que tarda 2 s.

**Devolver y cerrar.** `ReturnToAgentUseCase` y `CloseConversationUseCase` aplican su función. Devolver un chat `CLOSED` da `ConversationStateConflictError` (409 `CONVERSATION_STATE_CONFLICT`).

**Interruptor.** `SetAgentSwitchUseCase` guarda `agent_enabled`, `changed_at` y `changed_by`. Al apagar, `ConversationsRepository.setAgentSwitch(false, by, now)` pasa, en la misma transacción que guarda el interruptor, a `WAITING_PERSON` con `AGENT_OFF`, en una sentencia y sin respuesta fija masiva, solo las conversaciones `AGENT` que esperan una respuesta: las que tienen un mensaje `IN` `PENDING` o `PROCESSING`, o cuyo último mensaje es de la clienta y tiene menos de 24 horas. Las demás siguen `AGENT` hasta que la clienta vuelva a escribir: entonces el paso 3 las deriva con `AGENT_OFF` antes de cualquier respuesta automática. Encender no cambia ninguna conversación.

Cómo cumple «pasa todos los chats a personas»: con el agente apagado, ningún chat recibe una respuesta automática. El que espera una respuesta pasa a una persona al apagar; el que no espera nada pasa en cuanto la clienta escribe, y un borrador o una respuesta del agente que estaba saliendo se descarta (D5, paso 1). Pasar también los chats viejos llenaría el tablero de `admin-orders-crm` de casos sin nada que hacer y dispararía su aviso de 5 minutos por cada uno.

### D7. Puertos de aplicación

- `services/api/src/conversations/application/ports/channel.port.ts`: `ChannelPort.send(message: { messageId: string; to: string; body: string }): Promise<{ providerMessageId: string }>`, token `CHANNEL`, y `ChannelRejectedError`. El canal no envía adjuntos: el agente y las personas solo mandan texto en esta etapa.
- `…/application/ports/conversation-responder.port.ts`: `ConversationResponderPort.respond(input): Promise<ResponderDecision>`, token `CONVERSATION_RESPONDER`. Implementación de este change: `AlwaysHandOffResponder` (`…/infrastructure/responder/always-hand-off.responder.ts`), que devuelve `HANDOFF` con `RESPONDER`. `sales-agent` cambia el enlace del token.
- `…/application/ports/channel-settings.ts`: `CHANNEL_SETTINGS` con `{ leaseSeconds, attachmentMaxBytes }`, armado en el módulo con `useFactory`.

### D8. Adaptador local: el simulador

`SimulatorChannel` (`services/api/src/conversations/infrastructure/simulator/simulator-channel.ts`): `send` inserta en `simulator_deliveries` con `provider_message_id = 'sim-' + messageId` y `ON CONFLICT DO NOTHING`, y devuelve ese id. Un teléfono que no es E.164 lanza `ChannelRejectedError`.

`CHANNEL_ADAPTER` (`env.schema.ts`): `z.enum(['simulator']).default('simulator')`. El módulo elige el adaptador con un `useFactory`; el día del adaptador real se suma un valor. Las rutas del simulador (D9) solo se registran con `simulator`.

**Contrato.** `channelContract(make)` (`services/api/src/conversations/testing/channel.contract.ts`); `make()` devuelve `{ channel, received(to) }`:

- envía un texto y el destino lo recibe una vez, con el `providerMessageId` devuelto;
- dos `send` del mismo `messageId` dan el mismo `providerMessageId` (el simulador lo permite; el real no lo promete, y por eso D5 nunca reenvía);
- un destino inválido lanza `ChannelRejectedError`;
- el cuerpo llega igual, con saltos de línea y emojis.

Corre contra `RecordingChannel` (fake en memoria, `…/testing/recording-channel.ts`) en un `*.spec.ts` y contra `SimulatorChannel` con Postgres en `services/api/test/conversations/simulator-channel.e2e-spec.ts`. El fake suma `failNext(kind)` para inyectar `ChannelRejectedError` o un error sin respuesta, y cuenta las llamadas.

### D9. Rutas

Todas con `@Roles('GERENTE', 'ATENCION')` salvo donde se dice. Controlador `ConversationsController` (`…/infrastructure/http/conversations.controller.ts`):

- `GET /conversations?page=&state=`: página de 20, por `updated_at DESC`, con `id`, `channel`, `contactPhone`, `contactName`, `state`, `handoffReason`, `stateSince`, `lastInboundAt` y el último mensaje (`author`, `body` hasta 120 caracteres, `hasAttachment`, `createdAt`).
- `GET /conversations/:id/messages?after=<seq>`: hasta 100 mensajes por `seq`, con `id`, `seq`, `direction`, `author`, `body`, `attachment` (`{ id, contentType, sizeBytes }` o nulo), `status`, `failure`, `createdAt`, `sentAt`.
- `GET /conversations/:id/attachments/:attachmentId`: los bytes con su tipo, `Cache-Control: private, no-store`, `Content-Disposition: inline`, `X-Content-Type-Options: nosniff` y `Content-Security-Policy: default-src 'none'; sandbox`: el navegador no adivina otro tipo y un PDF o una imagen no pueden ejecutar nada. El tipo es el que dio `attachmentKind` al guardar, nunca el que mandó el cliente. 404 si el adjunto no es de esa conversación.
- `POST /conversations/:id/staff-messages` `{ body }`: 201 con el mensaje tal como quedó tras enviar. 409 `CHAT_WINDOW_CLOSED` con la ventana cerrada, sin guardar nada.
- `POST /conversations/:id/return` y `POST /conversations/:id/close`: 200 con la conversación.
- `GET /channel/agent-switch` y `PUT /channel/agent-switch` `{ enabled: boolean }`.
- `GET /channel/info`: `{ adapter }`.

`SimulatorController` (`…/infrastructure/http/simulator.controller.ts`), solo con `CHANNEL_ADAPTER=simulator` y solo `@Roles('GERENTE')`: `POST /channel/simulator/inbound` en multipart con `externalId`, `phone`, `name`, `body` y `file` opcional (`FileInterceptor` con `CHANNEL_ATTACHMENT_MAX_BYTES`); 201 con `{ conversationId, messageId, duplicate }`.

Los errores van por el filtro único. Ninguna ruta es pública.

### D10. Configuración

En `services/api/src/shared/infrastructure/config/env.schema.ts`, sus pruebas y `services/api/.env.example`. En producción, `docker-compose.prod.yml` pasa cada variable al servicio `api` con `environment` y `${VARIABLE:-valor por defecto}` desde `deploy/.env` (D3 de `production-deploy`: ningún servicio usa `env_file`), y `deploy/.env.example` la lista con su comentario.

| Variable | Valores | Por defecto |
|---|---|---|
| `CHANNEL_ADAPTER` | `simulator` | `simulator` |
| `CONVERSATION_WORKER` | `on`, `off` | `on` |
| `CONVERSATION_POLL_MS` | 20 a 10000 | 250 |
| `CONVERSATION_LEASE_SECONDS` | 15 a 600 | 60 |
| `CHANNEL_ATTACHMENT_MAX_BYTES` | 10240 a 10485760 | 5242880 |

`useTestDatabase` (`services/api/test/support/`) suma `CONVERSATION_WORKER=off`, y `drainAll` suma una vuelta de conversaciones hasta que no quede nada (`drainConversations`).

### D11. Panel: «Simulador»

- **Permisos** (`apps/admin/src/lib/session.ts`): `chats:simulate` (Gerente), `chats:work` (Gerente y Atención; lo usa `admin-orders-crm`) y `agent:switch` (Gerente y Atención).
- **Menú** (`AdminLayout.astro`): «Simulador», `/simulador`, icono `chat` nuevo en `apps/admin/src/lib/icons.ts`, `permission: 'chats:simulate'`, sin `priority`: en el teléfono va dentro de «Más». La prueba de `nav.ts` comprueba, para el Gerente, que los 4 visibles son los mismos con y sin «Simulador».
- **Proxy** (`apps/admin/src/lib/proxy-paths.ts`): acepta `conversations`, `conversations/<uuid>/messages`, `…/staff-messages`, `…/return`, `…/close`, `conversations/<uuid>/attachments/<uuid>`, `channel/agent-switch`, `channel/info` y `channel/simulator/inbound`. `isRawPath(path)` suma a `isMedia` el envío del simulador y la descarga de adjuntos, que viajan sin interpretar (`[...path].ts` usa `isRawPath` donde hoy usa `isMedia`). `MEDIA_RESPONSE_HEADERS` de `[...path].ts` suma `content-disposition`, `x-content-type-options` y `content-security-policy`, y para la descarga de un adjunto el proxy pone `X-Content-Type-Options: nosniff` y la misma `Content-Security-Policy` aunque la API no las mande.
- **Pantalla** (`apps/admin/src/pages/simulador.astro`, isla `apps/admin/src/components/ChatSimulator.tsx`, lógica pura en `apps/admin/src/lib/chats.ts`):
  - Arriba, `AgentSwitch.tsx`: un interruptor con etiqueta visible «Agente automático» y su estado en texto («Encendido» o «Apagado»). Apagar pide confirmación con `ConfirmDialog` («¿Apagar el agente? Los chats que esperan respuesta pasan a personas ahora; los demás, cuando la clienta escriba»); encender no.
  - Si `GET /channel/info` no dice `simulator`, la pantalla dice «El simulador está apagado en esta instalación» y nada más.
  - Lista de chats simulados (teléfono, nombre, estado en palabras y último mensaje) y «Nuevo chat» (teléfono con `toE164Bo` de `apps/admin/src/lib/phone.ts` y nombre).
  - Vista del chat: los mensajes en orden, con autor en texto («Clienta», «Agente», «Persona», «Sistema»), estado de los salientes que no son `SENT` en palabras («Enviando…», «No se sabe si salió», «No salió», «Descartado: el chat estaba en pausa», «Borrador») y los adjuntos como enlace «Ver adjunto». «No se sabe si salió» suma «Revisa en WhatsApp antes de repetirlo». Una región `aria-live="polite"` anuncia solo los mensajes nuevos que no escribió quien mira; el sondeo no mueve el foco, el desplazamiento ni lo escrito en los formularios.
  - Arriba del chat, siempre a la vista: «Simulador: nada de esto sale a WhatsApp». Dos formularios con su etiqueta y su botón con nombre propio: «Escribir como clienta» (texto, «Adjuntar archivo», `accept="image/jpeg,image/png,image/webp,application/pdf"`, y «Enviar como clienta») y «Escribir como persona» («Enviar como persona»). Un archivo de otro tipo o de más de 5 MB muestra bajo el campo «Solo fotos JPG, PNG o WebP, o PDF, de hasta 5 MB» y no se envía. Al enviar, el mensaje aparece al final del chat, el campo queda vacío y el foco sigue en él. El primero manda un `externalId` nuevo por envío; «Reenviar el último» repite el último `externalId` para probar el duplicado.
  - Estado del chat en texto («Agente atendiendo», «Espera a una persona: <motivo>», «Persona atendiendo», «Cerrado») con «Devolver al agente» y «Cerrar chat»; cerrar pide confirmación con `ConfirmDialog` («¿Cerrar el chat? Si la clienta vuelve a escribir, la atiende el agente»).
  - Sondea los mensajes cada 2 s con la pestaña visible (`watchVisibility` y `usePolling` pasan de `OrdersBoard.tsx` a `apps/admin/src/lib/polling.ts`, sin cambiar su comportamiento).
- **Estados de interfaz.** Cargando, vacío («Todavía no hay chats. Crea uno con “Nuevo chat”»), error de red con «Reintentar», envío con el botón desactivado y «Enviando…», y error de validación bajo su campo con `aria-invalid` y el texto conservado.
- **Teléfono.** A 360 px la lista y el chat van uno debajo del otro, el formulario queda al final del chat, cada control mide 44 px o más y nada desborda en horizontal. La acción principal de la vista del chat es «Enviar como clienta». Cada pantalla tiene una sola acción principal; las demás son secundarias.

### D12. Borrado por plazo de los chats

`privacy-retention` (aplicado antes) borra en una pasada diaria lo de quien nunca pagó y no conoce los chats, que guardan teléfono, nombre, texto y comprobantes. Este change suma los chats a esa misma pasada, con su mismo modo (`RETENTION_PURGE`, `simulate` por defecto), su mismo plazo (`RETENTION_NEVER_PAID_DAYS`) y su mismo registro. Usa las piezas con el nombre de su `design.md` (D3, D5, D6, D7, D10).

- **Qué se borra:** una conversación sin ningún mensaje creado después del corte, con `updated_at` anterior al corte, sin mensajes `IN` `PENDING` o `PROCESSING`, y cuyo teléfono no tiene ningún pedido guardado (`NOT EXISTS` un pedido de una fila de `customers` con ese `phone`). Las claves en cascada de D1 borran sus mensajes y sus adjuntos.
- **Con un caso abierto se espera:** una conversación en `WAITING_PERSON` o `PERSON` que cumple lo demás no se borra y se cuenta aparte, como los pedidos con un caso abierto.
- **Orden:** después de los pedidos y las clientas de la misma pasada; así el chat de quien tenía solo pedidos nunca pagados se borra en la pasada que borra esos pedidos.
- **Concurrencia:** lotes de `RETENTION_BATCH` (50) en su transacción, con `SELECT … FOR UPDATE SKIP LOCKED` sobre `conversations` y la condición evaluada otra vez sobre la fila bloqueada. Si la clienta escribe mientras tanto, `receive` espera la fila; al borrarse, su `INSERT … ON CONFLICT` crea una conversación nueva. Si `receive` tomó la fila antes, la pasada la salta.
- **Piezas:** `RetentionRepository` suma `countConversations(cutoffs)` (`{ conversations, conversationsHeldByCase }`, las mismas condiciones sin candados) y `purgeConversations(cutoffs)` (cuántas borró); `RunRetentionUseCase` llama solo a la primera en `SIMULATE` (la prueba de que una simulación no escribe suma `purgeConversations` a los dobles que fallan si se los llama) y, en `APPLY`, a `purgeConversations` después de `purgeCustomers` y a `countConversations` después de borrar, para los retenidos; `SqlRetentionRepository` lo hace con SQL sobre las tablas de `conversations`, como ya hace con `orders`. `RetentionReport` suma `conversationsDeleted` y `conversationsHeldByCase`; la migración de D1 suma a `retention_runs` `conversations_deleted` y `conversations_held_by_case` (`int NOT NULL DEFAULT 0`) y el `down` las quita. La línea de D5 de `privacy-retention` suma al final, después de `retenidos por stock <n>`, `, chats <n>, chats retenidos por un caso abierto <n>`.
- **Entregas del simulador:** `simulator_deliveries` guarda teléfono y texto; la pasada real (`APPLY`) también borra sus filas anteriores al mismo corte, dentro de `purgeConversations` y sin conteo propio. `SIMULATE` no las borra.
- **`/privacidad`:** «Qué guardamos» suma «Tus chats con la tienda por WhatsApp, con las fotos y archivos que mandes.»; «Cuánto tiempo guardamos tus datos» suma «Si nunca compraste, borramos tus chats con la tienda y lo que mandaste por ellos {neverPaidDays} días después del último mensaje.», y el texto sin plazos nombra también los chats de quien no compró.

Por qué en la pasada de `privacy`: es una sola regla de plazo, un solo interruptor y un solo registro que el Gerente lee antes de encender el borrado. Alternativa descartada: un barrido propio en `conversations`; duplicaría el modo, el plazo y el registro.

## Risks / Trade-offs

- **[Un `SENDING` que sí salió queda como «no se sabe»]** Una persona revisa y escribe si hace falta. Es lo que pide la regla «si no se sabe si salió, el caso pasa a una persona».
- **[Mensajes en pausa sin respuesta automática]** Al devolver el caso, el agente no contesta lo que la clienta escribió durante la pausa. La persona que devuelve el caso ya lo leyó; contestar tarde algo viejo confunde más.
- **[Adjuntos en la base]** Crecen las copias. Con el tope de 5 MB y el volumen del negocio son pocos megas al mes; los de quien nunca compró se borran por plazo (D12).
- **[El sondeo del panel]** 2 s en el simulador. Solo con la pestaña visible.
- **[Un solo canal]** `UQ_conversations_contact` por canal: el mismo número en el simulador y en el canal real serían dos conversaciones. Se acepta: el simulador no corre junto al canal real.

## Migration Plan

1. Desplegar la API: la migración corre sola; las variables tienen valor por defecto.
2. Desplegar el panel.
3. Vuelta atrás: el `down` borra las cinco tablas (se pierden los chats simulados) y las dos columnas de `retention_runs`. El código anterior no las lee.
4. La pasada diaria de `privacy` empieza a contar los chats en su modo actual; con `RETENTION_PURGE=simulate` solo los cuenta.

## Open Questions

| Pregunta | Opciones | Valor inicial | Quién decide |
|---|---|---|---|
| ¿Quién usa el simulador? | (a) solo el Gerente; (b) Gerente y Atención | (a) | El dueño |
| ¿Quién puede encender y apagar el agente? | (a) Gerente y Atención; (b) solo el Gerente | (a) | El dueño |
| ¿Qué pasa con los chats de quien sí compró? | (a) se quedan mientras quede un pedido de ese teléfono; (b) se borran a los N días sin actividad aunque haya compras; (c) se borran solo los comprobantes | (a) | Los socios, con los plazos de `privacy-retention` |

Ninguna cambia la puerta.

## Para los changes siguientes

- **`sales-agent`:** enlaza `CONVERSATION_RESPONDER` con el agente, suma sus motivos a `HANDOFF_REASONS` y usa `DRAFT` en modo copiloto. Lee la conversación con `ConversationMessagesRepository.history` (texto y autores, sin teléfono ni nombre) por un puerto propio.
- **`admin-orders-crm`:** reutiliza `GET /conversations`, los mensajes, los adjuntos, `staff-messages`, `return`, `close` y `AgentSwitch.tsx`; suma quién tomó el caso y el tablero. La prórroga por adjunto se engancha después de guardar un mensaje con adjunto.
- **Adaptador real:** implementa `ChannelPort`, pasa `channelContract` y suma su webhook, que llama a `ReceiveInboundUseCase`.

## Anexo A. Ubicación de cada pieza

| Pieza | Capa | Archivo |
|---|---|---|
| `ContactPhone`, `ContactName`, `MessageBody` | domain | `services/api/src/conversations/domain/value-objects/` |
| Listas, `HANDOFF_TEXT` | domain | `services/api/src/conversations/domain/value-objects/conversation-values.ts` |
| `attachmentKind` | domain | `services/api/src/conversations/domain/attachment-kind.ts` |
| `Conversation` | domain | `services/api/src/conversations/domain/entities/conversation.entity.ts` |
| `ConversationMessage` | domain | `services/api/src/conversations/domain/entities/conversation-message.entity.ts` |
| Errores (`ConversationNotFoundError`, `ConversationStateConflictError`, `ChatWindowClosedError`) | domain | `services/api/src/conversations/domain/errors/conversation.errors.ts` |
| `ConversationsRepository`, `ConversationMessagesRepository` | domain | `services/api/src/conversations/domain/*.repository.port.ts` |
| `ChannelPort`, `ConversationResponderPort`, `ChannelSettings` | application | `services/api/src/conversations/application/ports/` |
| Casos de uso de D3 a D6 y las lecturas de D9 | application | `services/api/src/conversations/application/use-cases/` |
| DTOs | application | `services/api/src/conversations/application/dtos/conversation.dtos.ts` |
| Repositorios SQL | infrastructure | `services/api/src/conversations/infrastructure/persistence/` |
| `SimulatorChannel` | infrastructure | `services/api/src/conversations/infrastructure/simulator/simulator-channel.ts` |
| `AlwaysHandOffResponder` | infrastructure | `services/api/src/conversations/infrastructure/responder/always-hand-off.responder.ts` |
| `ConversationWorker` | infrastructure | `services/api/src/conversations/infrastructure/queue/conversation-worker.ts` |
| Controladores y esquemas | infrastructure | `services/api/src/conversations/infrastructure/http/` |
| Módulo | composición | `services/api/src/conversations/conversations.module.ts` |
| Fakes y contratos | testing | `services/api/src/conversations/testing/` |
| Migración | shared | `services/api/src/shared/infrastructure/database/migrations/1795400000001-CreateConversations.ts` |
| Variables | shared | `services/api/src/shared/infrastructure/config/env.schema.ts` |
| Borrado por plazo de los chats (D12) | infrastructure de `privacy` | `services/api/src/privacy/domain/retention.repository.port.ts`, `retention-report.ts`, `services/api/src/privacy/infrastructure/persistence/sql-retention.repository.ts`, `services/api/src/privacy/testing/` |

## Anexo B. Pruebas de contrato por puerto

| Puerto | Implementación | Fake | Contrato |
|---|---|---|---|
| `ChannelPort` | `SimulatorChannel` | `RecordingChannel` | `channelContract` |
| `ConversationsRepository` | `TypeOrmConversationsRepository` | `InMemoryConversations` | `conversationsContract` |
| `ConversationMessagesRepository` | `TypeOrmConversationMessages` | `InMemoryConversationMessages` | `conversationMessagesContract` (recibir sin duplicado, reclamo en orden por conversación, plazo vencido, `finishInbound` con intento viejo, reclamo de salida con chat en pausa, `failStaleSending`) |
| `RetentionRepository` (ampliado) | `SqlRetentionRepository` | `InMemoryRetentionRepository` | `retentionRepositoryContract`, con los casos de D12 (`seed.conversation({ phone, lastMessageAt, state, pendingInbound })`, `read.conversationExists(id)`) |
| `ConversationResponderPort` | `AlwaysHandOffResponder` | `ScriptedResponder` (respuesta, borrador, derivación o espera fija) | lo prueba `ProcessInboundUseCase` con los dos |

Cada contrato corre contra el fake en un `*.spec.ts` y contra Postgres en `services/api/test/conversations/*.e2e-spec.ts`; los casos que siembran y leen van primero y los teléfonos son E.164 válidos.
