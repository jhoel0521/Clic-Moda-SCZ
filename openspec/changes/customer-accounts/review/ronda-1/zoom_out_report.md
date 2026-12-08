# Goldfish Review Report

**Target:** `openspec/changes/customer-accounts/design.md` (archivo entero, 483 líneas)

Etapa 5, vista general. Pregunta: ¿el plan resuelve lo que pidió el dueño con el menor trabajo posible? ¿Qué sobra, qué falta y qué alternativa más simple existe?

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-zoom-out` | completed | Enteros: persona, estándar zoom-out, `design.md`, `proposal.md`, `contexto_revisores.md`, `catalog/domain/public-catalog.reader.port.ts`. En parte (búsquedas): `tasks.md`, `services/api/src` (`CurrentUser`, catálogo), lista de archivos de `@nestjs/authentication/dist`. No leídos: `config.yaml`, `ROADMAP.md`, los `AGENTS.md`, `ARCHITECTURE.md`, specs del plan y vigentes, `.ux/`, `test/`, `apps/shop/src`, `apps/admin/src`, `web-order-flow`. |
| `egm-inventive-catalyst` | completed | Enteros: `design.md`, `proposal.md`, `contexto_revisores.md`, estándar zoom-out, persona. No leídos: `tasks.md`, specs, `openspec/specs`, `config.yaml`, `ROADMAP.md`, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, todo el código, `web-order-flow`, el paquete. |

Ninguno de los dos encontró Blocker. Los dos dicen que el plan cubre todo lo que pidió el dueño.

## Prioritized Findings (Blockers -> Major -> Nits)

### «Conectar Google» y «crear contraseña en una cuenta de Google» no los pidió el dueño - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (hallazgo 1), `egm-inventive-catalyst` (hallazgo 1)
* **Affected Scope:** `design.md` líneas 56, 141-142, 155-158, 177-180, 341, 345, 347 (D1, D6, D7, D14 `datos.astro`)
* **Discrepancy Description**: el dueño pidió entrar con número y contraseña o con Google. Conectar Google a una cuenta con número, y crear contraseña en una cuenta de Google, arrastran: el flujo `link` de OIDC (`link_user_id`, `link_session_id`), `LinkIdentityUseCase`, `IdentityTakenError` como 403, el `POST` de `entrar/google.astro` con `checkOrigin`, la acción `google` de `datos.astro`, el campo `google` de la respuesta, `password_hash` y `phone` nulos con el CHECK y el índice único parcial, `PasswordRequiresPhoneError` y el caso «sin contraseña» de `ChangePasswordUseCase` y `UpdateAccountUseCase`. El plan ya acepta dos cuentas por persona (línea 430).
* **Rationale & Recommendation**: zoom-out propone que una cuenta sea «con contraseña» (teléfono obligatorio y único) o «solo Google», sin conectar ni crear contraseña; así D1 pierde el CHECK y el índice parcial y D8 ya no tiene que borrar identidades. Inventive catalyst propone sacar solo «Conectar Google» y dejar crear contraseña. Los dos: si el dueño lo quiere, que vaya en un change posterior o en una tarea final aparte. Contra: la clienta que entra de las dos formas queda con dos cuentas hasta que exista «unir».

### Guardar el teléfono con `PATCH /customer/me` después del pedido - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (hallazgo 2)
* **Affected Scope:** `design.md` líneas 359-360 (D14, «Carrito con sesión»)
* **Discrepancy Description**: nadie lo pidió. Suma una llamada a la API en el camino de compra, con tiempo máximo de 2 s y su propio camino de fallo.
* **Rationale & Recommendation**: quitarlo. El teléfono se edita en «Mis datos»; el formulario puede sugerir «agrega tu WhatsApp en Mis datos».

### Lista de deseos: dos casos de uso y dos métodos nuevos en `catalog` - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (hallazgo 3)
* **Affected Scope:** `design.md` líneas 260-265, 406, 419 (D11)
* **Discrepancy Description**: `PublicCatalogReader.findBySlug(slug)` ya existe, pero `PublishedProduct` no trae `id`. El plan suma `publishedIdBySlug`, `cardsByIds`, `FindPublishedProductIdUseCase`, `ListPublicCardsUseCase`, `WishlistProductsPort` y su contrato con fake y adaptador.
* **Rationale & Recommendation**: (a) sumar `id` a `PublishedProduct` y reutilizar `findBySlug`; queda un solo método nuevo (`findByIds`) y sobra `FindPublishedProductIdUseCase`. (b) Guardar el `slug` en vez de `product_id` (se pierde la FK y el slug puede cambiar; no recomendado). `WishlistCard` con `[key: string]: unknown` es aceptable.

### Recuperación con tabla propia: mucha maquinaria para un enlace de 60 minutos - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst` (hallazgo 2)
* **Affected Scope:** `design.md` líneas 60, 191-215, 413 (D8)
* **Discrepancy Description**: tabla `customer_password_resets`, `PasswordResetsRepository`, fake, contrato, `UPDATE` condicional e `issue` que borra los enlaces previos.
* **Rationale & Recommendation**: token sin estado `base64url(accountId.expiresAt.HMAC(secreto, accountId + expiresAt + passwordHash))`: usarlo cambia el hash y lo invalida. Se borran tabla, repositorio, contrato y carrera. Costo: se pierde `created_by` en base de datos (se puede llevar a un log) y hace falta un secreto nuevo (`CUSTOMER_RESET_SECRET`). El revisor dice que, si el dueño valora la auditoría en base de datos, esto baja a Nit.

### Tres throttlers y seis variables de entorno - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst` (hallazgo 3, Major), `egm-zoom-out` (hallazgo 6, Nit)
* **Affected Scope:** `design.md` líneas 235-251 y 289-298 (D10, D13)
* **Discrepancy Description**: `customer-login` y `customer-signup` son casi lo mismo; `web-order-account` y la lógica doble de `getTracker` y `handleRequest` agrandan el riesgo en un guard que ya existe. Cada variable suma prueba de esquema y fila en `.env.example`, y nadie pidió ajustarlas sin desplegar.
* **Rationale & Recommendation**: inventive catalyst: un solo throttler `customer-auth` por IP y número para login, registro, reset y OIDC; el pedido con sesión usa la clave `account:<id>` con el límite y la ventana que ya existen (de 8 variables a 4). Zoom-out: límites fijos en constantes, salvo quizá `WEB_ORDER_ACCOUNT_LIMIT`.

### Enlazar el pedido en una escritura aparte, sin reintento - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst` (hallazgo 4)
* **Affected Scope:** `design.md` líneas 221-224, 233 (D9)
* **Discrepancy Description**: si el `UPDATE` de `link` falla después de crear el pedido, la respuesta es 200 y el pedido no sale en el historial. Nada lo reintenta: `ultimo_pedido` solo se reclama al entrar.
* **Rationale & Recommendation**: (a) registrar el fallo y reintentar una vez en el mismo caso de uso; o (b) pasar `accountId` hasta la inserción del pedido, sin tocar la huella. (b) toca el comando y la inserción; hay que decidirlo a conciencia.

### El design baja a detalle de código - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (hallazgo 4, Major), `egm-inventive-catalyst` (hallazgo 9, Nit)
* **Affected Scope:** `design.md` líneas 196, 205-210, 222, 260, 326-332, 360, 371-374, 382, 35 y 334
* **Discrepancy Description**: SQL literal, tamaños de token, texto exacto del mensaje de WhatsApp, nombres y duraciones de cookies, cabeceras completas de `check:proxy`, ejemplos de `localBoPhone`, tamaños en píxeles. Con tres fuentes (design, specs, tasks) aumenta el riesgo de que se contradigan.
* **Rationale & Recommendation**: dejar en el design la decisión y su razón y pasar SQL, textos y cabeceras a specs o tareas. Atenuante: las tareas las hacen subagentes que no deben adivinar.

### Riesgo de enumeración de números en el registro - Severity: Nit
* **Reviewer Lens:** `egm-inventive-catalyst` (hallazgo 8)
* **Affected Scope:** `design.md` líneas 146, 151-153 y «Risks / Trade-offs»
* **Discrepancy Description**: la entrada no distingue número malo de clave mala, pero el registro responde «Ese número ya tiene cuenta», lo que permite saber qué números tienen cuenta (20 intentos por IP cada 10 minutos). Es dato personal.
* **Rationale & Recommendation**: puede ser aceptable, pero nombrarlo en «Risks / Trade-offs».

### Borrado de cuenta como nota y no como decisión con dueño y fecha - Severity: Nit
* **Reviewer Lens:** `egm-inventive-catalyst` («Qué falta»)
* **Affected Scope:** `design.md` línea 472
* **Discrepancy Description**: se guardan nombre, teléfono y pedidos de personas, y el borrado queda como pregunta abierta «antes de producción».
* **Rationale & Recommendation**: convertirlo en una decisión con responsable y fecha.

### Cinco cookies y cinco pasos en `finishSignIn` - Severity: Nit
* **Reviewer Lens:** `egm-inventive-catalyst` (hallazgo 5)
* **Affected Scope:** `design.md` líneas 308-332 (D14)
* **Discrepancy Description**: `deseo_pendiente` y `cuenta_aviso` suman cookies, un paso y ramas de prueba.
* **Rationale & Recommendation**: quitar `deseo_pendiente` (al volver al detalle la clienta pulsa el botón otra vez) y pasar `cuenta_aviso` a un parámetro `?aviso=<código>` con textos fijos.

### Dos migraciones y tabla genérica `customer_identities` - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out` (hallazgo 5), `egm-inventive-catalyst` (hallazgo 6)
* **Affected Scope:** `design.md` líneas 57, 65-67 (D1)
* **Discrepancy Description**: dos migraciones sin ganancia clara; `provider` y `subject` genéricos sirven a TikTok, fuera de alcance.
* **Rationale & Recommendation**: una sola migración, o dejar escrita la razón de separar. Opcional: una columna `google_subject` única en `customer_accounts` en vez de la tabla (los revisores lo dejan como opción, no defecto).

### Bloqueo `FOR UPDATE` para el tope de 100 en la lista - Severity: Nit
* **Reviewer Lens:** `egm-inventive-catalyst` (hallazgo 7)
* **Affected Scope:** `design.md` líneas 256-259 (D11)
* **Discrepancy Description**: un exceso de 101 o 102 por carrera no causa daño.
* **Rationale & Recommendation**: contar e insertar con `ON CONFLICT DO NOTHING` sin bloqueo.

### Página `/cuenta` y tres formularios en `datos.astro` - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out` (hallazgo 7)
* **Affected Scope:** `design.md` líneas 336-351 (D14)
* **Discrepancy Description**: `/cuenta` es casi una puerta.
* **Rationale & Recommendation**: que sea un resumen con enlaces a pedidos, deseos y datos, sin estado propio.

### Separación del personal pesada pero justificada; `maxPending` es detalle de tareas - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out` (hallazgo 8)
* **Affected Scope:** `design.md` líneas 59, 117-135, 408-423
* **Discrepancy Description**: la marca por metadatos, la clase abstracta y las dos e2e sobre la tabla de rutas son la parte más pesada, con razón válida. El tope de 100 pendientes y `maxPending` son detalle de la suite del paquete.
* **Rationale & Recommendation**: dejar la separación como está; mover `maxPending` a tareas.

### Carrito con sesión: lectura de la API en cada visita a `/carrito` - Severity: Nit
* **Reviewer Lens:** `egm-inventive-catalyst` (hallazgo 10)
* **Affected Scope:** `design.md` líneas 355-358 (D14)
* **Discrepancy Description**: es la mayor fuente de caminos de fallo de la tienda (401, API caída, cookie desfasada).
* **Rationale & Recommendation**: mantener «si la API falla, sigue con la cookie» y darle a ese camino una prueba propia.

## Lo que los revisores dicen que no sobra

Contexto `accounts` aparte de `users` y `customers`; módulo de composición (D3); `CustomerRoute` y la e2e de separación (D5); número sin verificar que no trae pedidos viejos (D2); almacenes propios en Postgres; `AccountOrdersReader` aparte de `OrderDeskReader`; reutilizar el paquete para sesiones, hash y OIDC; el enlace del equipo y la pantalla mínima del panel.
