# Goldfish Review Report

**Target:** `openspec/changes/customer-accounts/tasks.md` (archivo entero, 668 líneas)

Etapa 9, listo para construir. Pregunta: ¿cada tarea se puede ejecutar sola y en orden? Archivos que no existen, dependencias sin declarar, pruebas que no pueden correr, verificaciones que fallarían, tareas demasiado grandes.

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-implementation-readiness` | completed | Enteros: persona, estándar, `tasks.md`, `vitest.config.e2e.ts`, `@nestjs/authentication/dist/testing/index.d.ts`. En parte (búsquedas): `package.json` raíz y de la API, `web-order-flow/design.md` y `tasks.md`, `design.md`, `typeorm-orders.repository.ts`, `public-catalog.use-cases.spec.ts`, existencia de archivos en `test`, `catalog`, `orders`, `apps/admin`, `apps/shop`. No leídos: `contexto_revisores.md`, `config.yaml`, `ROADMAP.md`, `AGENTS.md`, `ARCHITECTURE.md`, `proposal.md`, specs, `.ux/`. No verificó que los escenarios citados existan ni que cada Dn diga lo que la tarea afirma. |
| `egm-codebase-details` | completed | Enteros: persona, estándar, `tasks.md`, `throttling.module.ts`, `authentication.options.ts`, `list-public-catalog.use-case.ts`, `test/inventory/legacy-migrations.ts`, `test/support/db.ts`, `test/support/test-db.ts`, `tsconfig.json`, `apps/shop/src/test/api-stub.ts`, `robots.txt.ts`, interfaces de almacén y `testing/index.d.ts` del paquete. En parte: `dbml.e2e-spec.ts`, `identity.module.ts`, `playwright.config.ts`, `start-api.mjs`, `web-order-flow/tasks.md`, y por búsqueda muchos archivos de la API, tienda, panel y paquete. No leídos: `design.md` (solo búsquedas), `proposal.md`, specs, `contexto_revisores.md`, `config.yaml`, `ROADMAP.md`, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/standard`, design y specs de `web-order-flow`. |
| `egm-style` | completed | Enteros: `tasks.md`, `design.md`, persona. No leídos: contexto, `proposal.md`, specs, `config.yaml`, `ROADMAP.md`, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, código, `web-order-flow`, el paquete. |

Los tres coinciden en que las dependencias entre tareas no tienen ciclos ni saltos hacia adelante (salvo el caso de 5.4). `egm-codebase-details` comprobó que casi todas las rutas, comandos, ayudas de prueba y piezas del paquete existen tal como se citan.

## Prioritized Findings (Blockers -> Major -> Nits)

### Tarea 1.3: «la entidad ORM de `orders`» no existe - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness` (B1), `egm-codebase-details` (B3), `egm-style` (Nit 10)
* **Affected Scope:** `tasks.md` línea 58 (1.3)
* **Discrepancy Description**: `orders` no tiene `@Entity` ni `*.orm-entity.ts`; su persistencia es SQL a mano en `order.rows.ts` (`ORDER_COLUMNS`, `OrderRow`) y `typeorm-orders.repository.ts`. Quien ejecute no sabe si tocar `ORDER_COLUMNS`, `OrderRow`, ambos o nada, y la regla de la línea 35 lo obliga a parar.
* **Rationale & Recommendation**: borrar la mención y dejar solo migración y dbml («no se toca código de `orders` aquí»), o nombrar el archivo y el cambio exactos.

### Tarea 6.1: el fake y el contrato de `PublicCatalogReader` no existen - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness` (B2, M3), `egm-codebase-details` (B1), `egm-style` (Nit 10)
* **Affected Scope:** `tasks.md` líneas 290-299 (6.1)
* **Discrepancy Description**: `services/api/src/catalog/testing/` no tiene fake ni contrato del lector, y `test/catalog` no lo menciona. Solo existe `StubReader` dentro de `public-catalog.use-cases.spec.ts` (línea 40). «La e2e del contrato del lector» tampoco existe. La lista de archivos es un `grep`, no rutas.
* **Rationale & Recommendation**: partir 6.1 en dos: una crea `in-memory-public-catalog.reader.ts`, `public-catalog.reader.contract.ts`, su spec y `test/catalog/sql-public-catalog.reader.e2e-spec.ts`, y pasa `StubReader` al fake; la otra suma los dos métodos y el SQL. Rutas exactas en «Archivos» y «Verifica».

### `stubApi` de la tienda no responde a las rutas de cuenta y ninguna tarea lo amplía - Severity: Blocker
* **Reviewer Lens:** `egm-codebase-details` (B2)
* **Affected Scope:** `tasks.md` 10.2, 10.3, 10.6, 10.9 (líneas 518, 528, 559, 579); `apps/shop/src/test/api-stub.ts`
* **Discrepancy Description**: `api-stub.ts` responde solo por `pathname` a `/store-settings` y `/public/catalog*`; el resto da 404. `web-order-flow` (su tarea en la línea 264) lo amplía para reglas y pedidos con registro de peticiones. Nada cubre `/customer/*`, `/public/account-options` ni el reclamo, y los escenarios SAP de entrar, crear, Google, contraseña y el 401 dependen de esas respuestas.
* **Rationale & Recommendation**: tarea (o 9.2) que amplíe `api-stub.ts` con los campos de cuenta de `ApiWorld` (respuesta o `Error`, con `Set-Cookie` y registro de peticiones); 10.2 a 10.9 dependen de ella.

### Jerarquía de errores ambigua en 2.1 - Severity: Major
* **Reviewer Lens:** `egm-style` (M1)
* **Affected Scope:** `tasks.md` líneas 75-78; `design.md` D6, D8, D11
* **Discrepancy Description**: leída literal, `PhoneTakenError` e `IdentityTakenError` son `UnauthenticatedError`, `PasswordRequiresPhoneError` es `NotFoundError` y `WishlistFullError` no tiene base, cuando D6 y D11 piden 422 y 403.
* **Rationale & Recommendation**: una línea por error con su clase base y el código que produce.

### 2.7: ayuda SQL condicional y en la carpeta de otro contexto - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness` (M4), `egm-codebase-details` (M4), `egm-style` (Nit 10)
* **Affected Scope:** `tasks.md` línea 137
* **Discrepancy Description**: «`orders-sql.ts` (o el archivo de ayudas SQL…) si no existe una ayuda equivalente» deja dos decisiones. `orders-sql.ts` solo exporta `insertCustomer` e `insertOrderVariant`.
* **Rationale & Recommendation**: fijar el archivo (por ejemplo crear `services/api/test/accounts/accounts-sql.ts`), la firma y qué inserta.

### 3.3: `authenticationStoreContract` devuelve casos, no corre pruebas - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness` (M5)
* **Affected Scope:** `tasks.md` línea 184
* **Discrepancy Description**: devuelve `{ name, contract, run() }[]` (`testing/index.d.ts`); la tarea no dice cómo convertirlos en pruebas ni de dónde se importa.
* **Rationale & Recommendation**: escribir `for (const c of cases) it(c.name, c.run)`, partido en funciones de 25 líneas, importando de `@nestjs/authentication/testing`.

### 5.4: dependencia de 2.2 sin declarar - Severity: Major
* **Reviewer Lens:** `egm-codebase-details` (M2)
* **Affected Scope:** `tasks.md` línea 265
* **Discrepancy Description**: `CreateResetLinkUseCase` necesita `CustomerAccountsRepository` y su fake (2.2). 5.4 depende de 2.8, 3.1 y 3.2, que no dependen de 2.2.
* **Rationale & Recommendation**: «Depende de: 2.2, 2.8, 3.1 y 3.2».

### 6.2: condicional que el código ya resolvió - Severity: Major
* **Reviewer Lens:** `egm-codebase-details` (M5)
* **Affected Scope:** `tasks.md` línea 302
* **Discrepancy Description**: el mapeo ya está fuera del caso de uso: `toCard` y `resolvePhotos` en `catalog/application/support/to-public.ts`, tipo `PublicProductCardResult` en `public-catalog.dtos.ts`.
* **Rationale & Recommendation**: quitar el «si…» y decir que `ListPublicCardsUseCase` reutiliza `toCard` y `resolvePhotos`.

### 7.4: archivo de prueba fuera de «Archivos» y controlador distinto del de D6 - Severity: Major
* **Reviewer Lens:** `egm-codebase-details` (M1), `egm-style` (M8, M9)
* **Affected Scope:** `tasks.md` líneas 348, 356; `design.md` líneas 162-165 y tabla de ubicación
* **Discrepancy Description**: «Verifica 2» crea `test/accounts/customer-google-off.e2e-spec.ts`, que «Archivos» no lista. 7.4 crea `customer-oidc.controller.ts`, pero D6 pone `:provider/login` y `:provider/callback` en `CustomerAuthController`, y la tabla de ubicación no nombra `CustomerOidcController`.
* **Rationale & Recommendation**: añadir el archivo a «crea»; alinear D6 y la tabla con el controlador de 7.4 (o al revés).

### 7.8: una prueba que no puede fallar y sin regla para llamar a cada ruta - Severity: Major
* **Reviewer Lens:** `egm-style` (M2, M3)
* **Affected Scope:** `tasks.md` líneas 387-393
* **Discrepancy Description**: los grupos se definen por exclusión, así que «una ruta no cae en ninguno» nunca pasa. No dice qué valores usar en `:id`, `:slug` ni qué cuerpo mandar.
* **Rationale & Recommendation**: que falle si una ruta tiene `@Public()` y `CUSTOMER_ROUTE` a la vez, o si una del personal no tiene `@Roles` ni está declarada como «solo autenticada»; regla de sustitución de parámetros y cuerpo; separar el resultado de las rutas opcionales (sin usuario) del de las obligatorias (401).

### 8.2 y 8.3 no dicen quién siembra la cuenta en Postgres - Severity: Major
* **Reviewer Lens:** `egm-style` (M7)
* **Affected Scope:** `tasks.md` líneas 407-421
* **Discrepancy Description**: `seed({ accountId… })` choca con `FK_orders_account` si la cuenta no existe; solo 8.1 menciona `seedAccount`.
* **Rationale & Recommendation**: que `make()` de Postgres inserte primero la fila en `customer_accounts`, con uuid válido.

### 8.4 y 8.6: archivos sin nombre - Severity: Major
* **Reviewer Lens:** `egm-codebase-details` (M3), `egm-style` (Nit 10)
* **Affected Scope:** `tasks.md` líneas 424, 438, 448
* **Discrepancy Description**: «el archivo de `toPublicOrder`» es `services/api/src/orders/application/support/public-order.ts` y `public-order.spec.ts` (web-order-flow 4.2). «La e2e del límite por IP» es `test/orders/public-orders-limit.e2e-spec.ts`. «Las e2e con public-orders o web-order en el nombre» son `public-orders-api`, `public-orders-limit` y `public-orders-concurrency`; el filtro también tomaría `test/gate/web-order-flow.e2e-spec.ts`.
* **Rationale & Recommendation**: nombrar cada ruta y la spec del guard.

### 9.2 no fija los nombres de las funciones del cliente - Severity: Major
* **Reviewer Lens:** `egm-style` (M4)
* **Affected Scope:** `tasks.md` líneas 477-481
* **Discrepancy Description**: «las funciones con nombre de cada ruta de D6 a D12» no lista ninguna; 9.4 y 10.x dependen de esos nombres.
* **Rationale & Recommendation**: enumerar las funciones con su firma.

### Regla de `ux-check` que las tareas no cumplen - Severity: Major
* **Reviewer Lens:** `egm-style` (M5)
* **Affected Scope:** `tasks.md` línea 34 frente a 10.2-10.9
* **Discrepancy Description**: «las tareas que cierran una pantalla corren `ux-check`», pero solo 10.11 y 11.2 lo corren.
* **Rationale & Recommendation**: cambiar la regla a «se corre en 10.11 y 11.2» o sumar el paso a cada tarea.

### 10.11: alcance abierto y medición manual sin criterio - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness` (M7), `egm-codebase-details` (M6), `egm-style` (M6)
* **Affected Scope:** `tasks.md` líneas 595-598
* **Discrepancy Description**: sin «Archivos»; «corrige lo que marque como bloqueante» no tiene límite de escritura; mide a mano a 360 y 390 px sin decir qué ni con qué umbral.
* **Rationale & Recommendation**: limitar a los archivos de los grupos 9 y 10; ruta fija del informe en `.ux/reports/`; medidas con umbral o una prueba de Playwright; qué hacer si un hallazgo pide cambiar el diseño.

### 12.2: `pnpm secretlint` no es el script del repo - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness` (M6), `egm-codebase-details` (N1), `egm-style` (Nit 21)
* **Affected Scope:** `tasks.md` línea 648
* **Discrepancy Description**: el script es `secrets:scan` (`secretlint "**/*"`); sin argumentos no escanea nada. La tarea deja elegir «o el escaneo del hook».
* **Rationale & Recommendation**: `pnpm secrets:scan`.

### Referencias que obligan a buscar - Severity: Nit
* **Reviewer Lens:** `egm-style` (Nit 10)
* **Affected Scope:** `tasks.md` línea 262 (5.4)
* **Discrepancy Description**: «`ClockPort`… por inyección de valores» sin tokens ni rutas.
* **Rationale & Recommendation**: nombrar los tokens.

### Lista de «Antes de empezar» incompleta - Severity: Nit
* **Reviewer Lens:** `egm-style` (Nit 11)
* **Affected Scope:** `tasks.md` línea 5
* **Discrepancy Description**: faltan `stubApi`, `checkOrigin`, `ultimo_pedido`, `cartCount`, `order-status.ts`, entre otras piezas de `web-order-flow`.
* **Rationale & Recommendation**: añadirlas.

### Etiquetas de capa y prefijos de commit - Severity: Nit
* **Reviewer Lens:** `egm-style` (Nit 12)
* **Affected Scope:** `tasks.md` líneas 10, 19; 4.1, 7.3, 7.5, 7.8, 8.8
* **Discrepancy Description**: `[testing]` en 7.3 toca `test/support/`; tareas solo de prueba llevan `[infrastructure]`; los prefijos de commit no cubren `[shared]` ni `[testing]`.
* **Rationale & Recommendation**: alinear etiquetas y decir qué prefijo usar.

### Detalles de tareas de la API - Severity: Nit
* **Reviewer Lens:** `egm-style` (Nit 13, 14, 15), `egm-codebase-details` (N2, N3)
* **Affected Scope:** `tasks.md` 1.2, 1.4, 4.3, 7.1, 7.2, 7.7
* **Discrepancy Description**:
  - 7.1 «normalizado (recortado)» no define la clave del throttler;
  - 7.2 no da el código de `PUT password`, que trae `Set-Cookie`;
  - 7.7 «200, 200, 200 y 204» sin decir a qué ruta va cada uno, ni el código de `PUT /customer/cart`;
  - 7.1 remite a «la tarea de Mis datos» en vez de «7.2»;
  - 4.3 tiene un paréntesis difícil de leer y no menciona `maxPending` 100;
  - 1.2 no prueba `down` (existe el patrón `undoUntil`/`restoreMigrations`);
  - 1.4 no corre `test/shared/throttling.e2e-spec.ts` ni `throttling.spec.ts`.
* **Rationale & Recommendation**: tabla ruta → código; «7.2»; añadir las pruebas citadas.

### Detalles de tareas de la tienda - Severity: Nit
* **Reviewer Lens:** `egm-style` (Nit 16, 17, 18)
* **Affected Scope:** `tasks.md` 10.1 (línea 511), 10.3, 10.4
* **Discrepancy Description**:
  - «la barra inferior sigue con 5 enlaces», cifra que el design no da;
  - 10.3 no prueba `checkOrigin` ni `google: true`;
  - 10.4 no dice que `datos.astro` lleva tres formularios ni que hay que copiar el `Set-Cookie` del cambio de contraseña.
* **Rationale & Recommendation**: citar la fuente o decir «el mismo número»; sumar las pruebas; nombrarlo en 10.4.

### Cierre, documentación y orden - Severity: Nit
* **Reviewer Lens:** `egm-implementation-readiness` (Nit 8-11), `egm-codebase-details` (N4-N6), `egm-style` (Nit 19, 20, 21, 22)
* **Affected Scope:** `tasks.md` líneas 19, 39, 61, 642, 658-659; 7.1, 7.4, 10.7, 10.8, 10.11, 12.4; `design.md` línea 483
* **Discrepancy Description**:
  - `test:e2e test/orders/` corre todo `orders` (lento) sin decir que es a propósito;
  - 12.1 verifica con `lint`, que no revisa Markdown;
  - 12.3 depende de 11.3 sin motivo, y `openspec validate --specs` no valida `ROADMAP.md`;
  - el design dice que la última tarea pone el roadmap al día, pero es 12.4;
  - 10.8, 10.11 y 12.4 no tienen «Hace» o «Archivos», y 12.4 pide `git status` limpio y a la vez un commit;
  - D13 pone `.env.example` en la tarea de cada variable y 1.1 no lo toca (lo deja para 12.2);
  - dos worktrees que marcan `[x]` en `tasks.md` chocan al unir;
  - 7.4 y 10.7 son las tareas más grandes;
  - el cierre prohíbe `Co-Authored-By` y enlaces de sesión, y el entorno los añade: aclarar que manda la regla del repo.
* **Rationale & Recommendation**: aclarar cada punto en su tarea; partir 7.4 y 10.7 si importa el commit pequeño.
