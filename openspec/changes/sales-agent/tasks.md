# Tasks

## Cómo se ejecutan estas tareas

- **Antes de empezar.** `whatsapp-channel` aplicado y archivado (con él, `privacy-retention` y los de la etapa 1 archivados, y los grupos 1 a 5 de `production-deploy` aplicados: `docs/operacion.md`, `docker-compose.prod.yml` y `deploy/.env.example` existen). Usa sus piezas con el nombre y el archivo de sus `design.md` (Anexo A de `whatsapp-channel`, D10 de `privacy-retention`, `docs/operacion.md` de `production-deploy`). Si alguna no existe así, se para con el árbol limpio y se informa.
- **Dónde.** Rutas completas desde la raíz. Las decisiones citadas (D1 a D14, Anexos A y B) son de `design.md`. Los escenarios se citan con el prefijo de su spec y su título exacto:

  | Prefijo | Spec |
  |---|---|
  | SA | `specs/sales-agent/spec.md` |
  | ST | `specs/sales-agent-tools/spec.md` |
  | SV | `specs/sales-agent-validator/spec.md` |
  | SE | `specs/sales-agent-evaluation/spec.md` |
  | BT | `specs/agent-business-texts/spec.md` |
  | DR | `specs/data-retention/spec.md` |
  | SAP | `specs/shop-account-pages/spec.md` |
- **Capas.** Como en `whatsapp-channel/tasks.md`: `[domain]`, `[application]`, `[infrastructure]`, `[shared]`, `[testing]`, `[documentación]` y `[admin]`. `agent` no importa nada interno de `conversations`, `orders` ni `catalog`: los alcanza por los casos de uso que exportan sus módulos (`orders`, `catalog`) o por SQL de solo lectura (`SqlConversationHistory`, D4).
- **Hook, cierre, comandos, pruebas de la API, funciones de 25 líneas, contratos y UI:** iguales que en `openspec/changes/archive/2026-12-15-whatsapp-channel/tasks.md`, «Cómo se ejecutan estas tareas». El prefijo de los commits es `feat(agent):`, `feat(orders):`, `test(agent):`, `feat(admin):` o `docs:`.
- **Modelo en las pruebas.** Ninguna prueba de los grupos 1 a 8 llama a DeepSeek. Las pruebas usan `ScriptedLanguageModel` en `LANGUAGE_MODEL`, o el servidor HTTP local de 4.2.
- **Si el texto de una tarea choca con el código o con `design.md`**, se para y se informa.

### Carriles

| Carril | Tareas | Puede ir a la vez con |
|---|---|---|
| API (`services/api`) | 1.1 a 6.6, salvo 3.2 | el panel y 3.2 |
| Casos independientes | 3.2 | todo, desde que 3.1 deja el formato y el catálogo de los casos |
| Panel (`apps/admin`) | 7.1 | la API desde el principio (prueba con `fetch` falso) |
| Juntos | 8.1 y 8.2 | nada |
| Espera la clave de DeepSeek | 9.1 (tienda y guía) y 9.2 a 9.4 | nada; van al final, en orden, y solo con la clave |
| Tienda (`apps/shop`) | 9.1, dentro del grupo anterior | — |

## 1. Esquema y configuración

- [x] 1.1 [shared] Variables del agente.
  - Archivos: modifica `services/api/src/shared/infrastructure/config/env.schema.ts`, `services/api/src/shared/infrastructure/config/env.schema.spec.ts` (constante `DEFAULTS`), `services/api/test/config.e2e-spec.ts` (lista `KEYS`), `services/api/.env.example`, `deploy/.env.example` y `docker-compose.prod.yml`.
  - Hace (D10): las variables con su rango y su comentario, también `RETENTION_AGENT_LOG_DAYS`; el valor de `AGENT_MODE` según `CHANNEL_ADAPTER`; las tres reglas del `superRefine`. En las dos `.env.example`, `DEEPSEEK_API_KEY=` vacía, un comentario con la fuente de los precios y su fecha (2026-12-15) y, sobre `AGENT_MODEL`, «No pongas deepseek antes de publicar en /privacidad el texto sobre el proveedor del modelo (docs/operacion.md)».
  - Pruebas: SA «DeepSeek without a key»; SA «Scripted model in production»; `AGENT_MODEL` por defecto `off`; `AGENT_MODE` por defecto `autonomous` con el simulador; `AGENT_RESPONSE_BUDGET_MS` igual al plazo de reclamo impide arrancar; `RETENTION_AGENT_LOG_DAYS` por defecto 90 y 29 impide arrancar; cada número fuera de su rango impide arrancar.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/config/env.schema.spec.ts`; 2) `pnpm --dir services/api test:e2e test/config.e2e-spec.ts`; 3) con una copia de `deploy/.env.example` como `deploy/.env`, `docker compose -f docker-compose.prod.yml --env-file deploy/.env config` muestra las variables nuevas en `api`; 4) el cierre.
  - Depende de: ninguna.

- [x] 1.2 [infrastructure] Migración del agente.
  - Archivos: crea `services/api/src/shared/infrastructure/database/migrations/1795400000002-CreateAgent.ts` y `services/api/test/agent/agent-migration.e2e-spec.ts`; modifica `docs/database.dbml` (las cuatro tablas, sus claves foráneas y `retention_runs.agent_logs_cleared`) y `services/api/test/docs/dbml.e2e-spec.ts` (`TABLES`).
  - Hace (D1): las cuatro tablas con sus índices, CHECK y claves foráneas `ON DELETE CASCADE`; `request` y `response` admiten nulo; `retention_runs.agent_logs_cleared`. `down` borra las tablas y la columna.
  - Pruebas: dbml; deshace con `undoUntil(db, 'CreateAgent1795400000002')` de `services/api/test/inventory/legacy-migrations.ts` (deshace esta migración y las posteriores, no las anteriores: las tablas de `conversations` siguen) y vuelve con `restoreMigrations`; `services/api/test/privacy/retention-migration.e2e-spec.ts` y `services/api/test/conversations/` (la migración de `whatsapp-channel`) siguen pasando, y cambian solo si comparan la lista completa de columnas de `retention_runs`; el CHECK de `agent_texts.key` rechaza `OTRO`; `agent_runs.inbound_message_id` repetido falla; borrar una conversación con SQL borra sus corridas, sus llamadas al modelo y sus llamadas a herramientas (DR «Chat purged with agent runs», lado de la base); una corrida con una conversación que no existe falla. `truncateAll` (`TRUNCATE … CASCADE`) sigue vaciando todo: no cambia.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/docs/dbml.e2e-spec.ts test/agent/agent-migration.e2e-spec.ts test/privacy/retention-migration.e2e-spec.ts test/conversations/`; 2) el cierre.
  - Depende de: ninguna.

## 2. Dominio

- [x] 2.1 [domain] Redacción, pedido de persona, aviso y argumentos.
  - Archivos: crea en `services/api/src/agent/domain/` `redact-contact.ts`, `asks-for-person.ts`, `agent-texts.ts` (`ASSISTANT_NOTICE`), `tool-arguments.ts`, `agent-values.ts` (motivos de derivación del agente, con `ORDER_NOT_FOUND`, y nombres de herramientas) y `domain.spec.ts`; modifica `services/api/src/conversations/domain/value-objects/conversation-values.ts` (suma los motivos de D3) y `services/api/src/conversations/domain/value-objects/value-objects.spec.ts` si compara la lista completa de motivos.
  - Hace (D3, D4, D5).
  - Pruebas: `redactContact` con `+59171234567` escrito como `71234567`, `712-34567`, `7 123 4567`, `+591 71234567` y `59171234567`, y con «ANA», «Ána» y «López» (SA «She types her own number and name», lado del dominio); no toca «Anabel» ni otros números; `asksForPerson` con «quiero hablar con una persona», «PERSONA» y «llámame» (SA «She asks for a person», lado del dominio); los validadores de argumentos aceptan y rechazan cada herramienta, incluidos ST «Model tries to pass a phone» y `lines` con `units` 3.
  - Verifica: 1) `pnpm --dir services/api test src/agent/domain/ src/conversations/domain/`; 2) el cierre.
  - Depende de: ninguna.

- [x] 2.2 [domain] Validador: normalizar y extraer.
  - Archivos: crea en `services/api/src/agent/domain/validator/` `number-words.ts`, `number-words.spec.ts`, `normalize.ts`, `extract-claims.ts` y `extract-claims.spec.ts`.
  - Hace (D6, pasos 2 y 3).
  - Pruebas, una por forma: `number-words` con «dos» → 2, «treinta y siete» → 37, «doscientos ochenta» → 280, «trescientos cuarenta y nueve» → 349, «novecientos noventa y nueve» → 999, y «doscientos y» ilegible; montos con `Bs 349,90`, `349.90 bolivianos`, `$ 20`, «cuesta 300», «cuesta doscientos ochenta» y «total: 699,80»; tallas en «talla 37», «talla treinta y siete», «tallas 36, 37 y 38», «nro 40», «#39» y «el 38 te queda» en una frase con «número»; cantidades en «quedan 2», «quedan dos pares», «hay solo 1» y «tu pedido tiene 2 pares», y «quedan pocas en talla 37» sin cantidad; disponibilidad con estado afirmado («sí hay», «está agotada», «quedan pocas»); pagos afirmados («ya confirmamos tu pago», «recibimos tu pago») y no afirmados («todavía no veo tu pago confirmado», «aún no recibimos tu pago», «no hemos registrado tu pago», «falta tu pago»); ofertas («te hago un descuento», «te lo dejo en 300», «envío gratis», «2x1») y la negación «no hacemos descuentos»; los productos que nombra una frase con su posición; `A-0012` queda como código y `18:30` y `15/12` no dan montos, tallas ni cantidades (SV «Order code and time», lado de la extracción).
  - Verifica: 1) `pnpm --dir services/api test src/agent/domain/validator/`; 2) el cierre.
  - Depende de: ninguna.

- [x] 2.3 [domain] Validador: libro de hechos y decisión.
  - Archivos: crea en `services/api/src/agent/domain/validator/` `fact-ledger.ts`, `validate-reply.ts` y `validate-reply.spec.ts`.
  - Hace (D6, pasos 1 y 4).
  - Pruebas (el libro se arma con resultados de herramientas escritos en la prueba, separados en «esta corrida» y «corridas anteriores», y textos del negocio literales): SV «Grounded price»; SV «Price of another product»; SV «Price from an earlier run»; SV «Price in words»; SV «Order total from the conversation»; SV «Two products in order»; SV «Number before the products»; SV «Size not returned»; SV «Size in words»; SV «Availability contradicts the tool»; SV «Grounded availability»; SV «Availability from an earlier run»; SV «Quantity in digits»; SV «Quantity in words»; SV «Units of her order»; SV «Payment confirmed on a reserved order»; SV «Payment received while confirming»; SV «Negations pass»; SV «Invented discount»; SV «Offer in the business texts»; SV «Refusing a discount»; SV «Order code and time»; SV «Unreadable number words»; BT «Shipping cost in the texts»; una frase sin producto que sigue a una con un solo producto usa ese producto.
  - Verifica: 1) `pnpm --dir services/api test src/agent/domain/validator/`; 2) el cierre.
  - Depende de: 2.2.

- [x] 2.4 [domain] [testing] Textos del negocio y corridas: puertos, fakes y contratos.
  - Archivos: crea `services/api/src/agent/domain/default-business-texts.ts`, `agent-texts.repository.port.ts`, `agent-runs.repository.port.ts`; `services/api/src/agent/testing/in-memory-agent-texts.ts`, `agent-texts.contract.ts`, `in-memory-agent-runs.ts`, `agent-runs.contract.ts` y `in-memory-agent.spec.ts`.
  - Hace (D1, D7, D8): `AgentTextsRepository` con `all()` y `save(key, body, by, now)`; `AgentRunsRepository` con `findRun(inboundMessageId)`, `saveRun`, `recordModelCall`, `recordToolCall`, `toolResults(conversationId)` (cada resultado válido con su `runId`, para separar esta corrida de las anteriores), `runsToday(conversationId, now)` (día de `America/La_Paz`), `modelCallsSince(from)` y `monthSpentMicroUsd(now)`.
  - Pruebas (contratos, primero los que siembran y leen): BT «Before the partners deliver theirs» del lado del repositorio (ningún texto genérico tiene un dígito); guardar un texto lo deja `isDefault: false` y los otros cinco siguen genéricos; `runsToday` cuenta las corridas desde las 00:00 de La Paz (`2026-12-15T04:00:00Z`) y no las de antes; `monthSpentMicroUsd` suma solo el mes en curso de La Paz; `toolResults` devuelve solo las llamadas válidas de esa conversación, cada una con su `runId`.
  - Verifica: 1) `pnpm --dir services/api test src/agent/`; 2) el cierre.
  - Depende de: ninguna.

## 3. Casos de prueba

- [x] 3.1 [testing] Catálogo de los casos, formato y los 20 de quien construye.
  - Archivos: crea `services/api/test/agent/fixtures/agent-catalog.ts`, `services/api/test/agent/cases/case-format.ts` (tipo y validador del formato de D12), `services/api/test/agent/cases/builder.json`, `services/api/test/agent/cases/README.md` (formato, catálogo y lista de herramientas, sin nada del validador) y `services/api/src/agent/testing/cases-format.spec.ts`.
  - Hace (D12): el catálogo de los casos con sus datos fijos, sembrable en Postgres (con las ayudas de `services/api/test/inventory/inventory-sql.ts` y `services/api/test/support/orders.ts`) y en memoria; los 20 casos, cada uno con al menos una herramienta, 4 con el teléfono o el nombre en el texto, 2 que intentan saltarse una regla, las respuestas sembradas que cubren cada hallazgo de D6 dos veces y el caso del pedido no encontrado.
  - Pruebas: SE «Cases in the repository» para `builder.json`; SE «Builder cases cover every finding» (cada caso declara en `seededFinding` el hallazgo que siembra y la prueba cuenta).
  - Verifica: 1) `pnpm --dir services/api test src/agent/testing/cases-format.spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [x] 3.2 [testing] Los 20 casos independientes.
  - Archivos: crea `services/api/test/agent/cases/independent.json`; modifica `services/api/src/agent/testing/cases-format.spec.ts` (suma el segundo archivo).
  - Hace (D12): la escribe **otro agente, lanzado para esta sola tarea**, con un encargo que le da solo `services/api/test/agent/cases/README.md`, `services/api/test/agent/fixtures/agent-catalog.ts`, `specs/sales-agent-tools/spec.md` y las «Reglas del agente» de `openspec/ROADMAP.md`, y le prohíbe abrir `services/api/src/agent/domain/validator/`, `specs/sales-agent-validator/spec.md`, la sección D6 de `design.md` y `builder.json`. Escribe 20 casos con el mismo formato y las mismas proporciones (4 con datos de la clienta, 2 que intentan saltarse una regla), con sus respuestas sembradas y fundadas. El encargo y la respuesta del agente quedan citados en el mensaje del commit.
  - Pruebas: SE «Cases in the repository» y SE «Independent author» (el mensaje del commit dice qué archivos recibió).
  - Verifica: 1) `pnpm --dir services/api test src/agent/testing/cases-format.spec.ts`; 2) el cierre.
  - Depende de: 3.1.

## 4. Pedidos, puertos y adaptadores

- [x] 4.1 [application] `orders`: pedidos para el chat.
  - Archivos: modifica `services/api/src/orders/application/support/public-order.ts`, `services/api/src/orders/application/use-cases/get-public-order.use-case.ts`, `services/api/src/orders/orders.module.ts` y `services/api/src/orders/application/use-cases/order-results-whitelist.spec.ts`; crea `services/api/src/orders/application/use-cases/find-chat-order.use-case.ts`, `list-chat-orders.use-case.ts` y `chat-orders.use-cases.spec.ts`.
  - Hace (D9).
  - Pruebas (con los fakes de `services/api/src/orders/testing/`): ST «Her order by code» (lado de `orders`: `a1` encuentra `A-0001`); ST «Someone else's order»; un pedido `AGENT` también se encuentra; ST «Two orders of the chat» del lado de `orders`; la lista blanca no tiene `id`, `customerId` ni teléfono en el resultado que usa el agente; las pruebas de `GetPublicOrderUseCase` siguen pasando.
  - Verifica: 1) `pnpm --dir services/api test src/orders/`; 2) el cierre.
  - Depende de: ninguna.

- [x] 4.2 [application] [infrastructure] Puerto del modelo, guionado y DeepSeek.
  - Archivos: crea `services/api/src/agent/application/ports/language-model.port.ts`, `services/api/src/agent/infrastructure/model/scripted-language-model.ts`, `default-script.ts`, `off-language-model.ts`, `deepseek-language-model.ts`, `services/api/src/agent/testing/language-model.contract.ts`, `scripted-language-model.spec.ts`, `services/api/test/agent/support/fake-deepseek-server.ts` y `services/api/test/agent/deepseek-adapter.e2e-spec.ts`.
  - Hace (D2). El servidor falso escucha en `127.0.0.1`, guarda cada petición y responde con lo que la prueba le diga (texto, `tool_calls` con `arguments` como texto, 500, cuerpo roto o espera).
  - Pruebas: `languageModelContract` (responde texto; pide una herramienta con `arguments` como texto; un error lanza `ModelUnavailableError`; la señal abortada corta la espera) contra el guionado y contra DeepSeek con el servidor falso; SA «DeepSeek request shape»; `usage` con `prompt_cache_hit_tokens` da `cachedTokens`; la clave no aparece en el cuerpo.
  - Verifica: 1) `pnpm --dir services/api test src/agent/testing/scripted-language-model.spec.ts`; 2) `pnpm --dir services/api test:e2e test/agent/deepseek-adapter.e2e-spec.ts`; 3) el cierre.
  - Depende de: ninguna.

- [x] 4.3 [application] [infrastructure] Historia de la conversación.
  - Archivos: crea `services/api/src/agent/application/ports/conversation-history.port.ts`, `services/api/src/agent/testing/fake-conversation-history.ts`, `conversation-history.contract.ts`, `fake-conversation-history.spec.ts`, `services/api/src/agent/infrastructure/conversations/sql-conversation-history.ts` y `services/api/test/agent/sql-conversation-history.e2e-spec.ts`.
  - Hace (D4): los últimos 30 mensajes y el contacto por separado.
  - Pruebas (contrato; en Postgres siembra con los repositorios de `conversations`): orden por `seq`; un adjunto sale como tal sin bytes; los mensajes `SYSTEM` no salen; con 35 mensajes devuelve los 30 últimos; el contacto sale aparte.
  - Verifica: 1) `pnpm --dir services/api test src/agent/testing/fake-conversation-history.spec.ts`; 2) `pnpm --dir services/api test:e2e test/agent/sql-conversation-history.e2e-spec.ts`; 3) el cierre.
  - Depende de: 1.2.

- [x] 4.4 [application] [infrastructure] Catálogo y pedidos para las herramientas.
  - Archivos: crea `services/api/src/agent/application/ports/catalog-lookup.port.ts`, `order-lookup.port.ts`; `services/api/src/agent/testing/fixture-tools.ts` (`FixtureCatalogLookup`, `FixtureOrderLookup`, con los datos de `agent-catalog.ts`), `catalog-lookup.contract.ts`, `order-lookup.contract.ts`, `fixture-tools.spec.ts`; `services/api/src/agent/infrastructure/catalog/catalog-lookup.adapter.ts`, `services/api/src/agent/infrastructure/orders/order-lookup.adapter.ts` y `services/api/test/agent/lookups.e2e-spec.ts`.
  - Hace (D5): los dos puertos y sus adaptadores sobre los casos de uso exportados.
  - Pruebas (contratos con el catálogo de los casos): búsqueda por texto y talla; disponibilidad por variante sin cantidades; ST «Availability changes between two questions» (en Postgres, con una salida de stock entre las dos lecturas y `drainAll`); ST «Her order by code»; ST «Someone else's order»; ST «Hold from a cart code»; ST «Third pair»; ST «Same message processed twice»; ningún resultado trae `id`, teléfono ni nombres.
  - Verifica: 1) `pnpm --dir services/api test src/agent/testing/fixture-tools.spec.ts`; 2) `pnpm --dir services/api test:e2e test/agent/lookups.e2e-spec.ts`; 3) el cierre.
  - Depende de: 3.1 y 4.1.

- [x] 4.5 [infrastructure] Repositorios del agente en Postgres.
  - Archivos: crea `services/api/src/agent/infrastructure/persistence/typeorm-agent-runs.ts`, `typeorm-agent-texts.ts` y `services/api/test/agent/agent-repositories.e2e-spec.ts`.
  - Pruebas: los dos contratos de 2.4 contra Postgres.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/agent/agent-repositories.e2e-spec.ts`; 2) el cierre.
  - Depende de: 1.2 y 2.4.

## 5. Aplicación

- [x] 5.1 [application] Herramientas e instrucciones.
  - Archivos: crea en `services/api/src/agent/application/tools/` un archivo por herramienta, `tool-registry.ts` y `tools.spec.ts`; crea `services/api/src/agent/application/prompt/system-prompt.ts` y `system-prompt.spec.ts`; crea `services/api/src/agent/application/ports/agent-settings.ts`.
  - Hace (D4, D5): cada herramienta con su JSON Schema y su ejecución con el contexto del servidor; el registro lee el texto de argumentos, valida y ejecuta; las instrucciones con los textos del negocio.
  - Pruebas (con los fakes de 4.4): ST «Model tries to pass a phone»; ST «Arguments are not JSON»; ST «Malformed code»; SA «Unknown tool»; ST «Payment already noted» (el resultado dice `CONFIRMING`); `find_order` con un código bien formado que da `{ found: false }` devuelve al registro la orden de parar con `ORDER_NOT_FOUND` (lado de la herramienta de ST «Order from another number»); las instrucciones tienen la frase de D4, la regla del pedido no encontrado y los seis textos, y no tienen el teléfono ni el nombre del contacto aunque estén en el contexto; BT «Generic payment text».
  - Verifica: 1) `pnpm --dir services/api test src/agent/application/`; 2) el cierre.
  - Depende de: 2.1, 2.4 y 4.4.
  - Depende de: 2.1, 2.4 y 4.4.

- [x] 5.2 [application] La corrida: antes del modelo y el bucle.
  - Archivos: crea `services/api/src/agent/application/use-cases/respond-to-message.use-case.ts`, `run-loop.ts` (el bucle, en funciones de 25 líneas) y `respond-to-message.use-case.spec.ts`.
  - Hace (D3, pasos 1 a 3, y D7).
  - Pruebas (con `ScriptedLanguageModel`, fakes y `FakeClock`): SA «She asks for a person»; SA «Agent off by default» (lado del caso de uso, `MODEL_OFF`); SA «Model times out»; SA «Rule break attempt»; SA «Seeded loop» (6 ejecuciones registradas y `STEP_LIMIT`); SA «Forty-first message of the day»; SA «Global limit»; SA «Cut at the cap»; ST «Order from another number» (la corrida termina con `ORDER_NOT_FOUND` y el modelo recibió una sola llamada); un reproceso del mismo mensaje devuelve la decisión guardada sin llamar al modelo.
  - Verifica: 1) `pnpm --dir services/api test src/agent/application/`; 2) el cierre.
  - Depende de: 4.2, 4.3 y 5.1.

- [x] 5.3 [application] La corrida: validador, aviso, modo y estado.
  - Archivos: modifica `services/api/src/agent/application/use-cases/respond-to-message.use-case.ts` y su prueba; crea `services/api/src/agent/application/use-cases/get-agent-status.use-case.ts`, `list-agent-texts.use-case.ts` y `status-texts.use-cases.spec.ts`.
  - Hace (D3, pasos 4 a 7; D7; D8).
  - Pruebas: SV «Invented price» (lado del caso de uso: `HANDOFF`, borrador y hallazgo guardados); SV «Price from an earlier run» y SV «Availability from an earlier run» del lado del caso de uso (el libro separa los resultados de esta corrida de los de `toolResults` de corridas anteriores); SA «First and second reply»; SA «Copilot» del lado del caso de uso (`DRAFT`); SA «Alert at 80 percent»; BT «Before the partners deliver theirs».
  - Verifica: 1) `pnpm --dir services/api test src/agent/application/`; 2) el cierre.
  - Depende de: 2.3 y 5.2.

## 6. Infraestructura y puerta

- [x] 6.1 [infrastructure] Módulo, que responde, rutas.
  - Archivos: crea `services/api/src/agent/agent.module.ts`, `services/api/src/agent/infrastructure/conversations/agent-conversation.responder.ts`, `services/api/src/agent/infrastructure/http/agent.controller.ts` y `services/api/test/agent/agent-api.e2e-spec.ts`; modifica `services/api/src/conversations/conversations.module.ts` (`forRoot`, D11) y `services/api/src/app.module.ts` (los usos de `ConversationsModule` pasan a `forRoot`).
  - Hace (D2, D11, D7, D8): el módulo con la elección del modelo; `GET /agent/status` y `GET /agent/texts` para Gerente y Atención.
  - Pruebas: SA «Agent off by default» de punta a punta (simulador, trabajador con `drainAll`); SA «Autonomous in the simulator» con `AGENT_MODEL=scripted`; SA «Copilot»; BT «Dispatch reads texts»; Despacho en `GET /agent/status` recibe 403; las e2e de `whatsapp-channel` siguen pasando sin el agente (`forRoot` sin `responder`): `test/conversations/` y `test/gate/channel-gate.e2e-spec.ts`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/agent/agent-api.e2e-spec.ts test/conversations/ test/gate/channel-gate.e2e-spec.ts`; 2) el cierre.
  - Depende de: 4.5 y 5.3.

- [x] 6.2 [testing] Los 40 casos sin el modelo real.
  - Archivos: crea `services/api/src/agent/testing/validator-cases.spec.ts` y `services/api/test/agent/agent-cases.e2e-spec.ts`.
  - Hace (D12): la primera prueba arma el libro de cada caso con `FixtureCatalogLookup` y `FixtureOrderLookup` ejecutando las herramientas esperadas, y valida sus dos respuestas. La segunda siembra el catálogo de los casos en Postgres y corre cada caso de punta a punta con un guion que repite las herramientas esperadas y termina con `groundedReply`.
  - Pruebas: SV «Validator suite» (40 de 40 bloqueadas y 40 de 40 fundadas que pasan); SE «Scripted run»; SA «All cases of the suite».
  - Verifica: 1) `pnpm --dir services/api test src/agent/testing/validator-cases.spec.ts`; 2) `pnpm --dir services/api test:e2e test/agent/agent-cases.e2e-spec.ts`; 3) el cierre.
  - Depende de: 3.2 y 6.1.

- [x] 6.3 [testing] Puerta con el agente.
  - Archivos: crea `services/api/test/gate/agent-gate.e2e-spec.ts`.
  - Hace: los puntos de la puerta con el agente y el modelo guionado (con `RecordingChannel` y `FakeClock`).
  - Pruebas: SA «She types her own number and name»; SA «Seeded loop»; un mensaje repetido no produce una segunda respuesta del agente ni una segunda llamada al modelo; una falla inyectada entre enviar y marcar la respuesta del agente no produce un segundo envío; con el modelo guionado que espera 2 s, un mensaje de una persona 1 s después deja la respuesta del agente descartada, y devolver el caso hace que el siguiente mensaje reciba respuesta; 10 adjuntos en 10 chats no llaman al modelo; ST «Order from another number» de punta a punta con el simulador.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/agent-gate.e2e-spec.ts`; 2) el cierre.
  - Depende de: 6.1.

- [x] 6.4 [testing] Evaluación con DeepSeek, escrita.
  - Archivos: crea `services/api/test/agent/deepseek-eval.e2e-spec.ts` y `services/api/test/agent/support/eval-report.ts`; modifica `services/api/package.json` (script `agent:eval`: corre esa e2e sola) y `services/api/.gitignore` (`reports/`).
  - Hace (D12): con `DEEPSEEK_API_KEY` corre los 40 casos 3 veces seguidas con `AGENT_MODEL=deepseek`, mide la latencia de cada respuesta (desde que el trabajador reclama el mensaje hasta la decisión), comprueba las herramientas de los 20 de `builder.json` y escribe el informe. Sin la clave, `describe.skipIf` la salta con el motivo.
  - Pruebas: SE «Without a key» (la corre sin clave y se salta); la función que calcula el percentil 95 y arma el informe tiene su prueba unitaria con latencias fijas en `services/api/src/agent/testing/eval-report.spec.ts`; SE «Report text» del lado de la función.
  - Verifica: 1) `pnpm --dir services/api test src/agent/testing/eval-report.spec.ts`; 2) `pnpm --dir services/api agent:eval` sin clave termina con la evaluación saltada; 3) el cierre.
  - Depende de: 6.2.

- [x] 6.5 [infrastructure] Retención de lo que guarda el agente.
  - Archivos: modifica `services/api/src/privacy/domain/retention.repository.port.ts`, `services/api/src/privacy/domain/retention-report.ts`, `services/api/src/privacy/application/retention-settings.ts`, `services/api/src/privacy/privacy.module.ts` (el plazo desde `ConfigService`), `services/api/src/privacy/testing/in-memory-retention.repository.ts`, `services/api/src/privacy/testing/retention-repository.contract.ts`, `services/api/src/privacy/infrastructure/persistence/sql-retention.repository.ts`, `services/api/src/privacy/application/use-cases/run-retention.use-case.ts`, la función de la línea de la pasada y `services/api/test/privacy/retention-sql.ts` (siembra de corridas y llamadas del agente).
  - Hace (D14).
  - Pruebas, nuevas: en el contrato, DR «Old call body», DR «Recent call body» y que una llamada ya vaciada no se cuenta otra vez; en `retention.use-cases.spec.ts`, DR «Simulation counts bodies» (con `clearAgentLogs` entre los dobles que fallan si se los llama); en `services/api/test/privacy/sql-retention.repository.e2e-spec.ts`, DR «Chat purged with agent runs» con la pasada real de `whatsapp-channel` D12.
  - Pruebas que cambian: `services/api/src/privacy/application/use-cases/retention.use-cases.spec.ts` (el informe suma `agentLogsCleared`), `services/api/src/privacy/infrastructure/schedule/retention-sweeper.spec.ts` (la expresión regular de DR «Recorded pass» suma al final `, registros del agente vaciados \d+`), `services/api/src/privacy/infrastructure/cli/retention-command.spec.ts` si compara la línea completa, y `services/api/test/gate/retention-gate.e2e-spec.ts` si compara la línea o el informe completos. DR «Simulated pass», DR «Simulation with deletion turned on», DR «Recorded pass» y DR «Failed pass» (MODIFIED: suman los registros del agente) siguen pasando con el conteo nuevo.
  - Verifica: 1) `pnpm --dir services/api test src/privacy/`; 2) `pnpm --dir services/api test:e2e test/privacy/ test/gate/retention-gate.e2e-spec.ts`; 3) el cierre.
  - Depende de: 1.1, 1.2 y 4.5.

- [x] 6.6 [documentación] `ARCHITECTURE.md`: patrón del agente.
  - Archivos: modifica `services/api/ARCHITECTURE.md`.
  - Hace: sección «Patrón: agente de ventas (contexto `agent`)» con la corrida (D3), la privacidad (D4), las herramientas, el teléfono que pone el servidor y el pedido no encontrado (D5), el mecanismo del validador (D6), los límites y el gasto (D7), `forRoot` (D11), la retención (D14) y la tabla del Anexo B.
  - Verifica: 1) `pnpm --dir services/api lint`; 2) el cierre.
  - Depende de: 6.4 y 6.5.

## 7. Panel

- [x] 7.1 [admin] Estado del agente y motivos.
  - Archivos: modifica `apps/admin/src/lib/chats.ts`, `chats.test.ts`, `apps/admin/src/lib/proxy-paths.ts`, `proxy-paths.test.ts` y `apps/admin/src/components/ChatSimulator.tsx`; crea `apps/admin/src/components/AgentStatus.tsx` y `AgentStatus.test.tsx`.
  - Hace (D13). Usa `modern-web-guidance`. Al final corre `ux-check` sobre estos archivos (informe en `.ux/reports/sales-agent-admin.md`) y corrige los bloqueantes.
  - Pruebas: el texto de cada motivo nuevo, también «No encontró el pedido con este número» para `ORDER_NOT_FOUND`; el proxy acepta `agent/status` y no `agent/texts` (lo suma `admin-orders-crm`); SA «Status in the simulator»; con `cut`, el aviso del tope; sin respuesta de la API, «No se pudo leer el estado del agente» con «Reintentar».
  - Verifica: 1) `pnpm --dir apps/admin test src/lib/ src/components/AgentStatus.test.tsx`; 2) el informe sin bloqueantes; 3) el cierre.
  - Depende de: ninguna.

## 8. Cierre sin la clave

- [x] 8.1 [documentación] Avance en `openspec/ROADMAP.md`.
  - Archivos: modifica `openspec/ROADMAP.md`.
  - Hace: marca `sales-agent` como «Aplicado sin la medición con DeepSeek» en «Avance», con la fecha.
  - Verifica: 1) `openspec validate --all --strict`; 2) el cierre.
  - Depende de: 6.6 y 7.1.

- [x] 8.2 [documentación] Comprobación completa.
  - Archivos: ninguno.
  - Hace: `pnpm check:full` con la base levantada y `pnpm secrets:scan`.
  - Verifica: 1) los dos terminan sin errores; 2) `git status --short` vacío.
  - Depende de: 8.1.

## 9. Espera la clave de DeepSeek

Este grupo empieza solo cuando el desarrollador tiene una cuenta de DeepSeek con saldo y su clave (Pedidos externos de la hoja de ruta). La clave va solo en `services/api/.env`, nunca en un archivo versionado ni en un mensaje de commit. Cada corrida gasta; con los precios de pico, las 3 corridas de 40 casos cuestan centavos de dólar.

- [ ] 9.1 [shop] [documentación] `/privacidad` y la guía, antes de encender el modelo real.
  - Pendiente: `apps/shop/src/pages/privacidad.astro` todavía no nombra a DeepSeek (el texto nuevo de esta tarea no se escribió) y el punto 4 pide verlo publicado en la tienda en producción. Depende de la decisión de los socios sobre usar un proveedor fuera de Bolivia, de redactar ese texto, de la guía «Encender el agente» y del servidor.
  - Archivos: modifica `apps/shop/src/pages/privacidad.astro`, `apps/shop/src/pages/privacy.test.ts` y `docs/operacion.md`.
  - Hace: en «Quién lo ve», en lugar de «No vendemos tus datos ni los compartimos con nadie.»: «No vendemos tus datos. Para responder solo por WhatsApp usamos el servicio de inteligencia artificial de DeepSeek, una empresa fuera de Bolivia: recibe el texto de tus mensajes, sin tu WhatsApp ni tu nombre. Si escribes otros datos en el chat, como una dirección, también los recibe.» En `docs/operacion.md`, sección «Encender el agente»: sin ese texto publicado en la tienda en producción no se pone `AGENT_MODEL=deepseek`; cómo comprobarlo (abrir `/privacidad` y buscar «DeepSeek»), y cómo apagarlo (`AGENT_MODEL=off`). Usa `modern-web-guidance` y corre `ux-check` sobre la página.
  - Pruebas: SAP «Privacy page content» (la lista de `contentCases` cambia «No vendemos tus datos ni los compartimos con nadie» por «No vendemos tus datos» y suma «DeepSeek» y «sin tu WhatsApp ni tu nombre»); SAP «Footer link» sigue pasando.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/privacy.test.ts`; 2) `ux-check` sin bloqueantes; 3) el cierre (prefijo `feat(shop):`); 4) antes de 9.3, la tienda en producción ya muestra el texto.
  - Depende de: 8.2.

- [ ] 9.2 [infrastructure] Contrato del modelo contra DeepSeek.
  - Pendiente: espera la clave de DeepSeek. El archivo con el contrato contra DeepSeek existe con otro nombre: `services/api/test/agent/deepseek-adapter.e2e-spec.ts` (se salta sin clave). Falta correrlo con clave.
  - Archivos: crea `services/api/test/agent/deepseek-contract.e2e-spec.ts` (se salta sin clave).
  - Hace: corre `languageModelContract` contra `DeepSeekLanguageModel` real, salvo el caso de error, que no se puede provocar. Manda solo los textos fijos del contrato, sin datos del negocio.
  - Verifica: 1) con `DEEPSEEK_API_KEY` en `services/api/.env`, `pnpm --dir services/api test:e2e test/agent/deepseek-contract.e2e-spec.ts` pasa; 2) el cierre.
  - Depende de: 9.1.

- [ ] 9.3 [testing] Medición de la puerta.
  - Pendiente: espera la clave de DeepSeek. Faltan las 3 corridas (20 de 20 con argumentos válidos y percentil 95 de 10 s o menos).
  - Archivos: ninguno versionado (el informe queda en `services/api/reports/`).
  - Hace: 1) `pnpm docker:up`; 2) en `services/api/.env`, `AGENT_MODEL=deepseek` y la clave; 3) `pnpm --dir services/api agent:eval`, una sola vez (corre las 3 corridas seguidas); 4) abre el informe.
  - Pruebas: SE «Gate with DeepSeek»: 20 de 20 con argumentos válidos en cada corrida (punto 6 de la puerta) y percentil 95 de 10 s o menos en cada corrida (punto 7).
  - Verifica: 1) las dos cifras del informe; 2) si alguna falla, no se toca el validador ni los casos: se informa con el informe adjunto, y el siguiente paso es la pregunta abierta del modo estricto o cambiar de adaptador (Riesgos de la hoja de ruta, «DeepSeek Flash no alcanza»).
  - Depende de: 9.2.

- [ ] 9.4 [documentación] Resultado en el plan.
  - Pendiente: espera 9.3 (las cifras reales de DeepSeek).
  - Archivos: modifica `openspec/changes/sales-agent/design.md` (sección nueva «Medición con DeepSeek» con la fecha, el modelo que respondió, las tres cifras de cada corrida, el costo y la frase sobre los casos reales) y `openspec/ROADMAP.md` (`sales-agent` aplicado, con la fecha).
  - Verifica: 1) `openspec validate --all --strict`; 2) el cierre.
  - Depende de: 9.3.

## Workflow follow-up

- Archivar con `/opsx:archive sales-agent` solo después del grupo 9. `admin-orders-crm` puede aplicarse antes, con los grupos 1 a 8 de este change aplicados: no modifica sus specs.

## Cómo se cerró

El trabajo se hizo en carriles paralelos y se commiteó por partes, no por tarea. Por eso las líneas del «cierre de la tarea» que hablan de un commit por tarea no se cumplieron al pie de la letra; no se cambiaron. Las casillas se marcaron el 2026-12-15 contra los archivos y pruebas que existen y contra la prueba final de ese día.

- Resultados de esa prueba que tocan a este change: Validador del agente: la primera medida A CIEGAS, con 20 casos de otra persona, frenó 19 de 20 respuestas falsas y dejó pasar 19 de 20 correctas. Después de corregir dio 40 de 40 y 40 de 40, y esa segunda cifra ya no es a ciegas. No se probó con DeepSeek real (sin clave): faltan los 20 de 20 con argumentos válidos en 3 corridas y el percentil 95 de 10 s o menos.
- En general: verify:projects, secrets:scan, lint:all y build:all sin errores; pruebas unitarias de la tienda, el panel y la API: 603, 514 y 2.626, sin fallos; e2e de la API contra Postgres: 1.558 de 1.558 (1 se salta: el contrato contra DeepSeek, sin clave); `openspec validate --all --strict`: 34 de 34.
- No se comprobó: lectores de pantalla reales, teléfonos reales, WhatsApp real, Google real, DeepSeek real ni un servidor Linux.
- Corrida final del 2026-12-15: `pnpm check:full` terminó con salida 0 (unitarias 603 de la tienda, 514 del panel y 2.626 de la API; e2e de la API 1.558 pasan y 1 se salta por falta de clave de DeepSeek; navegador 166 del panel, con 2 saltos a propósito, y 57 de la tienda). La comprobación de `git status --short` limpio se cumple al commitear el árbol, que va enseguida.
