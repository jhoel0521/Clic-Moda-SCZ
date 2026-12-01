# Goldfish Review Report

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\roadmap-realignment\roadmap-draft.md` (`DetailedRange, lines 185-336`)

## Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-implementation-readiness` | completed |
| `egm-codebase-details` | completed |
| `egm-style` | completed |

Veredicto de preparación: NO LISTO. El plan tiene puertas de salida medibles, pero todavía no es un plan que alguien pueda ejecutar sin tomar decisiones de diseño por su cuenta.

Nota sobre la cobertura: el revisor de código comprobó `pnpm check`, `pnpm check:full`, la cola de stock, el outbox de eventos, `docs/database.dbml`, `robots.txt` y los flujos de Playwright. No comprobó `openspec list`, `openspec validate --all`, la skill `modern-web-guidance` ni el estado de `AGENTS.md`, `stock-movements-events` y `customer-accounts`. Esa parte quedó sin verificar. El revisor de preparación y el de estilo leyeron solo el rango pedido, sin los documentos de contexto.

## Prioritized Findings (Blockers -> Major -> Nits)

### Falta la lista de archivos por día - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** `189-336` (todos los días)
* **Discrepancy Description**: El estándar pide rutas exactas, marcadas como crear, modificar o borrar. El plan solo nombra `docker-compose.prod.yml`, `robots.txt`, `openspec/config.yaml`, `AGENTS.md`, `README.md` y `docs/database.dbml`. Todo lo demás son capacidades ("Puerto del canal", "Tablero de casos", "Portada en bento"). No dice en qué app va cada pieza (`services/api`, `apps/shop` o `apps/admin`) ni qué módulos, rutas o migraciones se crean.
* **Rationale & Recommendation**: Sin esa lista no se puede acotar lo que cada fase puede escribir. Añadir por día una tabla con ruta, acción y cambio concreto.

### Decisiones de diseño sin resolver - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** `208-215` (Día 1), `229-233` (Día 2), `252-254` (Día 3), `274-275` (Día 4), `292-294` (Día 5)
* **Discrepancy Description**: El plan deja al implementador estas decisiones:
  - Día 1: columnas de cliente, reserva y pedido; plazo de vencimiento; tabla de transiciones entre los seis estados; mecanismo que devuelve el par en 60 s o menos (job, cron o TTL); estrategia de concurrencia para que 49 de 50 reservas fallen; normalización del teléfono (+591); formato y almacenamiento del `ref`.
  - Día 2: firmas de los puertos de canal y de modelo; contrato de las herramientas del agente (nombres, argumentos, errores); esquema del registro de conversaciones; criterio de reanudación tras la pausa; regla con la que el validador detecta un "precio que no vino de una herramienta"; dónde viven los textos editables; clave de deduplicación para mensajes repetidos de Meta; manejo de fallos y tiempos agotados de Meta y DeepSeek.
  - Día 3: endpoint, formato, vigencia y uso único del código que valida la API, y su relación con el `ref`; almacenamiento del carrito y sincronización de precios; técnica del feed infinito con respaldo sin JavaScript.
  - Día 4: modelo de datos y flujo de la cola de respuestas por aprobar; criterio para decidir qué respuesta se aprueba y cuál sale directa; origen del `client_id` para enviar `purchase` desde el servidor, con reintentos y deduplicación.
  - Día 5: elección del proxy, de la herramienta de copias, su programa y retención, los chequeos de salud y el esquema de secretos.
* **Rationale & Recommendation**: Cada punto es una decisión que cambia lo que se construye. Resolverlas en el design de cada capacidad antes de arrancar el día, o convertirlas en tareas explícitas de diseño.

### Sin plan de pruebas implementable - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** `216-221`, `235-243`, `256-263`, `277-284`, `296-302`, `315-321`
* **Discrepancy Description**: Las puertas dan métricas, pero no casos de prueba con archivo, datos y aserción. Ejemplos:
  - La prueba de 50 reservas no define la herramienta de concurrencia.
  - "Una prueba de contrato por cada puerto nuevo" no dice cuáles son los puertos.
  - El percentil 95 de 10 s no tiene tamaño de muestra, carga ni entorno.
  - Los casos "20 de 20" de DeepSeek y las "20 respuestas sembradas" del validador no están listados.
  - La evaluación de 40 chats no tiene rúbrica, quién califica ni dónde vive el conjunto de datos.
  - Los flujos de Playwright (línea 284) no están enumerados.
* **Rationale & Recommendation**: Listar por día los casos (camino feliz y límite) con ruta y aserción esperada.

### Dependencias entre días y falta de criterio de recorte - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** `247-265` (Día 3), `267-284` (Día 4), todo el calendario
* **Discrepancy Description**:
  - "Pedir por WhatsApp" con código validado por la API (línea 253) depende del pedido del Día 1 y del canal del Día 2, pero no lo declara.
  - Lighthouse y "10 de 10 productos de muestra" (líneas 258-262) se miden el mismo día en que llega el inventario real (línea 265), y no se dice con qué datos se mide.
  - Cada día carga con un bloque grande (canal, agente, tienda nueva, panel) sin punto de corte ni lista de lo que se recorta si un día no termina. Los riesgos cubren planes B para proveedores, no recortes de alcance.
* **Rationale & Recommendation**: Declarar precondiciones por día, fijar datos de muestra para las pruebas y añadir por día qué se recorta primero.

### La cola de stock "que ya existe" no cubre reservas - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `212` y puerta `218-219`
* **Discrepancy Description**: La cola existe (`StockCommandProcessor`, sondeo de 200 ms, una transacción por comando, `SKIP LOCKED`). `StockLevel` tiene `reserved` y `available = onHand - reserved`. Pero `StockPolicy.decide` (`services/api/src/inventory/domain/stock-policy.ts`) solo maneja `RECEIVE`, `WITHDRAW` y `ADJUST`. Ningún comando mueve `reserved`, y no hay operación de reservar, liberar ni vencer, ni temporizador ni barrido. `ARCHITECTURE.md` §12 recomienda reutilizar el patrón, pero no es una capacidad existente.
* **Rationale & Recommendation**: Reformular a "el patrón de cola existe; hay que añadir reserva, liberación y vencimiento". Indicar los tipos de comando o `RejectReason` nuevos, el barrido de vencimiento y cómo se relaciona `reserved` con `WITHDRAW`. De esto depende la puerta de 60 s.

### Alcance ambiguo en varias entregas - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-style`
* **Affected Scope:** `251-254`, `272-273`, `313`, `284`
* **Discrepancy Description**: Faltan definiciones de:
  - qué cuenta como "novedad" y cuántas categorías muestra la portada;
  - qué esquemas de schema.org y qué etiquetas para compartir se generan;
  - motivos, responsable y cálculo del tiempo de espera del tablero;
  - pantalla y filtros del historial de clientes;
  - "cupones por Live", "servidor MCP de solo lectura" y "solicitudes de listado".
  Además, "bento", "masonry", "validador" y "ux-check" se usan sin definición.
* **Rationale & Recommendation**: Definir cada término en una frase o enlazar a su spec. Las tareas menores de la línea 313 pueden pasar a un change aparte.

### Migración y convivencia con lo existente sin tratar - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** `207-215`, `267-275`
* **Discrepancy Description**: El Día 1 añade tablas y estados sobre el inventario y los eventos recién archivados. No dice cómo se migra ni se revierte, si la cola de stock se modifica o solo se consume, ni cómo conviven los eventos de dominio y las entregas por suscriptor con las reservas.
* **Rationale & Recommendation**: Añadir una nota de migración y reversión por cada cambio de esquema.

### Dependencias y herramientas sin elegir - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** `229-243`, `252-263`, `292-302`
* **Discrepancy Description**: No se elige la librería de firma de webhooks, el cliente de DeepSeek, la herramienta de Lighthouse y de resultados enriquecidos, la solución de masonry, ni la herramienta de copias y el proxy.
* **Rationale & Recommendation**: Registrar cada elección como decisión, con motivo breve.

### Puertas de salida con medida incompleta o ambigua - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-style`
* **Affected Scope:** `237-243`, `258`, `262`, `299-301`
* **Discrepancy Description**:
  - La línea 242 depende de acceso a Meta, que es un pedido externo.
  - Sin tamaño de muestra en "100 % de los webhooks", "20 de 20" y el p95.
  - La restauración de 30 min no fija el tamaño de datos.
  - La línea 301 ("sin ningún servicio de pago") puede entenderse como sin servicios de pago por uso o sin pasarela de pago, que está fuera de alcance. También se solapa con el ensayo completo de la línea 300, y no queda claro cuál es la puerta.
  - La línea 258 ("rendimiento 90, accesibilidad 95 y SEO 95 o más") puede leerse con "o más" solo sobre SEO.
  - La línea 300 ("sin pasos manuales fuera del flujo") no se puede verificar tal cual.
* **Rationale & Recommendation**: Fijar muestra, datos de referencia y redacción exacta en cada puerta. Dejar explícito cuál de las dos pruebas de la línea 300 y 301 es la puerta.

### Día 0 no es ejecutable tal cual - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** `191-203`
* **Discrepancy Description**: No se listan las 13 specs que necesitan propósito. No se dice qué cambia en `README.md`, `docs/database.dbml` ni `AGENTS.md`. No hay comandos para mover `customer-accounts` a `parked/customer-accounts`, que hoy está sin seguimiento en `main`. No se indican los artefactos de las propuestas `orders-reservations` y `whatsapp-channel`. La puerta "0 changes viejos abiertos" choca con que `roadmap-realignment` y los dos nuevos quedan abiertos, y "viejo" no está definido.
* **Rationale & Recommendation**: Listar specs y cambios por archivo, dar los comandos, y definir "viejo" en la puerta.

### Cifra de la evaluación de chats inconsistente - Severity: Major
* **Reviewer Lens:** `egm-style`, `egm-implementation-readiness`
* **Affected Scope:** `223`, `281`, `283`, `330`
* **Discrepancy Description**: A los socios se les piden "de 20 a 40" chats, y la puerta del Día 4 exige "40 o más". Con 20 chats la puerta no se puede cumplir y el plan no dice qué pasa entonces. Además, "0 precios o stock inventados" sobre 40 chats mide la muestra, no la tasa real.
* **Rationale & Recommendation**: Fijar un mínimo único en los tres sitios, y aclarar que la puerta mide la muestra.

### "Respuesta correcta" no está definida y no se dice qué puertas bloquean - Severity: Major
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `280-281`, `318`
* **Discrepancy Description**: El Día 4 mide "90 % de respuestas correctas" y la semana piloto mide "90 % aprobadas sin editar": dos medidas con el mismo umbral. Solo la línea 280 dice "Es bloqueante", y no se aclara si el resto de las puertas lo son.
* **Rationale & Recommendation**: Definir "correcta" en una frase o usar una sola métrica, y declarar qué puertas bloquean.

### La puerta de copiloto no dice qué mide - Severity: Major
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `317`
* **Discrepancy Description**: En modo copiloto una persona aprueba cada respuesta. No se dice si "0 precios o stock inventados" cuenta los borradores del agente o solo los mensajes enviados. Si cuenta los enviados, la puerta no prueba al agente.
* **Rationale & Recommendation**: Nombrar el objeto medido (borradores del agente antes de aprobar).

### La tabla de pedidos externos no coincide con las secciones de cada día - Severity: Nit
* **Reviewer Lens:** `synthesizer` (lectura directa del rango)
* **Affected Scope:** `205`, `223`, `328-329`, `335`
* **Discrepancy Description**:
  - El Día 1 (línea 223) pide una app de Meta con número de prueba. La tabla (línea 329) pide acceso a Meta y método de pago en Meta, que el Día 1 no menciona.
  - El Día 0 (línea 205) pide DeepSeek con saldo, y la tabla (línea 328) añade la clave.
  - La fila del 7 dic (línea 335) no tiene su línea en "Vence hoy" de la semana piloto.
* **Rationale & Recommendation**: Alinear las dos fuentes. Las fechas y los días de la semana son consistentes.

### El `robots.txt` ya existe - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `294`
* **Discrepancy Description**: Existe `apps/shop/src/pages/robots.txt.ts`. `buildRobots` en `apps/shop/src/lib/sitemap.ts` (línea 21) emite solo `User-agent: *`, `Allow: /` y `Sitemap`. Es una modificación, no una creación.
* **Rationale & Recommendation**: Decir "ampliar el robots.txt existente".

### GA4 es trabajo nuevo - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `254`, `263`
* **Discrepancy Description**: La tienda no tiene `gtag`, `dataLayer` ni eventos de GA4. El plan no afirma lo contrario.
* **Rationale & Recommendation**: Tenerlo en cuenta al estimar el Día 3.

### `ux-check` no es un comando de `pnpm` - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `261`
* **Discrepancy Description**: No hay un script `ux-check` en `package.json`. Existe como skill, con informes en `.ux/reports/`.
* **Rationale & Recommendation**: Indicar cómo se ejecuta.

### Los changes de las capacidades de los días 3 a 5 no se proponen en el Día 0 - Severity: Nit
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** `197`, `247`, `267`, `288`
* **Discrepancy Description**: Solo se proponen `orders-reservations` y `whatsapp-channel`. `shop-storefront-v2`, `growth-seo-analytics`, `admin-orders-crm` y `production-deploy` no tienen quién ni cuándo los redacte.
* **Rationale & Recommendation**: Fijar cuándo se proponen.

### Calendario en un solo lugar - Severity: Nit
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** `187`, `306`, `315`
* **Discrepancy Description**: La semana piloto va del 7 al 13 y el lanzamiento es el lunes 14. No hay inconsistencia, pero las fechas están repartidas.
* **Rationale & Recommendation**: Confirmarlas en un solo punto.

### Etiquetas de sección y vocabulario - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `191`, `308`, `313`
* **Discrepancy Description**: "Se hace" y "Se construye" se alternan sin criterio visible. "Cosas pequeñas", "solicitudes de listado" y "servidor MCP" son vagos o jerga.
* **Rationale & Recommendation**: Reservar "Se hace" para tareas que no son código y decirlo. Cambiar "Cosas pequeñas" por "Tareas menores" y nombrar a Google, Anthropic y OpenAI donde se pide el listado.

### Columna "Bloquea" y cifra sin fuente - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `329`, `336`
* **Discrepancy Description**: En la línea 336 la columna "Bloquea" dice "Nada; no tienen fecha garantizada", que mezcla una negación con una explicación. La línea 329 cita "los primeros 1.000 al mes" sin fuente en este documento.
* **Rationale & Recommendation**: Poner "Ninguna entrega" y mover la nota a la columna "Pedido". Citar la fuente de la cifra o quitarla.

## Resumen por severidad

| Severidad | Cantidad |
| --- | --- |
| Blocker | 4 |
| Major | 10 |
| Nit | 7 |

## Afirmaciones sobre código existente confirmadas

`pnpm check` (incluye `secrets:scan`) y `pnpm check:full` (suma `test:e2e` y `test:flows`) existen. También existen el outbox de eventos en `services/api/src/shared/infrastructure/events/event-outbox.ts` y `docs/database.dbml`.
