# Goldfish Review Report

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\roadmap-realignment\roadmap-draft.md` (líneas 319-483, "Plan de implementación por bloques", "Después de la reunión" y "Pedidos externos")

Criterio común: el roadmap manda los archivos y los casos de prueba a cada change de OpenSpec (líneas 18-24), así que no se les pide detalle por archivo. Se juzga si cada bloque dice qué necesita antes, qué construye y una puerta que se pueda medir con lo que existe en ese bloque.

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-implementation-readiness` | completed | agents/implementation_readiness.md, implementation-readiness-standard.md, roadmap-draft.md (completo), proposal.md, design.md, tasks.md, openspec/config.yaml, services/api/ARCHITECTURE.md, docs/prototipo/auditoria.md, README.md, openspec/ROADMAP.md. Código: services/api/src/inventory/domain/stock-policy.ts y búsquedas en services/api/src y en los package.json. No leyó la carpeta `review/` (no estaba en el contexto). |
| `egm-codebase-details` | completed | agents/codebase_details.md, implementation-readiness-standard.md, roadmap-draft.md (completo), los 8 archivos de contexto, media-lifecycle.ts, apps/shop/src/lib/ref.ts, Pagination.astro, seed-catalog.ts (primeras 60 líneas) y búsquedas en inventory, catalog, apps/shop/src, apps/admin/src/pages, apps/admin/e2e, openspec/specs, AGENTS.md y package.json. Solo contó las menciones de "next" en AGENTS.md, sin leerlo entero. |
| `egm-style` | completed | agents/style.md, roadmap-draft.md (completo), los 8 archivos de contexto. Búsquedas: package.json raíz (scripts `check` y `check:full`) y `lighthouse\|lhci` en todos los package.json. No leyó `review/`. |

Los tres leyeron el objetivo completo y todo el contexto pedido. Ningún hallazgo depende de un archivo que su revisor no leyera, así que no hay hallazgos de confianza baja. Tres revisores corrieron una vez cada uno, sin duplicados.

Resumen de severidades: **4 Blockers, 9 Majors, 12 Nits** (25 en total, ya sin duplicados).

Nota de calibración: `egm-codebase-details` no encontró afirmaciones falsas sobre código existente y no marcó Blockers. Lo que existe hoy coincide con lo que dice el documento: la columna `reserved`, `StockPolicy` con `BELOW_RESERVED`, la cookie `ref`, la paginación por enlaces, los roles del panel y los scripts `pnpm`. Los Blockers de abajo vienen de `egm-implementation-readiness`. Dos de ellos (1 y 2) los confirmaron también los otros dos revisores, aunque como Major.

## Prioritized Findings (Blockers -> Major -> Nits)

### 1. El bloque 3 depende del simulador del bloque 2 y no lo declara - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** L391, L396, L402; simulador en L368
* **Discrepancy Description**: La precondición del bloque 3 es solo "bloque 1 cerrado". Pero su salida dice "en la demo abre el simulador" y su puerta mide el flujo "carrito, código y mensaje". El simulador de chat lo construye el bloque 2. Hoy no existe: `apps/admin/src/pages/` no tiene ninguna pantalla de chat, y `apps/shop/src/lib/whatsapp.ts:3` solo arma un enlace `wa.me`. Con el orden 3 en paralelo al 2, el bloque 3 puede quedar sin nada a lo que abrir. La pantalla del simulador tampoco figura en lo que construye ningún bloque del panel (el bloque 4, L412-418, no la menciona).
* **Rationale & Recommendation**: Poner "bloque 2 cerrado, al menos el simulador" como precondición del bloque 3. La otra opción es medir el bloque 3 con `wa.me` y verificar el simulador en el bloque 5. Dejar escrito en el bloque 2 que el simulador trae su pantalla en el panel y con qué estándar de interfaz se revisa (L179).

### 2. La puerta del bloque 3 (Lighthouse, LCP, CLS) no se puede medir con lo que existe - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** L391, L393-398, L403-404
* **Discrepancy Description**: La puerta exige Lighthouse móvil (rendimiento 90, accesibilidad 95, SEO 95), LCP de 2,5 s o menos y CLS de 0,1 o menos con 4G simulada. Ningún `package.json`, script ni carpeta `e2e/` tiene Lighthouse ni Lighthouse CI (`lhci`). Playwright está solo en `apps/admin/package.json:35`, y `apps/shop` solo tiene `vitest`. En `e2e/load/` hay k6, pero es de carga de API. El bloque no dice quién instala la herramienta, con qué perfil (dispositivo, estrangulación, número de corridas, mediana o peor caso) ni sobre qué páginas. "Catálogo de semilla" (L391) es `pnpm db:seed:catalog`, que no siembra fotos. Las fotos entran con `db:seed:photos` desde una carpeta externa, y el LCP depende de ellas. Además, "rendimiento 90" (L403) omite "o más" y los otros dos umbrales sí lo llevan.
* **Rationale & Recommendation**: Añadir a "Antes de empezar" una precondición del tipo "herramienta de medición elegida y corriendo en vacío contra la tienda actual, con su línea base". Declarar el perfil, las páginas medidas y con qué fotos. Sin línea base no se sabe si el 90 es alcanzable ni si el bloque cierra por mérito propio.

### 3. La puerta del bloque 4 contradice la regla de cierre de los bloques - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-style`
* **Affected Scope:** L21, L429, L432-433
* **Discrepancy Description**: La regla dice que un bloque se cierra "cuando pasa su puerta de salida" (L21). La última viñeta del bloque 4 (la evaluación: 0 inventados y 90 % o más) dice "Bloquea el modo autónomo, no la demo" (L429). No queda claro si el bloque 4 está cerrado cuando esa evaluación falla. El bloque 5 exige "bloques 1 a 4 cerrados" (L433), así que las dos lecturas llevan a caminos distintos. Además, L420 admite medir con casos sembrados mientras L429 pide "chats retenidos".
* **Rationale & Recommendation**: Sacar el ítem de la lista de la puerta y ponerlo como puerta separada del piloto o del modo autónomo. O escribir en la regla general (L21) que un criterio marcado "no bloquea la demo" no impide cerrar el bloque. Decir qué se mide cuando no hay chats reales.

### 4. "Reservar" sobre una cola asíncrona: falta decidir qué ve quien llama - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** L347, L355-357, herramienta del agente en L371
* **Discrepancy Description**: `POST /inventory/commands` responde 202 y un procesador sondea cada `STOCK_QUEUE_POLL_MS` (200 ms por defecto, `services/api/.env.example:44`). El cliente consulta el estado después (`services/api/ARCHITECTURE.md`, sección 12, L164). La herramienta "apartar par" del agente y el flujo de la tienda necesitan un resultado inmediato, aceptada o rechazada. El plan no dice si el caso de uso espera el estado final, si hay un camino síncrono ni qué ve la clienta mientras tanto. Tampoco dice si la prueba de "50 simultáneas: 1 aceptada, 49 rechazadas" va por HTTP o por el caso de uso. Hoy `StockPolicy.decide` (`services/api/src/inventory/domain/stock-policy.ts`) solo conoce RECEIVE, WITHDRAW y ADJUST, y solo ADJUST consulta `reserved` (L21).
* **Rationale & Recommendation**: Es una decisión de diseño que cambia el contrato de la API y el de la herramienta del agente. Debe quedar escrita en el bloque 1 antes de empezar: si reservar es síncrono de cara al llamador y cómo se mide la prueba de concurrencia.

### 5. El "código de un solo uso" no define cuándo se consume - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** L349, L357, L371
* **Discrepancy Description**: El agente lee el pedido con "leer pedido por código" y con "resumen del pedido". No se dice si el código se consume al leerlo o al apartar. Si es al leer, el agente no puede releer en el mismo chat. Si es al apartar, la puerta "usado por segunda vez se rechaza" no dice qué operación cuenta como uso.
* **Rationale & Recommendation**: Definir el momento del consumo, qué pasa con una lectura repetida del mismo chat y los estados del código (emitido, leído, consumido, vencido).

### 6. Reglas de reservas prometidas que la puerta del bloque 1 no mide - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** L348-359, contra L90-95; bloque 4 en L412-418
* **Discrepancy Description**: No aparecen en la puerta la congelación del vencimiento con tope de 24 h, el pago sobre una reserva vencida (vuelve a apartar si el par sigue libre, abre un caso si no) ni las transiciones entre los cuatro estados del pedido. La transición de apartado a pago confirmado, central en la demo mínima (L42), se trata como función de panel en el bloque 4. La API de pedidos con esos estados se construye en el bloque 1 sin los comandos que la usan, y la puerta no prueba esa transición ni su efecto sobre `reserved`.
* **Rationale & Recommendation**: Añadir una línea de puerta por cada regla. O declarar que se prueban en el bloque 4 y sacarlas de lo que construye el bloque 1.

### 7. El barrido de reservas: periodo sin fijar y el barrido existente no sirve de modelo - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`, `egm-implementation-readiness`
* **Affected Scope:** L94, L347, L355-356
* **Discrepancy Description**: La puerta "una reserva vencida devuelve el par en 60 s o menos" no fija el periodo del barrido. El barrido existente (`services/api/src/media/infrastructure/lifecycle/media-lifecycle.ts`) usa `setInterval` de 24 h (`DAY_MS`) y se omite cuando `NODE_ENV === 'test'` (líneas 34-37). Para la puerta hace falta un ciclo de segundos que corra en las pruebas e2e. El patrón que sí sirve es `StockCommandProcessor` (sondeo con `STOCK_QUEUE_POLL_MS`, apagable con `STOCK_QUEUE_WORKER=off`; `ARCHITECTURE.md` §12). Si el periodo es de 60 s o más, el criterio no se cumple por construcción.
* **Rationale & Recommendation**: Citar `StockCommandProcessor` como base, fijar el periodo (por ejemplo 10 s) y decir que el barrido corre en las pruebas o que se mide con un reloj controlado.

### 8. Bloque 2: el adaptador real de Meta se entrega sin prueba de contrato - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** L176, L368-374, L380, L387
* **Discrepancy Description**: La regla transversal (L176) exige que la misma prueba de contrato corra contra los dos adaptadores. La puerta (L380) corre solo contra el simulador y L387 deja la prueba con Meta como opcional y fuera de la puerta. El bloque entrega el adaptador de Cloud API de Meta sin medirlo.
* **Rationale & Recommendation**: Declarar que el adaptador real se entrega con la prueba de firma y de idempotencia contra un emisor local, y que la prueba con el número de prueba de Meta es opcional. O mover "Cloud API de Meta" de lo construido al piloto.

### 9. Puertas del bloque 2 que dependen de un modelo aleatorio y una precondición que choca con los pedidos externos - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-style`
* **Affected Scope:** L364, L382-383, L475-476, L245
* **Discrepancy Description**: "DeepSeek Flash llama a las herramientas con argumentos válidos en 20 de 20" y "percentil 95 de 10 s o menos" no dicen si se miden con el modelo real o con el guionado, cuántas corridas hay ni cuántas fallas se toleran. Si DeepSeek no pasa, L245 dice "se cambia el adaptador" sin nombrar otro modelo ni decir cómo cierra el bloque. La precondición (L364) pide "cuenta de DeepSeek con saldo", pero L475-476 dicen que sin cuenta se usa solo el modelo guionado. Una de las dos frases está mal.
* **Rationale & Recommendation**: Indicar con qué modelo se mide cada criterio, el número de corridas y la tolerancia. Escribir en L364 "cuenta con saldo, o decisión explícita de cerrar con el modelo guionado" y qué puertas (L382, L383) quedan sin medir en ese caso.

### 10. "Un mensaje humano pausa al agente en 5 s": no hay vía para que escriba la persona - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** L384, L414-417
* **Discrepancy Description**: La pantalla de respuesta y el tablero llegan en el bloque 4. En el bloque 2 la vía solo existe si el simulador deja escribir como persona, y el plan no lo dice. En la opción A (coexistencia) los mensajes de la persona vienen de la app del celular y no se define cómo llegan a la API.
* **Rationale & Recommendation**: Decir en el bloque 2 que el simulador permite escribir como persona. Dejar la captación desde la app del celular para la decisión de la reunión.

### 11. Evaluación del agente: muestra pequeña y quien califica no está en la puerta - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-style`
* **Affected Scope:** L237, L410, L420, L429
* **Discrepancy Description**: Con 20 chats, un tercio para ajustar y el resto retenido, quedan unos 13 a 14 casos. "90 % o más" permite apenas un error y "0 inventados" tiene poca potencia estadística. La cifra de 90 % parece más firme de lo que es. La pauta de "correcta" (L237) la aplica el mismo desarrollador, y la revisión de una muestra de 10 por otra persona no figura en la puerta.
* **Rationale & Recommendation**: Escribir el denominador esperado, o decir que por debajo de 30 casos la cifra es indicativa. Nombrar quién califica e incluir la muestra de 10 como parte del criterio.

### 12. El bloque 5 construye algo sin change propio - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** L22, L233, L431-444
* **Discrepancy Description**: L22 dice que ningún bloque empieza sin su change propuesto, pero L233 marca el arranque local "sin change". Ya existen `pnpm docker:up`, `db:migrate` y `pnpm dev` (README L38-42). No existe la selección de adaptador por configuración (el proposal la difiere a `whatsapp-channel`), ni nada que incluya el simulador, el modelo guionado o la siembra de la demo. "Datos de la demo", incluidos los 20 casos y el inventario de prueba, no tienen dueño.
* **Rationale & Recommendation**: Nombrar un change propio para el bloque 5. O dejarlo solo como ensayo y datos, y mover el arranque a `whatsapp-channel` o `sales-agent`. Corregir L233.

### 13. El bloque 5 permite recortar el bloque 4 y la lista de recorte no cuadra - Severity: Major
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** L35-44, L46-55, L53, L416-418, L433
* **Discrepancy Description**: L433 dice "cerrados, o recortados según el orden de recorte". La demo mínima (L35-44) exige el tablero del bloque 4, que no se recorta. L418 junta como recortables "clientes con historial y edición de los textos", que el orden de recorte (L46-55) separa en los puntos 2 y 3. La cola de aprobación del modo copiloto (L53, punto 4) no está marcada como recortable en el bloque 4 (L416), aunque L417-418 sugieren que es obligatoria.
* **Rationale & Recommendation**: Reescribir L433 como "bloques 1 a 4 cerrados; solo se recortan los ítems del Orden de recorte". Quitar la lista repetida en los bloques y remitir al orden de recorte, alineando los puntos 2 a 4.

### 14. Bloque 0: sin "Antes de empezar" y una puerta más débil que la de su change - Severity: Nit
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** L321, L323-338
* **Discrepancy Description**: Es el único bloque sin "Antes de empezar", aunque L321 dice que todos lo tienen. Su puerta (`openspec list`, `openspec validate --all`, `pnpm check`; todos existen) coincide con la tarea 5.1 de `tasks.md`. Pero no comprueba entregas del bloque (L329-330): la rama `parked/customer-accounts` publicada, `docs/database.dbml`, los 13 propósitos de specs ni la skill. Esas comprobaciones solo están en `tasks.md` (1.2, 2.2, 2.3, 3.3 a 3.5, 4.1).
* **Rationale & Recommendation**: Añadir "el conjunto de tablas de `docs/database.dbml` coincide con las migraciones" y "`pnpm skills:check` pasa", y la rama publicada. O corregir L321 a "los bloques 1 a 4 dicen...". Los bloques 0 y 5 usan "Se hace" en vez de "Se construye".

### 15. "Textos del negocio en un archivo de semilla" no existe y ningún bloque lo crea - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`, `egm-style`
* **Affected Scope:** L364, L418, L475-476
* **Discrepancy Description**: Figura como precondición del bloque 2, pero en el repositorio no hay tal archivo. La edición en el panel es opcional y recortable. Quién escribe los textos genéricos y en qué change tampoco se dice. Además, es un pedido externo ya listado en L475-476.
* **Rationale & Recommendation**: Nombrar el change que crea el archivo y quién escribe los textos. No repetir el pedido en la precondición.

### 16. Cliente "creado con su primer mensaje" antes de que exista el canal - Severity: Nit
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** L346
* **Discrepancy Description**: El canal llega en el bloque 2, así que en el bloque 1 el caso de uso no tiene quién lo invoque.
* **Rationale & Recommendation**: Decir que en el bloque 1 se prueba por el caso de uso y que el canal lo conecta en el bloque 2.

### 17. El código del carrito es un endpoint público de escritura sin límites - Severity: Nit
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** L349
* **Discrepancy Description**: No hay límite de uso por IP o navegador, ni tamaño máximo del carrito, ni longitud ni alfabeto del código. Es un punto de abuso.
* **Rationale & Recommendation**: Añadir una línea con el límite y el tamaño máximo.

### 18. Piloto: duración, tope y medición poco claros - Severity: Nit
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-style`
* **Affected Scope:** L450, L459-462, L481-483
* **Discrepancy Description**: El piloto dura 7 días, pero la puerta pide 30 conversaciones y 5 pedidos para un negocio de menos de 5 mil Bs al mes, y es poco probable llegar a 5 pedidos en 7 días. "Si no se alcanzan, el piloto se extiende" (L460) no pone tope ni dice quién decide cuándo cortar. "0 pares vendidos dos veces" (L462) no dice cómo se mide en 7 días, y "0 borradores..." no tiene denominador. La precondición no menciona servidor, dominio ni HTTPS, que sí están en los pedidos externos (L481-483). "Instalación en 15 min" y "restauración en 30 min" se miden con `production-deploy`, que aún no existe (aceptable por ser posterior).
* **Rationale & Recommendation**: Fijar un tope de extensión y quién decide, cómo se mide cada cero y los pedidos de servidor y dominio como precondición.

### 19. "Número de prueba de Meta" no está en el glosario - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** L387, L260-261, glosario L302-317
* **Discrepancy Description**: Aparece como opcional en el bloque 2 y como punto 5 del recorte. Un lector nuevo no sabe qué es.
* **Rationale & Recommendation**: Definirlo en el glosario o quitarlo.

### 20. Frases de flujo y redacción de precondiciones - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** L338, L342, L364, L391, L410, L433
* **Discrepancy Description**: "Al cerrar el bloque se propone `orders-reservations`" (L338) se lee como parte de la puerta y repite lo que dice L342 ("el change propuesto"). Las precondiciones usan "cerrado", "propuesto" y "cerrados, o recortados" con matices distintos, y L364 junta cuatro condiciones con punto y coma.
* **Rationale & Recommendation**: Quitar L338. Usar una lista y un único término para "cerrado".

### 21. Puerta final del bloque 5 con términos subjetivos - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** L437, L443-444
* **Discrepancy Description**: "Sin pasos manuales fuera del flujo" no define "flujo", y el arranque local de L437 ya es un paso. "Sin ningún servicio de pago" es ambiguo, porque DeepSeek tiene saldo (L364, L475) y no queda claro si el ensayo lo usa. `pnpm check:full` existe (`package.json:50`: `pnpm check && pnpm test:e2e && pnpm test:flows`) y exige `pnpm docker:up`, pero la puerta no lo declara.
* **Rationale & Recommendation**: Escribir "sin llamar a DeepSeek, Meta ni a otro proveedor de pago" y "con Docker levantado".

### 22. "Única segura" en la opción B sin respaldo - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** L480-481, L204
* **Discrepancy Description**: "Se presenta la opción B como la única segura" no tiene respaldo. L204 dice que B tiene "pendiente: comprar un chip que no esté registrado", así que tampoco está garantizada.
* **Rationale & Recommendation**: Cambiar a "la única que no depende de la respuesta del proveedor".

### 23. "Etiquetas para compartir en las páginas nuevas" no nombra ninguna página nueva - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** L397
* **Discrepancy Description**: El único elemento nuevo del bloque 3 es el carrito, y no se dice si es página o panel. `SeoHead.astro` ya cubre catálogo y producto.
* **Rationale & Recommendation**: Nombrar la página o quitar la frase.

### 24. Referencias cruzadas de recorte en el bloque 3 - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** L398
* **Discrepancy Description**: "Es lo primero que se recorta" repite el Orden de recorte (L46-55) y puede quedar desalineado con él.
* **Rationale & Recommendation**: Remitir al Orden de recorte en lugar de repetirlo.

### 25. Piloto y después de la reunión: lo que está bien - Severity: Nit (sin acción)
* **Reviewer Lens:** `egm-style`, `egm-implementation-readiness`
* **Affected Scope:** L446-469, L475-483
* **Discrepancy Description**: "Se ordena con los datos del piloto y no tiene fecha" (L469), la separación entre qué se construye y la puerta, el orden 0, 1, 2, 4, 5 con el 3 paralelo a 2, y los pedidos externos con su plan B funcionan como están. No hay hipérbole ni relleno en 319-483.
* **Rationale & Recommendation**: Conservar tal cual.
