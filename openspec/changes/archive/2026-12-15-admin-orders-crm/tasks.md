# Tasks

## Cómo se ejecutan estas tareas

- **Antes de empezar.** `paid-order-hold` archivado (venta retenida, `isHeldSale`, reservas `FROZEN` sin plazo); `whatsapp-channel` aplicado y archivado; `sales-agent` aplicado hasta su grupo 8 (el grupo «Espera la clave de DeepSeek» puede seguir pendiente: este change no lo necesita). Usa sus piezas con el nombre y el archivo de sus `design.md`. Si alguna no existe así, se para con el árbol limpio y se informa.
- **Dónde.** Rutas completas desde la raíz. Las decisiones citadas (D1 a D8, Anexos A y B) son de `design.md`. Los escenarios se citan con el prefijo de su spec y su título exacto:

  | Prefijo | Spec |
  |---|---|
  | CB | `specs/case-board/spec.md` |
  | CH | `specs/collection-hold/spec.md` |
  | CA | `specs/copilot-approval/spec.md` |
  | AC | `specs/admin-customers/spec.md` |
  | AT | `specs/agent-texts-editing/spec.md` |
  | OL | `specs/order-lifecycle/spec.md` |
- **Hook, cierre, comandos, pruebas de la API, funciones de 25 líneas, contratos y UI:** iguales que en `openspec/changes/whatsapp-channel/tasks.md`, «Cómo se ejecutan estas tareas». Prefijos de commit: `feat(inventory):`, `feat(orders):`, `feat(conversations):`, `feat(customers):`, `feat(agent):`, `feat(admin):`, `test(admin):` o `docs:`.
- **Panel.** Antes de la primera tarea del panel, lee `.ux/config.yaml`, `.ux/standard/` y usa `modern-web-guidance`. Solo tokens de `.ux/standard/tokens.json`. Las pruebas de componentes usan `fetch` falso, como `OrdersBoard.test.tsx`.
- **Si el texto de una tarea choca con el código o con `design.md`**, se para y se informa.

### Carriles

| Carril | Tareas | Puede ir a la vez con |
|---|---|---|
| API (`services/api`) | 1.1 a 4.2 | el panel |
| Panel (`apps/admin`) | 5.1 a 5.7 | la API desde el principio; cada tarea prueba con `fetch` falso |
| Juntos | 6.1 a 6.3 | nada |
| Tienda (`apps/shop`) | ninguna | — |

Dentro de la API, el grupo 2 (`inventory` y `orders`) y las tareas 3.4 y 3.5 (`customers` y `agent`) no se tocan entre sí y pueden ir en paralelo después de 1.2.

## 1. Esquema y configuración

- [x] 1.1 [shared] Variables de «en cobro».
  - Archivos: modifica `services/api/src/shared/infrastructure/config/env.schema.ts`, `services/api/src/shared/infrastructure/config/env.schema.spec.ts` (constante `DEFAULTS`), `services/api/test/config.e2e-spec.ts` (lista `KEYS`), `services/api/.env.example`, `deploy/.env.example` y `docker-compose.prod.yml`.
  - Hace (D7).
  - Pruebas: los valores por defecto; cada variable fuera de su rango impide arrancar.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/config/env.schema.spec.ts`; 2) `pnpm --dir services/api test:e2e test/config.e2e-spec.ts`; 3) con una copia de `deploy/.env.example` como `deploy/.env`, `docker compose -f docker-compose.prod.yml --env-file deploy/.env config` muestra las variables nuevas en `api`; 4) el cierre.
  - Depende de: ninguna.

- [x] 1.2 [infrastructure] Migración del tablero.
  - Archivos: crea `services/api/src/shared/infrastructure/database/migrations/1795400000003-AddCaseBoard.ts` y `services/api/test/conversations/case-board-migration.e2e-spec.ts`; modifica `docs/database.dbml` y `services/api/test/docs/dbml.e2e-spec.ts`; modifica las entidades TypeORM de `conversations`, `conversation_messages` y `stock_reservations`.
  - Hace (D1).
  - Pruebas: dbml (`TABLES` de `dbml.e2e-spec.ts` si lista columnas); deshace con `undoUntil(db, 'AddCaseBoard1795400000003')` de `services/api/test/inventory/legacy-migrations.ts` (deshace esta migración y las posteriores, no las anteriores: las tablas del agente siguen) y vuelve con `restoreMigrations`; `CK_conversations_taken` rechaza `taken_by` sin `taken_at`; el CHECK de `review_outcome` rechaza `OTRO`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/docs/dbml.e2e-spec.ts test/conversations/case-board-migration.e2e-spec.ts`; 2) el cierre.
  - Depende de: ninguna.

## 2. «En cobro» en `inventory` y `orders`

- [x] 2.1 [domain] [infrastructure] [testing] Escrituras de reservas.
  - Archivos: modifica `services/api/src/inventory/domain/stock-reservations.repository.port.ts`, el fake y el contrato de reservas en `services/api/src/inventory/testing/`, `services/api/src/inventory/infrastructure/persistence/typeorm-stock-reservations.repository.ts` y la e2e del contrato en Postgres.
  - Hace (D3): `holdForCollection`, `releaseCollectionHold` y `extendForAttachment`, con las reglas de D3.
  - Pruebas (contrato, en fake y Postgres, con instantes fijos): CH «Take a case with a held order» (lado del repositorio); CH «Taken again later»; CH «Return after taking»; CH «First attachment»; CH «Second attachment»; una reserva vencida, `FROZEN`, `CONSUMED` o de otro titular no cambia; cada escritura devuelve cuántas cambió.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/`; 2) la e2e del contrato de reservas; 3) el cierre.
  - Depende de: 1.2.

- [x] 2.2 [application] Casos de uso de `inventory` y la cola.
  - Archivos: crea `services/api/src/inventory/application/use-cases/collection-hold.use-cases.ts` y su `.spec.ts`; modifica `services/api/src/inventory/inventory.module.ts` (exporta los tres); crea `services/api/test/inventory/collection-hold-queue.e2e-spec.ts`.
  - Hace (D3): los tres casos de uso con la hora del `Clock` y las variables de D7.
  - Pruebas: los tres casos de uso con los fakes; en Postgres, con `FakeClock`, el barrido y `drainAll`: CH «Queue keeps the new time» (la reserva sigue `ACTIVE` y el `EXPIRE` termina `NOT_DUE`); una reserva tomada y soltada vence a los 30 minutos de soltarla (queda `EXPIRED` y el par vuelve a estar disponible); una tomada vence al llegar al tope de 24 horas; una alargada por un adjunto vence a los 30 minutos extra.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/application/`; 2) `pnpm --dir services/api test:e2e test/inventory/collection-hold-queue.e2e-spec.ts`; 3) el cierre.
  - Depende de: 1.1 y 2.1.

- [x] 2.3 [application] [infrastructure] `orders`: puerto de reservas, casos de uso del chat y el estado esperado al confirmar.
  - Archivos: modifica `services/api/src/orders/domain/entities/order-confirm.ts` y `order-confirm.spec.ts` (`expectedStatus` en `ConfirmInput`: si no coincide tras conciliar, resultado `STATUS_CHANGED` sin `claim` ni caso), `services/api/src/orders/application/use-cases/confirm-payment.use-case.ts` y `confirm-payment.use-case.spec.ts` (lanza `OrderStatusChangedError` con el estado), `services/api/src/orders/domain/errors/order.errors.ts` (`OrderStatusChangedError extends ConflictError`, código `ORDER_STATUS_CHANGED`, con `details = { status }`), `services/api/src/shared/domain/errors/domain.error.ts` (campo opcional `details`), `services/api/src/shared/infrastructure/http/domain-error.filter.ts` y `domain-error.filter.spec.ts` (el cuerpo suma `details` solo si el error lo trae: las respuestas que ya existen no cambian, y las pruebas del filtro siguen pasando), `services/api/src/orders/application/dtos/order.dtos.ts` (cuerpo opcional `{ expectedStatus: 'RESERVED' }`, otro valor da 422), `services/api/src/orders/application/ports/order-reservations.port.ts`, `services/api/src/orders/testing/order-reservations.contract.ts`, su fake, `services/api/src/orders/infrastructure/inventory/inventory-order-reservations.adapter.ts` y `services/api/src/orders/orders.module.ts`; crea `services/api/src/orders/application/use-cases/chat-order-holds.use-cases.ts` y su `.spec.ts`; modifica `services/api/src/orders/infrastructure/http/orders.controller.ts` y su e2e (`POST /orders/:id/collection-hold`).
  - Hace (D3, D4: confirmar con estado esperado).
  - Pruebas: el contrato ampliado de `OrderReservationsPort` en fake y Postgres; los cuatro casos de uso solo tocan pedidos `RESERVED` del teléfono y nunca reservas `FROZEN` de una venta retenida; CH «Receipt on a reserved order»; un pedido `PAID` da 409 `ORDER_TRANSITION_CONFLICT`; CH «Dispatch cannot hold»; OL «Expected status matches»; OL «Expected status no longer holds» (con `EXPIRED`, `CANCELLED`, `CONFIRMING` y `PAID`: ningún caso abierto, `payment_confirmed_by` nulo); OL «Without expected status» (las pruebas de `confirm-payment.use-case.spec.ts`, `confirm-payment-races.use-case.spec.ts` y `order-confirm.spec.ts` que ya existen siguen pasando sin cambiar); en la e2e de pedidos, CB «Another order of the same customer» del lado de la API.
  - Verifica: 1) `pnpm --dir services/api test src/orders/`; 2) `pnpm --dir services/api test:e2e test/orders/` (la e2e de pedidos y la del contrato); 3) el cierre.
  - Depende de: 2.2.

## 3. Conversaciones, clientas y textos

- [x] 3.1 [domain] [application] [testing] Columna, tomar y el puerto hacia pedidos.
  - Archivos: crea `services/api/src/conversations/domain/case-column.ts` y su `.spec.ts`, `services/api/src/conversations/application/ports/chat-orders.port.ts`, `services/api/src/conversations/testing/fake-chat-orders.ts`, `chat-orders.contract.ts`; modifica `services/api/src/conversations/domain/entities/conversation.entity.ts` (`take`; `returnToAgent` y `close` limpian el dueño) y su prueba.
  - Hace (D2, D3).
  - Pruebas: `caseColumn` en cada combinación, incluidas CB «Waiting beats held», CB «Agent chat with a held order» y CB «Retained sale» del lado del dominio; `take` sobre un chat cerrado falla; tomar uno tomado cambia el dueño; el contrato del puerto con el fake.
  - Verifica: 1) `pnpm --dir services/api test src/conversations/`; 2) el cierre.
  - Depende de: 1.2.

- [x] 3.2 [application] [infrastructure] Lector del tablero.
  - Archivos: crea `services/api/src/conversations/domain/case-board.reader.port.ts`, `services/api/src/conversations/testing/in-memory-case-board.reader.ts`, `case-board.reader.contract.ts`, `services/api/src/conversations/infrastructure/persistence/sql-case-board.reader.ts`, `services/api/src/conversations/application/use-cases/list-cases.use-case.ts` y su `.spec.ts`, y `services/api/test/conversations/case-board-reader.e2e-spec.ts`.
  - Hace (D2).
  - Pruebas (contrato; en Postgres siembra con `services/api/test/support/orders.ts` y los repositorios de `conversations`): las cinco columnas y sus números; CB «Waiting beats held»; CB «Agent chat with a held order» (código, total y vencimiento); un borrador pendiente da `WAITING_PERSON` con `DRAFT_PENDING`; CB «Retained sale» (un `CONFIRMING` con `SALE_NOT_APPLIED` del teléfono da `WAITING_PERSON` con `retainedSale` y no aparece en `heldOrder`); `CLOSED` no trae los de hace 8 días; el nombre de quien lo tomó; `serverNow`; la lectura de avisos trae solo los `WAITING_PERSON` sin dueño.
  - Verifica: 1) `pnpm --dir services/api test src/conversations/`; 2) `pnpm --dir services/api test:e2e test/conversations/case-board-reader.e2e-spec.ts`; 3) el cierre.
  - Depende de: 3.1.

- [x] 3.3 [application] [infrastructure] Tomar, devolver, adjunto y borradores.
  - Archivos: crea `services/api/src/conversations/application/use-cases/take-case.use-case.ts`, `approve-draft.use-case.ts`, `reject-draft.use-case.ts`, `list-drafts.use-case.ts` y sus pruebas; modifica los casos de uso de devolver, cerrar, procesar el entrante (llaman a `ChatOrdersPort`) y el de mensajes del personal (toma el caso si nadie lo tenía), el puerto, el fake, el contrato y el repositorio TypeORM de mensajes (revisión y reclamo de un borrador revisado, Anexo B); crea `services/api/src/conversations/infrastructure/orders/chat-orders.adapter.ts`, `services/api/src/conversations/infrastructure/http/cases.controller.ts`; modifica el controlador de conversaciones (`phone`, borradores), `services/api/src/conversations/conversations.module.ts` (importa `OrdersModule`) y crea `services/api/test/conversations/cases-api.e2e-spec.ts`.
  - Hace (D3, D4).
  - Pruebas: el contrato de mensajes ampliado en fake y Postgres; `chatOrdersContract` contra `ChatOrdersAdapter`; CB «Take a case»; CB «Return a taken case»; CB «Reply takes an unowned case»; `GET /cases/alerts`; CB «Dispatch has no board»; CH «Take a case with a held order» y CH «First attachment», «Attachment at the cap» y «Attachment after returning» de punta a punta con el simulador y `FakeClock`; CA «Copilot draft»; CA «Approve»; CA «Correct»; CA «Approve twice»; CA «Reject for wrong data»; CA «Other without a note»; un fallo del puerto al tomar deja el chat tomado.
  - Verifica: 1) `pnpm --dir services/api test src/conversations/`; 2) `pnpm --dir services/api test:e2e test/conversations/`; 3) el cierre.
  - Depende de: 2.3 y 3.2.

- [x] 3.4 [customers] Búsqueda de clientas.
  - Archivos: crea `services/api/src/customers/domain/customer-search.reader.port.ts`, `services/api/src/customers/testing/in-memory-customer-search.reader.ts`, `customer-search.reader.contract.ts` y su `.spec.ts`, `services/api/src/customers/infrastructure/persistence/sql-customer-search.reader.ts`, `services/api/src/customers/application/use-cases/search-customers.use-case.ts`, `services/api/src/customers/infrastructure/http/customers.controller.ts` y `services/api/test/customers/customers-api.e2e-spec.ts`; modifica `services/api/src/customers/customers.module.ts`.
  - Hace (D5).
  - Pruebas: el contrato en fake y Postgres; AC «Search by name»; AC «Search by WhatsApp digits»; AC «Dispatch cannot search»; la página 2.
  - Verifica: 1) `pnpm --dir services/api test src/customers/`; 2) `pnpm --dir services/api test:e2e test/customers/customers-api.e2e-spec.ts`; 3) el cierre.
  - Depende de: 1.2.

- [x] 3.5 [agent] Guardar y borrar textos.
  - Archivos: crea `services/api/src/agent/application/use-cases/save-agent-text.use-case.ts`, `reset-agent-text.use-case.ts` y su prueba; modifica `AgentTextsRepository` (suma `remove(key)`), su fake, su contrato, `typeorm-agent-texts.ts`, `services/api/src/agent/infrastructure/http/agent.controller.ts` y `services/api/test/agent/agent-api.e2e-spec.ts`.
  - Hace (D6).
  - Pruebas: el contrato con `remove`; AT «Save the payment text» (la llamada siguiente al modelo guionado lleva el texto en sus instrucciones); AT «Back to generic»; AT «Attention cannot edit»; AT «Text too long»; una clave desconocida da 404.
  - Verifica: 1) `pnpm --dir services/api test src/agent/`; 2) `pnpm --dir services/api test:e2e test/agent/agent-api.e2e-spec.ts`; 3) el cierre.
  - Depende de: 1.2.

## 4. Puerta en la API y documentación

- [x] 4.1 [testing] Puerta del tablero en la API.
  - Archivos: crea `services/api/test/gate/case-board-gate.e2e-spec.ts`.
  - Hace: con el simulador, el agente guionado y `FakeClock`.
  - Pruebas: un adjunto aparece en `GET /cases` con `ATTACHMENT` en la siguiente lectura; tomar alarga la reserva al tope y un adjunto posterior no la alarga más (CH «Attachment at the cap»), y después de devolver el caso un adjunto sí suma sus 30 minutos (CH «Attachment after returning»); un mensaje de una persona desde `staff-messages` queda `SENT` con autor `STAFF` y con su fila en `simulator_deliveries`; confirmar el pago del pedido apartado de una tarjeta con `expectedStatus` lo deja `PAID` y la tarjeta sale de `HELD`; CB «Expired between the poll and the tap» y CB «Cancelled between the poll and the tap» del lado de la API, con `FakeClock` y el barrido.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/case-board-gate.e2e-spec.ts`; 2) el cierre.
  - Depende de: 3.3, 3.4 y 3.5.

- [x] 4.2 [documentación] `ARCHITECTURE.md`.
  - Archivos: modifica `services/api/ARCHITECTURE.md`.
  - Hace: en el patrón de conversaciones, la columna calculada (D2), «en cobro» y por qué alarga en vez de congelar (D3) y la revisión de borradores (D4); suma las filas del Anexo B.
  - Verifica: 1) `pnpm --dir services/api lint`; 2) el cierre.
  - Depende de: 4.1.

## 5. Panel

- [x] 5.1 [admin] Permisos, menú y proxy.
  - Archivos: modifica `apps/admin/src/lib/session.ts`, `session.test.ts`, `apps/admin/src/layouts/AdminLayout.astro`, `apps/admin/src/lib/nav.test.ts`, `apps/admin/src/lib/icons.ts`, `apps/admin/src/lib/proxy-paths.ts` y `proxy-paths.test.ts`; crea `apps/admin/src/pages/casos.astro`, `clientas.astro` y `agente.astro` (cada una con su guarda de permiso y su isla vacía con su título).
  - Hace (D8: permisos, menú, proxy).
  - Pruebas: CB «Menu by role» en `nav.test.ts` para los tres roles; `OrdersBoard.test.tsx` sigue pasando con el menú nuevo; AT «Attention opens the screen» del lado de la guarda; cada ruta nueva del proxy aceptada y una variante sin uuid o con otra ruta rechazada (el método y el rol los decide la API, como en las demás rutas).
  - Verifica: 1) `pnpm --dir apps/admin test src/lib/`; 2) el cierre.
  - Depende de: ninguna.

- [x] 5.2 [admin] Lógica del tablero.
  - Archivos: crea `apps/admin/src/lib/cases.ts` y `cases.test.ts`; modifica `apps/admin/src/lib/chats.ts` (textos de columnas, de `DRAFT_PENDING` y de `SALE_NOT_APPLIED`) y `chats.test.ts`.
  - Hace (D8): `minutesWaiting(card, serverNow)`, `isUnclaimedTooLong`, `newlyOverdue(prev, next)` (los casos que cruzaron los 5 minutos en este sondeo, para sonar una vez), `waitingLabel`, `expiresLabel` («Vence a las 18:30», «Vence mañana a las 10:00»), `readAtLabel` («Datos de las 10:42») y `confirmConflictText(code, status)` (los textos de D8) en `America/La_Paz`.
  - Pruebas: con instantes fijos, 4:59 no marca y 5:00 sí; `newlyOverdue` no repite un caso; un caso tomado no cuenta; las etiquetas; un texto por estado de `confirmConflictText` y el del 404.
  - Verifica: 1) `pnpm --dir apps/admin test src/lib/cases.test.ts src/lib/chats.test.ts`; 2) el cierre.
  - Depende de: ninguna.

- [x] 5.3 [admin] Aviso de casos sin tomar en todo el panel.
  - Archivos: crea `apps/admin/src/components/UnclaimedAlert.tsx`, `SoundToggle.tsx`, `apps/admin/src/lib/alert-sound.ts` y sus pruebas; modifica `apps/admin/src/layouts/AdminLayout.astro` (monta la isla con `chats:work`) y `apps/admin/src/lib/proxy-paths.ts` con su prueba (`cases/alerts`).
  - Hace (D8: aviso en todo el panel, sonido).
  - Pruebas (con `fetch` falso, temporizadores falsos y `AudioContext` falso): CB «Five minutes without taking» del lado del aviso (suena una vez); CB «Sound not enabled»; un caso ya sonado en `sessionStorage` no suena otra vez al montar la isla; con el `AudioContext` suspendido, la franja dice «Toca la pantalla para oír los avisos» y el primer `pointerdown` lo reanuda; sin `chats:work` la isla no se monta.
  - Verifica: 1) `pnpm --dir apps/admin test src/components/UnclaimedAlert.test.tsx src/components/SoundToggle.test.tsx src/lib/`; 2) el cierre.
  - Depende de: 5.1 y 5.2.

- [x] 5.4 [admin] Tablero de casos.
  - Archivos: crea `apps/admin/src/components/CaseBoard.tsx`, `CaseCard.tsx` y sus pruebas; modifica `apps/admin/src/pages/casos.astro`.
  - Hace (D8: `/casos`, tarjetas, «Confirmar pago», marca de sin tomar, sondeo de 3 s).
  - Pruebas (con `fetch` falso y temporizadores falsos): pestañas con su nombre corto y su número, y «Esperan» por defecto; CB «Take someone else's case»; CB «Board survives a failed refresh»; un sondeo no mueve el foco ni cierra el diálogo abierto; la región viva habla solo cuando cambia el número de casos sin tomar; CB «Handed-off card»; la tarjeta de un caso con 5 minutos sin tomar dice «Sin tomar hace 5 min»; CB «Taken before 5 minutes»; «Confirmar pago» abre el diálogo con el código, el total y «Datos de las 10:42», aceptar llama a `orders/<id de la tarjeta>/confirm-payment` con `{ expectedStatus: 'RESERVED' }`, anuncia «Pago confirmado: A-0012» y devuelve el foco a la tarjeta; CB «Expired between the poll and the tap» y CB «Cancelled between the poll and the tap» del lado del panel (un 409 `ORDER_STATUS_CHANGED` deja el diálogo abierto con su texto y, al cerrarlo, pide los casos otra vez); CB «Another order of the same customer» del lado del panel (con dos tarjetas de la misma clienta, la llamada lleva solo el id de la tocada); CB «Retained sale» del lado del panel (texto, enlace a `/pedidos?pedido=<id>` y sin «Confirmar pago»); «Tomar» llama a la API y desactiva el botón mientras espera; cargando, vacío y error con «Reintentar».
  - Verifica: 1) `pnpm --dir apps/admin test src/components/CaseBoard.test.tsx src/components/CaseCard.test.tsx`; 2) el cierre.
  - Depende de: 5.3.

- [x] 5.5 [admin] Detalle del caso.
  - Archivos: crea `apps/admin/src/components/ChatMessages.tsx` (sale de `ChatSimulator.tsx`), `CaseDetail.tsx`, `DraftReview.tsx` y sus pruebas; modifica `apps/admin/src/components/ChatSimulator.tsx` y `CaseBoard.tsx` (abre el detalle con `?caso=`).
  - Hace (D8: detalle, caja, borradores, «Comprobante recibido»).
  - Pruebas: la caja envía a `staff-messages` y limpia el texto al recibir 201; CB «Window closed»; «Devolver al agente» y «Cerrar chat» con diálogo; CA «Approve», CA «Correct» y CA «Reject for wrong data» del lado del panel; CA «Other without a note» muestra el error bajo la nota; CA «Approve twice» muestra «Otra persona ya revisó este borrador»; «Comprobante recibido» llama a la API del pedido; las pruebas de `ChatSimulator` siguen pasando.
  - Verifica: 1) `pnpm --dir apps/admin test src/components/`; 2) el cierre.
  - Depende de: 5.4.

- [x] 5.6 [admin] Clientas.
  - Archivos: crea `apps/admin/src/components/CustomersBoard.tsx` y su prueba; modifica `apps/admin/src/pages/clientas.astro`.
  - Hace (D8: `/clientas`).
  - Pruebas: AC «Open a customer»; AC «No results»; la búsqueda espera 300 ms tras escribir; error con «Reintentar».
  - Verifica: 1) `pnpm --dir apps/admin test src/components/CustomersBoard.test.tsx`; 2) el cierre.
  - Depende de: 5.1.

- [x] 5.7 [admin] Textos del agente.
  - Archivos: crea `apps/admin/src/components/AgentTextsEditor.tsx` y su prueba; modifica `apps/admin/src/pages/agente.astro`.
  - Hace (D8: `/agente`).
  - Pruebas: AT «Edit from the screen»; «Volver al genérico» pide confirmación y llama a `DELETE`; un 422 muestra el error bajo el campo y conserva el texto; el contador de caracteres.
  - Verifica: 1) `pnpm --dir apps/admin test src/components/AgentTextsEditor.test.tsx`; 2) el cierre.
  - Depende de: 5.1.

## 6. Flujos y cierre

- [x] 6.1 [admin] Flujos de Playwright.
  - Archivos: crea `apps/admin/e2e/cases.spec.ts`, `customers.spec.ts`, `agent-texts.spec.ts` y `apps/admin/e2e/support/db.ts` (`sql()` con el mismo `psql` en Docker que usa `start-api.mjs`, contra la base de las e2e); modifica `apps/admin/e2e/support/start-api.mjs` (suma `AGENT_MODEL=scripted` y `CHANNEL_ADAPTER=simulator` si no los pone `whatsapp-channel`). Los flujos que ya existen en `apps/admin/e2e/` siguen pasando.
  - Hace: los flujos con la API real, el simulador y el agente guionado, en los cuatro proyectos. Para el aviso de 5 minutos no sirve `page.clock`: la espera se mide con la hora de la API. La prueba crea el caso con el simulador, mueve su `state_since` a «ahora menos 4 min 57 s» con `sql()`, abre «Pedidos», toca la página y espera el cruce real; un `AudioContext` falso puesto con `page.addInitScript` cuenta los tonos. Para «Vence mañana a las…», lee el `expires_at` con `sql()`. Al final corre `ux-check` sobre los archivos del panel de este change (informe en `.ux/reports/admin-orders-crm.md`) y corrige los bloqueantes.
  - Pruebas: CB «Attachment in the simulator» (la tarjeta aparece en 5 s o menos, medidos desde el envío); CB «Alert on another screen» (un tono, y ninguno más al pasar a «Casos»); CB «Two taps at 360 px» (cuenta los toques: botón y diálogo); CH «Take a case with a held order» del lado del panel («Vence mañana a las…»); CB «Reply reaches the simulator»; CB «Board at 360 px» y CB «Menu by role»; AC «Open a customer»; AT «Edit from the screen».
  - Verifica: 1) `pnpm --dir apps/admin test:e2e e2e/cases.spec.ts e2e/customers.spec.ts e2e/agent-texts.spec.ts`; 2) el informe sin bloqueantes; 3) el cierre.
  - Depende de: 4.1, 5.5, 5.6 y 5.7.

- [x] 6.2 [documentación] Avance en `openspec/ROADMAP.md`.
  - Archivos: modifica `openspec/ROADMAP.md`.
  - Hace: marca `admin-orders-crm` aplicado en «Avance», con la fecha, y cierra la fila de la decisión abierta del congelamiento solo si los socios ya decidieron; si no, la deja con «valor inicial en uso».
  - Verifica: 1) `openspec validate --all --strict`; 2) el cierre.
  - Depende de: 6.1.

- [x] 6.3 [documentación] Comprobación completa.
  - Archivos: ninguno.
  - Hace: `pnpm check:full` con la base levantada y `pnpm secrets:scan`.
  - Verifica: 1) los dos terminan sin errores; 2) `git status --short` vacío.
  - Depende de: 6.2.

## Workflow follow-up

- Archivar con `/opsx:archive admin-orders-crm` después de 6.3.

## Cómo se cerró

El trabajo se hizo en carriles paralelos y se commiteó por partes, no por tarea. Por eso las líneas del «cierre de la tarea» que hablan de un commit por tarea no se cumplieron al pie de la letra; no se cambiaron. Las casillas se marcaron el 2026-12-15 contra los archivos y pruebas que existen y contra la prueba final de ese día.

- Resultados de esa prueba que tocan a este change: Todo con el simulador y el agente guionado. Panel en navegador (escritorio, iphone y movil-360): 166 pasan, 2 se saltan a propósito. El tablero de casos a 1024 px no se midió aparte (sí a 1280 y 360 px). El informe de UX quedó en `.ux/reports/admin-orders-crm-admin.md` (la tarea 6.1 lo nombra `admin-orders-crm.md`). No se probó en teléfonos reales.
- En general: verify:projects, secrets:scan, lint:all y build:all sin errores; pruebas unitarias de la tienda, el panel y la API: 603, 514 y 2.626, sin fallos; e2e de la API contra Postgres: 1.558 de 1.558 (1 se salta: el contrato contra DeepSeek, sin clave); `openspec validate --all --strict`: 34 de 34.
- No se comprobó: lectores de pantalla reales, teléfonos reales, WhatsApp real, Google real, DeepSeek real ni un servidor Linux.
- Corrida final del 2026-12-15: `pnpm check:full` terminó con salida 0 (unitarias 603 de la tienda, 514 del panel y 2.626 de la API; e2e de la API 1.558 pasan y 1 se salta por falta de clave de DeepSeek; navegador 166 del panel, con 2 saltos a propósito, y 57 de la tienda). La comprobación de `git status --short` limpio se cumple al commitear el árbol, que va enseguida.
