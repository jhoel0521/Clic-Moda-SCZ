# Tasks

## Cómo se ejecutan estas tareas

- **Antes de empezar.** `web-order-flow`, `paid-order-hold`, `customer-accounts`, `order-delivery` y `privacy-retention` aplicados y archivados, y los grupos 1 a 5 de `production-deploy` aplicados (`docker-compose.prod.yml` y `deploy/.env.example` existen): la tarea 6.4 amplía las piezas de `privacy` con los nombres de su `design.md`, y el spec `shop-account-pages` tiene que existir para el `MODIFIED` de este change. Este change no toca sus archivos salvo los que nombra cada tarea.
- **Dónde.** Las rutas se escriben completas desde la raíz del repositorio. Las decisiones citadas (D1 a D11, Anexos A y B) son secciones de `design.md`. Los escenarios se citan con el prefijo de su spec y su título exacto:

  | Prefijo | Spec |
  |---|---|
  | CC | `specs/chat-channel/spec.md` |
  | CV | `specs/chat-conversations/spec.md` |
  | SIM | `specs/admin-chat-simulator/spec.md` |
  | DR | `specs/data-retention/spec.md` |
  | SAP | `specs/shop-account-pages/spec.md` |
- **Capas.** Cada tarea de `services/api` lleva su capa: `[domain]`, `[application]`, `[infrastructure]` o `[shared]`; las de ayudas de prueba `[testing]`, las de documentación `[documentación]` y las del panel `[admin]`. `domain` no importa frameworks y `application` solo `@nestjs/common`. `conversations` no importa nada interno de otro contexto salvo `@Roles` de `identity`. La tarea 6.5 trabaja en `privacy`, que lee las tablas de `conversations` por SQL (D12).
- **Qué corre el hook.** `.husky/pre-commit` corre `pnpm verify:projects`, secretlint sobre lo que está en staging, `pnpm lint:all`, `pnpm test:all` y `pnpm build:all`. No corre las e2e de la API ni Playwright: las corre a mano la tarea que las nombra, con la base levantada (`pnpm docker:up`).
- **El cierre de cada tarea**, desde la raíz: 1) `pnpm --dir <proyecto> format`; 2) en `services/api`, `pnpm --dir services/api exec tsc --noEmit -p tsconfig.json` sin errores; 3) un commit en español con la casilla marcada (`feat(conversations):`, `test(conversations):`, `feat(admin):` o `docs:` según la etiqueta), sin `Co-Authored-By`, sin enlaces de sesión y nunca con `--no-verify`. En «Verifica», «el cierre» nombra estos pasos.
- **Comandos.** Corren en `sh` desde la raíz. Una e2e de la API: `pnpm --dir services/api test:e2e <archivo>`. Una unitaria: `pnpm --dir <proyecto> test <archivo>`. Las e2e de la API van en serie (una sola base `clic_moda_test`).
- **Pruebas de la API.** `useTestDatabase` deja la cola, el despachador, el barrido y, desde 6.1, el trabajador de conversaciones apagados; la prueba avanza con `drainAll`. `startApp({ overrides: [{ token: CLOCK, useValue: clock }, { token: CHANNEL, useValue: recording }] })` pone un `FakeClock` y el canal que graba.
- **Funciones de 25 líneas** como máximo, también en pruebas y componentes; los `describe` largos se parten en funciones `xxxCases(make)`.
- **Contratos.** Primero los casos que siembran y leen. Ningún valor que el esquema rechace: uuid válidos y teléfonos E.164 (`+59171234567`).
- **UI.** Antes de escribir HTML, CSS o JavaScript de cliente, la tarea usa la skill `modern-web-guidance`; sigue `.ux/config.yaml` y `.ux/standard/` y solo los tokens de `.ux/standard/tokens.json`.
- **Si el texto de una tarea choca con el código o con `design.md`**, se para con el árbol limpio y se informa.

### Carriles

| Carril | Tareas | Puede ir a la vez con |
|---|---|---|
| API (`services/api`) | 1.1 a 6.5 | el carril del panel y el de la tienda |
| Panel (`apps/admin`) | 7.1 y 7.2 | el carril de la API desde el principio: prueban con `fetch` falso |
| Tienda (`apps/shop`) | 7.4 | los otros dos desde el principio: prueba con la API falsa de `apps/shop/src/test/api-stub.ts` |
| Juntos | 7.3, 8.1 y 8.2 | nada: necesitan los carriles terminados |

Dentro de cada carril, las tareas van en el orden de su número. Si van a la vez, cada carril trabaja en su propio árbol (`git worktree add`, con `pnpm install:all`).

## 1. Esquema y configuración

- [x] 1.1 [shared] Variables del canal.
  - Archivos: modifica `services/api/src/shared/infrastructure/config/env.schema.ts`, `services/api/src/shared/infrastructure/config/env.schema.spec.ts`, `services/api/test/config.e2e-spec.ts`, `services/api/.env.example`, `deploy/.env.example` y `docker-compose.prod.yml`.
  - Hace (D10): las cinco variables con su rango, su valor por defecto y un comentario de una línea cada una.
  - Pruebas: los valores por defecto; `CHANNEL_ADAPTER=whatsapp` impide arrancar y el error nombra la variable (CC «Unknown adapter»); cada número en su mínimo menos 1 y en su máximo más 1 impide arrancar.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/config/env.schema.spec.ts`; 2) `pnpm --dir services/api test:e2e test/config.e2e-spec.ts`; 3) con una copia de `deploy/.env.example` como `deploy/.env`, `docker compose -f docker-compose.prod.yml --env-file deploy/.env config` muestra las variables nuevas en `api`; 4) el cierre.
  - Depende de: ninguna.

- [x] 1.2 [infrastructure] Migración de conversaciones.
  - Archivos: crea `services/api/src/shared/infrastructure/database/migrations/1795400000001-CreateConversations.ts` y `services/api/test/conversations/conversations-migration.e2e-spec.ts`; modifica `docs/database.dbml` (las cinco tablas y las dos columnas de `retention_runs`) y `services/api/test/docs/dbml.e2e-spec.ts` (`TABLES` suma las cinco tablas).
  - Hace (D1, D12): las cinco tablas con sus nombres, CHECK, índices y la fila de `channel_settings`, y `retention_runs.conversations_deleted` y `conversations_held_by_case` (`int NOT NULL DEFAULT 0`). La primera línea es `import type { MigrationInterface, QueryRunner } from 'typeorm'`. `down` borra en orden inverso y quita las dos columnas.
  - Pruebas: la e2e del dbml compara las tablas; la de la migración deshace con `undoUntil(db, 'CreateConversations1795400000001')` de `services/api/test/inventory/legacy-migrations.ts` (deshace esta migración y las posteriores, no las anteriores: las cinco tablas y las dos columnas de `retention_runs` ya no existen y `retention_runs` sigue), vuelve con `restoreMigrations` y comprueba que el CHECK rechaza un mensaje `IN` con estado `SENT`, que `UQ_conversation_messages_external` rechaza el mismo `(channel, external_id)` de entrada y que `UQ_conversation_messages_reply` rechaza dos respuestas `AGENT` al mismo `reply_to`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/docs/dbml.e2e-spec.ts test/conversations/conversations-migration.e2e-spec.ts`; 2) el cierre.
  - Depende de: ninguna.

## 2. Dominio

- [x] 2.1 [domain] Valores, adjuntos y errores.
  - Archivos: crea `services/api/src/conversations/domain/value-objects/contact-phone.vo.ts`, `contact-name.vo.ts`, `message-body.vo.ts`, `conversation-values.ts`, `value-objects.spec.ts`; `services/api/src/conversations/domain/attachment-kind.ts`, `attachment-kind.spec.ts`; `services/api/src/conversations/domain/errors/conversation.errors.ts`.
  - Hace (D2): los objetos de valor, las listas y `HANDOFF_TEXT` (literal «Te atiende una persona del equipo en unos minutos»), `attachmentKind` y los errores `ConversationNotFoundError` (`NotFoundError`, `CONVERSATION_NOT_FOUND`), `ConversationStateConflictError` (`ConflictError`, `CONVERSATION_STATE_CONFLICT`) y `ChatWindowClosedError` (`ConflictError`, `CHAT_WINDOW_CLOSED`).
  - Pruebas: `+59171234567` vale y `71234567` falla en `phone`; un nombre con saltos de línea y 90 caracteres queda en una línea de 80; un cuerpo vacío y uno de 4097 fallan; `attachmentKind` reconoce los cuatro tipos por sus primeros bytes y da nulo con los bytes de un ejecutable (`MZ`) aunque el nombre diga `.jpg` (la parte de dominio de CC «Other file type»).
  - Verifica: 1) `pnpm --dir services/api test src/conversations/domain/`; 2) el cierre.
  - Depende de: ninguna.

- [x] 2.2 [domain] `Conversation` y `ConversationMessage`.
  - Archivos: crea `services/api/src/conversations/domain/entities/conversation.entity.ts`, `conversation.entity.spec.ts`, `conversation-message.entity.ts`.
  - Hace (D2): la entidad con `receive`, `handOff`, `staffWrote`, `returnToAgent`, `close`, `agentMaySpeak` y `windowOpen`; el mensaje como objeto de solo lectura con sus campos de D1.
  - Pruebas: cada transición de D2, incluidas `handOff` sobre `WAITING_PERSON` sin respuesta fija (la regla de CV «Second attachment while waiting»), `returnToAgent` sobre `CLOSED` con `CONFLICT`, `receive` sobre `CLOSED` que pasa a `AGENT` (CV «Closed chat reopens», lado del dominio) y `windowOpen` con 23 y 25 horas (CC «Window open» y CC «Window closed», lado del dominio).
  - Verifica: 1) `pnpm --dir services/api test src/conversations/domain/`; 2) el cierre.
  - Depende de: 2.1.

## 3. Repositorios

- [x] 3.1 [domain] [testing] Puertos de repositorio, fakes y contratos.
  - Archivos: crea `services/api/src/conversations/domain/conversations.repository.port.ts`, `conversation-messages.repository.port.ts`; `services/api/src/conversations/testing/in-memory-conversation-store.ts` (estado compartido de los dos fakes), `in-memory-conversations.ts`, `in-memory-conversation-messages.ts`, `conversations.contract.ts`, `conversation-messages.contract.ts` y `in-memory-conversations.spec.ts`.
  - Hace (D3 a D6): `ConversationsRepository` con `findById`, `list({ page, state })`, `modify(id, fn, now)` (bloquea la fila y aplica una función pura de D2), `agentSwitch()` y `setAgentSwitch(enabled, by, now)` (al apagar, en la misma transacción, deriva con `AGENT_OFF` solo los chats `AGENT` que esperan respuesta, D6). `ConversationMessagesRepository` con `receive(input, now)`, `claimNextInbound(now, leaseSeconds)`, `finishInbound(id, attempts, status)`, `replyTo(inboundId, author)`, `saveReply({ conversationId, replyTo, author, body, status }, now)` (`ON CONFLICT` devuelve la existente), `saveStaffMessage(conversationId, staffId, body, now)` (guarda y aplica `staffWrote` en una transacción), `handOff(conversationId, reason, replyTo, now)` (aplica `handOff` y guarda la respuesta fija si toca, en una transacción), `claimOutbound(id, now)`, `markSent`, `markFailed`, `markDiscarded`, `failStaleSending(now, leaseSeconds)` (devuelve las conversaciones afectadas), `messages(conversationId, afterSeq, limit)`, `history(conversationId, limit)` (solo autor, cuerpo, si tenía adjunto y hora; nunca teléfono ni nombre) y `attachment(conversationId, attachmentId)`. Cada `make()` devuelve los dos repositorios vacíos y un `FakeClock`.
  - Pruebas (contratos, en `seedCases`, `inboundCases`, `outboundCases` y `stateCases`): primero «recibe y lee la conversación y su mensaje»; recibir dos veces el mismo id externo da `duplicate` (lado del repositorio de CC «Repeated inbound message»); el reclamo toma el más antiguo de cada conversación y no el segundo mientras el primero sigue `PROCESSING` (CV «Two messages of the same chat», lado del repositorio); con dos conversaciones, dos reclamos seguidos dan una de cada una; un `PROCESSING` con plazo vencido se vuelve a reclamar y `finishInbound` con el intento viejo no cambia nada (CV «Worker lost its claim»); `saveReply` dos veces da la misma fila; `claimOutbound` de una respuesta `AGENT` falla con el chat en `PERSON` o con el agente apagado; `failStaleSending` pasa a `UNKNOWN` solo los `SENDING` viejos; `handOff` dos veces guarda una sola respuesta fija; `setAgentSwitch(false, …)` deriva el chat `AGENT` con un `IN` `PENDING`, el que tiene como último mensaje uno de la clienta de hace 10 minutos, y no deriva el que tiene como último mensaje uno de la clienta de hace 25 horas, uno respondido ni uno en `PERSON`; `history` no tiene teléfono ni nombre.
  - Verifica: 1) `pnpm --dir services/api test src/conversations/testing/`; 2) el cierre.
  - Depende de: 2.2.

- [x] 3.2 [infrastructure] Repositorios en Postgres.
  - Archivos: crea `services/api/src/conversations/infrastructure/persistence/conversation.rows.ts`, `typeorm-conversations.repository.ts`, `typeorm-conversation-messages.ts`; `services/api/test/conversations/typeorm-conversations.e2e-spec.ts`.
  - Hace (D3, D4, D5): las sentencias de D3, la de reclamo de D4 tal como está escrita y la de reclamo de salida de D5. `modify` usa `SELECT … FOR UPDATE`. Ninguna transacción espera a otra conexión.
  - Pruebas: los dos contratos de 3.1 contra Postgres (cada `make` vacía las cuatro tablas de datos con SQL propio y deja la fila de `channel_settings` en `true`; `truncateAll` no la repone hasta 6.1); además CC «Two at the same time» (dos `receive` con `Promise.all` guardan una fila) y dos `claimNextInbound` simultáneos sobre un solo mensaje (uno lo toma, el otro da nulo).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/conversations/typeorm-conversations.e2e-spec.ts`; 2) el cierre.
  - Depende de: 1.2 y 3.1.

## 4. El canal

- [x] 4.1 [application] [testing] `ChannelPort`, fake y contrato.
  - Archivos: crea `services/api/src/conversations/application/ports/channel.port.ts`, `services/api/src/conversations/testing/recording-channel.ts`, `channel.contract.ts` y `recording-channel.spec.ts`.
  - Hace (D7, D8): el puerto, su token `CHANNEL` y `ChannelRejectedError`; `RecordingChannel` con `calls`, `received(to)` y `failNext('reject' | 'lost')`.
  - Pruebas: `channelContract` contra el fake, con los cuatro casos de D8 (lado del fake de CC «Contract with the simulator»); `failNext('reject')` lanza `ChannelRejectedError` una vez y `failNext('lost')` lanza otro error después de contar la llamada.
  - Verifica: 1) `pnpm --dir services/api test src/conversations/testing/recording-channel.spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [x] 4.2 [infrastructure] Simulador.
  - Archivos: crea `services/api/src/conversations/infrastructure/simulator/simulator-channel.ts` y `services/api/test/conversations/simulator-channel.e2e-spec.ts`.
  - Hace (D8): `SimulatorChannel` sobre `simulator_deliveries`.
  - Pruebas: `channelContract` contra el simulador con Postgres (CC «Contract with the simulator»), con `make` que vacía `simulator_deliveries` y `received(to)` que la lee.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/conversations/simulator-channel.e2e-spec.ts`; 2) el cierre.
  - Depende de: 1.2 y 4.1.

## 5. Casos de uso

- [x] 5.1 [application] Recibir.
  - Archivos: crea `services/api/src/conversations/application/ports/channel-settings.ts`, `services/api/src/conversations/application/dtos/conversation.dtos.ts`, `services/api/src/conversations/application/use-cases/receive-inbound.use-case.ts` y `receive-inbound.use-case.spec.ts`.
  - Hace (D3): el caso de uso con los fakes de 3.1; los errores de validación juntos en un `FieldValidationError` (`phone`, `name`, `body`, `file`).
  - Pruebas: CC «Repeated inbound message» (lado del caso de uso: la segunda llamada da `duplicate`); CC «Other file type»; un adjunto mayor que el tope falla en `file`; un mensaje sin texto ni adjunto falla en `body`; un nombre nuevo de contacto se guarda.
  - Verifica: 1) `pnpm --dir services/api test src/conversations/application/`; 2) el cierre.
  - Depende de: 3.1.

- [x] 5.2 [application] Enviar como mucho una vez.
  - Archivos: crea `services/api/src/conversations/application/use-cases/send-outbound.use-case.ts`, `fail-stale-sending.use-case.ts`, `hand-off.use-case.ts` y `send-outbound.use-case.spec.ts`.
  - Hace (D5, D6): los pasos de D5; `HandOffUseCase` guarda la derivación con `handOff` del repositorio y envía la respuesta fija con `SendOutboundUseCase`; `FailStaleSendingUseCase` deriva con `SEND_UNKNOWN` cada conversación afectada.
  - Pruebas (con `RecordingChannel` y `FakeClock`): CC «Failure between sending and marking» (el fake del repositorio falla una vez en `markSent`; se avanza el reloj más que el plazo y se corre `FailStaleSendingUseCase`: el canal tiene 1 llamada); CC «The channel refuses»; CC «Window closed» del lado de la salida (`FAILED` con `WINDOW_CLOSED`, sin llamar al canal; si el autor es `AGENT`, el chat queda en `WAITING_PERSON` con `SEND_FAILED`, y si la respuesta fija `SYSTEM` cae fuera de la ventana, el chat ya está en `WAITING_PERSON`); CV «First handoff» y CV «Second attachment while waiting» del lado del caso de uso.
  - Verifica: 1) `pnpm --dir services/api test src/conversations/application/`; 2) el cierre.
  - Depende de: 4.1 y 5.1.

- [x] 5.3 [application] [testing] Procesar un mensaje y el que responde.
  - Archivos: crea `services/api/src/conversations/application/ports/conversation-responder.port.ts`, `services/api/src/conversations/application/use-cases/process-inbound.use-case.ts`, `process-inbound.use-case.spec.ts`, `services/api/src/conversations/testing/scripted-responder.ts` y `services/api/src/conversations/infrastructure/responder/always-hand-off.responder.ts`.
  - Hace (D6, D7): `ProcessInboundUseCase` reclama un mensaje y sigue los pasos de D6; devuelve si trabajó. `ScriptedResponder` responde con una lista fija de decisiones y una espera opcional (con el token `SLEEP`).
  - Pruebas: CV «Payment receipt» y CV «All attachments of the suite» (el responder no recibe llamadas); CV «Closed chat reopens»; CV «Message that keeps failing»; con el agente apagado, CV «New message with the agent off»; un `DRAFT` queda guardado y no se envía; un error del responder deriva con `RESPONDER`; un reproceso con la respuesta `SENT` no vuelve a enviar; con `AlwaysHandOffResponder`, todo mensaje deriva con `RESPONDER` y recibe la respuesta fija.
  - Verifica: 1) `pnpm --dir services/api test src/conversations/application/`; 2) el cierre.
  - Depende de: 5.2.

- [x] 5.4 [application] Persona, devolver, cerrar, interruptor y lecturas.
  - Archivos: crea en `services/api/src/conversations/application/use-cases/` `send-staff-message.use-case.ts`, `return-to-agent.use-case.ts`, `close-conversation.use-case.ts`, `set-agent-switch.use-case.ts`, `read-conversations.use-cases.ts` (listar, mensajes, adjunto, interruptor e información del canal, una clase por caso de uso) y `staff-actions.use-cases.spec.ts`.
  - Hace (D6, D9).
  - Pruebas: CV «Person writes while the agent is answering» (con `ScriptedResponder` que espera 2 s con `FakeSleep`); CV «Paused within 5 seconds»; CV «Return and the agent answers»; devolver un chat cerrado lanza `ConversationStateConflictError`; CV «Switch off»; CV «Old chat writes after the switch»; una respuesta del agente que se estaba escribiendo al apagar queda `DISCARDED`; CC «Window closed» (nada guardado); un adjunto pedido con otra conversación lanza `ConversationNotFoundError` (CC «Attachment of another chat», lado del caso de uso).
  - Verifica: 1) `pnpm --dir services/api test src/conversations/application/`; 2) el cierre.
  - Depende de: 5.3.

## 6. Infraestructura y puerta del canal

- [x] 6.1 [infrastructure] Trabajador, módulo y ayudas de prueba.
  - Archivos: crea `services/api/src/conversations/infrastructure/queue/conversation-worker.ts`, `conversation-worker.spec.ts` y `services/api/src/conversations/conversations.module.ts`; modifica `services/api/src/app.module.ts`, `services/api/test/support/test-db.ts` (`CONVERSATION_WORKER=off`), `services/api/test/support/work.ts` (`drainConversations`, y `drainAll` la llama), `services/api/test/support/db.ts` (`truncateAll` vuelve a insertar la fila de `channel_settings`, como hace con los tipos de movimiento) y `services/api/test/support/db.e2e-spec.ts`.
  - Hace (D4, D7, D8, D10): el trabajador con la forma de `StockCommandProcessor`; el módulo enlaza los dos repositorios, `CHANNEL` según `CHANNEL_ADAPTER`, `CONVERSATION_RESPONDER` con `AlwaysHandOffResponder`, `CHANNEL_SETTINGS` con `useFactory` y `ClockModule`. Exporta `ReceiveInboundUseCase`, `CONVERSATIONS_REPOSITORY` y `CONVERSATION_MESSAGES` para el agente.
  - Pruebas: el trabajador no arranca con `CONVERSATION_WORKER=off`; una vuelta que falla registra el error y sigue; en `db.e2e-spec.ts`, después de `truncateAll` existe la fila de `channel_settings` con `agent_enabled = true`. Tienen que seguir pasando `services/api/test/support/harness.e2e-spec.ts` y `services/api/test/health.e2e-spec.ts`.
  - Verifica: 1) `pnpm --dir services/api test src/conversations/infrastructure/`; 2) `pnpm --dir services/api test:e2e test/health.e2e-spec.ts`; 3) el cierre.
  - Depende de: 3.2, 4.2 y 5.4.

- [x] 6.2 [infrastructure] Rutas.
  - Archivos: crea `services/api/src/conversations/infrastructure/http/conversations.controller.ts`, `simulator.controller.ts`, `conversations.dto.ts` y `services/api/test/conversations/conversations-api.e2e-spec.ts`; modifica `services/api/src/conversations/conversations.module.ts`.
  - Hace (D9): las rutas con sus roles y esquemas zod; la descarga con `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox` y el tipo guardado; el simulador solo con `CHANNEL_ADAPTER=simulator`.
  - Pruebas: CV «Chat in order»; CV «Dispatch does not read chats»; CV «Dispatch cannot switch»; CC «Receipt photo» (con las cuatro cabeceras); CC «Dispatch cannot see it»; CC «Attachment of another chat»; CC «Other file type» por la ruta (422 `file`); Atención en `POST /channel/simulator/inbound` recibe 403.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/conversations/conversations-api.e2e-spec.ts`; 2) el cierre.
  - Depende de: 6.1.

- [x] 6.3 [infrastructure] Pruebas de la puerta del canal.
  - Archivos: crea `services/api/test/gate/channel-gate.e2e-spec.ts`.
  - Hace: una e2e por punto de la puerta que cierra este change, con `RecordingChannel` en `CHANNEL`, `FakeClock` en `CLOCK` y `ScriptedResponder` en `CONVERSATION_RESPONDER`.
  - Pruebas: CC «Repeated inbound message»; CC «Failure between sending and marking»; CC «Agent reply outside the window» (entrada de hace 25 horas: el chat termina en `WAITING_PERSON` con `SEND_FAILED` y no sale ningún mensaje); CV «Person writes while the agent is answering» y CV «Paused within 5 seconds» (el mensaje de la persona entra 1 s después y el nuevo de la clienta 5 s después, con el reloj falso); CV «Return and the agent answers»; CV «All attachments of the suite»; CV «Two chats at once» (dos llamadas a `ProcessInboundUseCase` a la vez con un responder que espera, sobre dos chats: las dos esperas se solapan).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/channel-gate.e2e-spec.ts`; 2) el cierre.
  - Depende de: 6.2.

- [x] 6.4 [infrastructure] Borrado por plazo de los chats.
  - Archivos: modifica `services/api/src/privacy/domain/retention.repository.port.ts`, `services/api/src/privacy/domain/retention-report.ts`, `services/api/src/privacy/testing/in-memory-retention.repository.ts`, `services/api/src/privacy/testing/retention-repository.contract.ts`, `services/api/src/privacy/infrastructure/persistence/sql-retention.repository.ts`, `services/api/src/privacy/application/use-cases/run-retention.use-case.ts`, la función que arma la línea de D5 de `privacy-retention` (la usan `services/api/src/privacy/infrastructure/schedule/retention-sweeper.ts` y `services/api/src/privacy/infrastructure/cli/retention-command.ts`), y `services/api/test/privacy/retention-sql.ts` (siembra de conversaciones y mensajes con SQL).
  - Hace (D12).
  - Pruebas, nuevas: el contrato suma, después de los que siembran y leen, DR «Old chat without orders», DR «Chat of a buyer», DR «Chat waiting for a person», un chat con un `IN` `PENDING` viejo que queda, uno con un mensaje dentro del plazo que queda y una entrega del simulador vieja que se borra y una reciente que queda (la simulación no borra ninguna); en `retention.use-cases.spec.ts`, DR «Chat whose only order is purged in the same run» y DR «Simulation counts chats» (con `purgeConversations` entre los dobles que fallan si se los llama); en `services/api/test/privacy/retention-concurrency.e2e-spec.ts`, DR «Customer writes during the run» (20 vueltas de `Promise.all` entre la pasada `APPLY` y `ReceiveInboundUseCase`; el mensaje existe siempre).
  - Pruebas que cambian: `services/api/src/privacy/application/use-cases/retention.use-cases.spec.ts` (el informe suma `conversationsDeleted` y `conversationsHeldByCase`), `services/api/src/privacy/infrastructure/schedule/retention-sweeper.spec.ts` (la expresión regular de DR «Recorded pass» suma, después de `retenidos por stock \d+`, `, chats \d+, chats retenidos por un caso abierto \d+`), `services/api/src/privacy/infrastructure/cli/retention-command.spec.ts` si compara la línea completa, `services/api/test/privacy/sql-retention.repository.e2e-spec.ts` (vacía también las tablas de conversaciones), `services/api/test/privacy/retention-migration.e2e-spec.ts` si compara las columnas de `retention_runs`, y `services/api/test/gate/retention-gate.e2e-spec.ts` si compara la línea o el informe completos. DR «Simulated pass», DR «Simulation with deletion turned on», DR «Recorded pass» y DR «Failed pass» (MODIFIED: suman los conteos de chats) siguen pasando con los conteos nuevos.
  - Verifica: 1) `pnpm --dir services/api test src/privacy/`; 2) `pnpm --dir services/api test:e2e test/privacy/ test/gate/retention-gate.e2e-spec.ts`; 3) el cierre.
  - Depende de: 1.2 y 6.1.

- [x] 6.5 [documentación] `ARCHITECTURE.md`: patrón del canal.
  - Archivos: modifica `services/api/ARCHITECTURE.md`.
  - Hace: sección «Patrón: canal y conversaciones (contexto `conversations`)» con la serialización por conversación (D4), la salida como mucho una vez (D5), la pausa y el interruptor (D6), los dos puertos de aplicación (D7), el borrado por plazo en la pasada de `privacy` (D12) y la tabla del Anexo B.
  - Verifica: 1) `pnpm --dir services/api lint`; 2) el cierre.
  - Depende de: 6.3 y 6.4.

## 7. Panel

- [x] 7.1 [admin] Permisos, menú, proxy, sondeo y textos.
  - Archivos: modifica `apps/admin/src/lib/session.ts`, `session.test.ts`, `apps/admin/src/layouts/AdminLayout.astro`, `apps/admin/src/lib/icons.ts` (icono `chat`), `apps/admin/src/lib/nav.test.ts`, `apps/admin/src/lib/proxy-paths.ts`, `proxy-paths.test.ts`, `apps/admin/src/pages/api/[...path].ts`, `apps/admin/src/pages/api/routes.test.ts` y `apps/admin/src/components/OrdersBoard.tsx`; crea `apps/admin/src/lib/polling.ts`, `polling.test.ts`, `apps/admin/src/lib/chats.ts` y `chats.test.ts`.
  - Hace (D11): los tres permisos; el enlace «Simulador»; las rutas del proxy, `isRawPath` y las cabeceras de la descarga de un adjunto; `watchVisibility` y `usePolling` pasan a `polling.ts` y `OrdersBoard.tsx` los importa sin cambiar nada más; en `chats.ts`, `STATE_TEXT`, `HANDOFF_TEXT` por motivo (`ATTACHMENT` «Mandó un adjunto», `AGENT_OFF` «Agente apagado», `SEND_FAILED` «Un mensaje no salió», `SEND_UNKNOWN` «No se sabe si un mensaje salió», `PROCESSING_FAILED` «No se pudo procesar un mensaje», `RESPONDER` «Lo deriva el sistema»), `AUTHOR_TEXT`, `outboundStatusText` y `newExternalId()`.
  - Pruebas: `can` de los tres permisos para los tres roles; SIM «Manager menu on a phone» del lado de `splitNav` con los enlaces del Gerente; el proxy acepta cada ruta de D11 y rechaza `conversations-x`, `conversations/<uuid>/otra` y `channel/simulator`; `isRawPath` de las dos rutas de bytes; en `routes.test.ts`, la descarga de un adjunto sale con `content-disposition`, `X-Content-Type-Options: nosniff` y la `Content-Security-Policy` aunque la API falsa no las mande, y una imagen de `media` sigue saliendo con sus cabeceras de hoy; los textos de `chats.ts`. Pruebas que tienen que seguir pasando sin cambios: `apps/admin/src/components/OrdersBoard.test.tsx` (el sondeo solo cambia de archivo) y el resto de `routes.test.ts`.
  - Verifica: 1) `pnpm --dir apps/admin test src/lib/`; 2) el cierre.
  - Depende de: ninguna.

- [x] 7.2 [admin] Pantalla «Simulador».
  - Archivos: crea `apps/admin/src/pages/simulador.astro`, `apps/admin/src/components/ChatSimulator.tsx`, `ChatSimulator.test.tsx`, `apps/admin/src/components/AgentSwitch.tsx` y `AgentSwitch.test.tsx`.
  - Hace (D11): la página (sin `chats:simulate`, redirige a `/`, como `cuentas.astro`), la isla y el interruptor, con `fetch` al proxy. Usa `modern-web-guidance` (formularios, archivo, `<dialog>`, región viva).
  - Pruebas (componentes con `fetch` falso): SIM «Simulator off»; SIM «Customer writes and the system answers»; SIM «Repeat the last message» (el segundo envío lleva el mismo `externalId`); SIM «Attach a receipt»; SIM «Write as a person»; SIM «Return the chat»; SIM «Switch the agent off»; SIM «Invalid WhatsApp»; SIM «File too large»; SIM «Close the chat»; un sondeo con mensajes nuevos no borra lo escrito ni mueve el foco, y la región viva no anuncia el mensaje que acaba de enviar quien mira; los estados vacío, error con «Reintentar» y «Enviando…».
  - Verifica: 1) `pnpm --dir apps/admin test src/components/ChatSimulator.test.tsx src/components/AgentSwitch.test.tsx`; 2) el cierre.
  - Depende de: 7.1.

- [x] 7.3 [admin] Flujo de Playwright y revisión de UX.
  - Archivos: crea `apps/admin/e2e/simulador.spec.ts`; modifica `apps/admin/playwright.config.ts` (agrega `simulador\.spec\.ts` a `escritorio`, `iphone` y `movil-360`); el informe en `.ux/reports/whatsapp-channel-admin.md`.
  - Hace: el flujo contra la API de flujos con el trabajador encendido. Corre `ux-check` sobre los archivos del panel de 7.1 y 7.2 y corrige los bloqueantes. Si un hallazgo pide cambiar `design.md` o un spec, se para y se informa.
  - Pruebas: SIM «Customer writes and the system answers» (respuesta en 5 s o menos), SIM «Attach a receipt», SIM «Write as a person», SIM «Return the chat», SIM «Attention opens the simulator» (sesión de Atención), SIM «Manager menu on a phone» y SIM «Simulator at 360 px». Cada prueba usa un teléfono nuevo (`uniquePhone()` de `apps/admin/e2e/support/session.ts`).
  - Verifica: 1) `pnpm test:flows` con la base levantada; 2) el informe sin bloqueantes; 3) el cierre.
  - Depende de: 6.2 y 7.2.

- [x] 7.4 [shop] `/privacidad` nombra los chats.
  - Archivos: modifica `apps/shop/src/pages/privacidad.astro` y `apps/shop/src/pages/privacy.test.ts`.
  - Hace (D12): las dos frases y el texto sin plazos de D12, en las secciones que deja `privacy-retention`. Usa `modern-web-guidance` y corre `ux-check` sobre la página.
  - Pruebas: SAP «Privacy page content» (la lista de textos de `contentCases` suma «Tus chats con la tienda por WhatsApp»); DR «Chat term on the page»; DR «Without terms»; SAP «Footer link» y las demás pruebas de `privacy.test.ts` y `apps/shop/src/pages/footer.test.ts` siguen pasando.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/privacy.test.ts`; 2) `ux-check` sin bloqueantes; 3) el cierre (prefijo `feat(shop):`).
  - Depende de: ninguna.

## 8. Cierre

- [x] 8.1 [documentación] Avance en `openspec/ROADMAP.md`.
  - Archivos: modifica `openspec/ROADMAP.md`.
  - Hace: marca `whatsapp-channel` como aplicado en la tabla «Avance», con la fecha, y nada más.
  - Verifica: 1) `openspec validate --all --strict` sin errores; 2) el cierre.
  - Depende de: 6.5, 7.3 y 7.4.

- [x] 8.2 [documentación] Comprobación completa.
  - Archivos: ninguno.
  - Hace: corre `pnpm check:full` desde la raíz con la base levantada y `pnpm secrets:scan`.
  - Verifica: 1) los dos comandos terminan sin errores; 2) `git status --short` no muestra nada.
  - Depende de: 8.1.

## Workflow follow-up

- Archivar con `/opsx:archive whatsapp-channel` antes de aplicar `sales-agent`: sus specs son todos nuevos y no dependen de otro change sin archivar.

## Cómo se cerró

El trabajo se hizo en carriles paralelos y se commiteó por partes, no por tarea. Por eso las líneas del «cierre de la tarea» que hablan de un commit por tarea no se cumplieron al pie de la letra; no se cambiaron. Las casillas se marcaron el 2026-12-15 contra los archivos y pruebas que existen y contra la prueba final de ese día.

- Resultados de esa prueba que tocan a este change: Todo con el simulador: no se probó WhatsApp real. Panel en navegador: 166 pasan, 2 se saltan a propósito. La e2e de la puerta del canal corrió dentro de los 1.558 e2e.
- En general: verify:projects, secrets:scan, lint:all y build:all sin errores; pruebas unitarias de la tienda, el panel y la API: 603, 514 y 2.626, sin fallos; e2e de la API contra Postgres: 1.558 de 1.558 (1 se salta: el contrato contra DeepSeek, sin clave); `openspec validate --all --strict`: 34 de 34.
- No se comprobó: lectores de pantalla reales, teléfonos reales, WhatsApp real, Google real, DeepSeek real ni un servidor Linux.
- Corrida final del 2026-12-15: `pnpm check:full` terminó con salida 0 (unitarias 603 de la tienda, 514 del panel y 2.626 de la API; e2e de la API 1.558 pasan y 1 se salta por falta de clave de DeepSeek; navegador 166 del panel, con 2 saltos a propósito, y 57 de la tienda). La comprobación de `git status --short` limpio se cumple al commitear el árbol, que va enseguida.
