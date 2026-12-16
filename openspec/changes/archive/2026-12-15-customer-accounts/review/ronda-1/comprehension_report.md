# Goldfish Review Report

**Target:** `openspec/changes/customer-accounts/design.md` y `tasks.md` (los dos enteros)

Etapa 6, comprensión. El revisor leyó solo los dos documentos, sin contexto. Su informe se guarda entero.

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-comprehension` | completed | Enteros: `design.md`, `tasks.md`, su persona. No leídos (por encargo): specs, design de `web-order-flow`, roadmap, código. |

## Informe del revisor

### Título 1: Qué se propone construir

Se añade a la tienda una cuenta de clienta, separada del personal (`users`). Un contexto nuevo `accounts` guarda siete tablas. La clienta se registra con un número de WhatsApp y una contraseña, o entra con Google. La sesión dura 30 días. Con la cuenta tiene:
- «Mis datos».
- Un historial de pedidos.
- Una lista de deseos de hasta 100 productos.
- Un carrito guardado en la API.

El pedido hecho con sesión queda enlazado a la cuenta por `orders.account_id` y deja de contar para el límite por IP. El número de teléfono no se verifica, así que la cuenta nunca se enlaza a pedidos por número. Un pedido pertenece a la cuenta solo si se hizo con sesión o si ella lo reclamó con la cookie `ultimo_pedido`. Quien olvida la contraseña no tiene recuperación por correo. Alguien del equipo (Gerente o Atención) crea desde el panel un enlace de un solo uso, válido 60 minutos, y se lo manda al WhatsApp de la clienta. Al usarlo se cambia la contraseña y se borran las identidades de Google y las sesiones de esa cuenta.

### Título 2: Cómo funciona el sistema actual según estos documentos

El paquete `@nestjs/authentication` trae un guard global que prueba proveedores en orden. El personal usa JWT con roles. Las clientas son registros por teléfono en `customers`, sin cuentas ni sesiones. `web-order-flow` ya trae el pedido público (`POST /public/orders`, marcado `@Public()`), el límite por IP, el carrito en cookie y los ayudantes de prueba de la tienda. La tienda es un servidor Astro que llama a la API por la red interna. Copia las cookies de la API a cookies propias. El panel es otro proyecto Astro. La API usa capas domain, application e infrastructure por contexto, con puertos, fakes y pruebas de contrato.

### Lo que no pudo entender sin adivinar

- Qué devuelve `callback` de Google y cómo sabe la tienda que era una conexión (hallazgo 1).
- Qué hace la tienda después de usar el enlace de contraseña (hallazgo 6).
- Qué clase base y qué código HTTP tiene cada error de dominio (hallazgo 3).
- Qué prueba cada escenario por su nombre (hallazgo 4).
- Qué son `ultimo_pedido`, la cookie del carrito y los roles (hallazgo 5).

## Prioritized Findings (Blockers -> Major -> Nits)

### La respuesta del `callback` de Google no está definida - Severity: Major
* **Reviewer Lens:** `egm-comprehension` (hallazgo 1)
* **Affected Scope:** `design.md` líneas 173-176 (D7) y 339-345 (D14)
* **Discrepancy Description**: D7 dice que `login` y `callback` responden `{ url }` con 200. Una URL tiene sentido en `login`, no en `callback`, que llama a `finish`. No dice qué devuelve `callback` ni con qué dato sabe la tienda que la entrada era para «conectar» (línea 344: «Si venía de conectar»).
* **Rationale & Recommendation**: definir el cuerpo exacto de `callback` y la señal de «conectar» (por ejemplo, `linked: boolean`).

### `GOOGLE_ISSUER` vacío contra `??` - Severity: Major
* **Reviewer Lens:** `egm-comprehension` (hallazgo 2)
* **Affected Scope:** `design.md` líneas 103 y 293; `tasks.md` 1.1
* **Discrepancy Description**: D13 da como valor por defecto «vacía»; D4 usa `GOOGLE_ISSUER ?? 'https://accounts.google.com'`. `??` no reemplaza una cadena vacía, así que `GOOGLE_ISSUER=` daría un emisor vacío. La tarea 1.1 no dice si el esquema convierte vacío en `undefined`.
* **Rationale & Recommendation**: decir que el esquema normaliza vacío a `undefined`, y lo mismo para `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`.

### Clase base y código HTTP de cada error sin aclarar - Severity: Major
* **Reviewer Lens:** `egm-comprehension` (hallazgo 3)
* **Affected Scope:** `tasks.md` líneas 75-78; `design.md` D6, D8, D11
* **Discrepancy Description**: `PasswordRequiresPhoneError` está bajo `NotFoundError`, pero D6 la usa para un 422 en `phone`. `PhoneTakenError` e `IdentityTakenError` quedan en la línea de `UnauthenticatedError` y D6/D7 los traducen a 422 o 403; `WishlistFullError` no tiene clase base. No se sabe dónde se hace cada traducción.
* **Rationale & Recommendation**: una tabla «error, clase base, HTTP, mensaje»; aclarar si los 422 de `phone` los arma el caso de uso a partir del error del repositorio.

### Los escenarios citados no se entienden con estos dos archivos - Severity: Major
* **Reviewer Lens:** `egm-comprehension` (hallazgo 4)
* **Affected Scope:** `tasks.md` línea 8 y todas las tareas que citan escenarios
* **Discrepancy Description**: se citan escenarios por nombre (CA «Two sign-ups at once», PR «Link preview», SAP «Claim fails», WL «Card shape»…) cuyo texto está en specs que la tarea no enlaza.
* **Rationale & Recommendation**: una frase por escenario en la tarea, o la ruta del spec de cada prefijo.

### Piezas heredadas de `web-order-flow` sin definir - Severity: Major
* **Reviewer Lens:** `egm-comprehension` (hallazgo 5)
* **Affected Scope:** `design.md` líneas 5, 77, 316-321, 351
* **Discrepancy Description**: `ultimo_pedido`, la cookie del carrito, los roles `GERENTE`, `ATENCION` y `DESPACHO`, `addLine`, `checkout-rules.ts`, `checkOrigin`, `toE164Bo`, `stubApi`, `drainAll`, `startApp`, `useTestDatabase`, `FakeClock` no se definen ni se enlazan.
* **Rationale & Recommendation**: una tabla «Heredado de `web-order-flow`» con nombre, archivo y qué hace, o un enlace a su design.

### No se dice qué pasa tras usar el enlace de contraseña - Severity: Major
* **Reviewer Lens:** `egm-comprehension` (hallazgo 6)
* **Affected Scope:** `design.md` línea 209 y D14 (`nueva-clave.astro`, línea 350); `tasks.md` 10.6
* **Discrepancy Description**: `POST /customer/auth/reset` responde 204 sin cookie. No se dice si la tienda abre sesión, adónde lleva a la clienta ni qué aviso ve.
* **Rationale & Recommendation**: decir si entra a mano en `/cuenta/entrar` o si hay entrada automática (la API tendría que devolver la cuenta), con destino y aviso.

### Firma distinta de `buildCustomerAuthenticationOptions` - Severity: Nit
* **Reviewer Lens:** `egm-comprehension` (hallazgo 7)
* **Affected Scope:** `design.md` línea 93 frente a 84
* **Discrepancy Description**: D4 la escribe `(settings)`, D3 `(settings, clock)`.
* **Rationale & Recommendation**: `(settings, clock)` en D4.

### Columna «Lo cuenta» de la tabla de límites - Severity: Nit
* **Reviewer Lens:** `egm-comprehension` (hallazgo 8)
* **Affected Scope:** `design.md` líneas 239-243
* **Discrepancy Description**: «Cuenta» da la clave y «Lo cuenta» el guard; el encabezado confunde.
* **Rationale & Recommendation**: renombrar a «Guard».

### Paso 4 de `finishSignIn` ambiguo y firma distinta - Severity: Nit
* **Reviewer Lens:** `egm-comprehension` (hallazgo 9)
* **Affected Scope:** `design.md` líneas 316-321; `tasks.md` 9.4
* **Discrepancy Description**: «guardar `deseo_pendiente` y borrarlo» no dice qué se guarda ni qué se borra. 9.4 enumera «carrito, reclamo y lista» sin el paso 1. `finishSignIn(ctx)` frente a `{ cookies, api, volver, rules }`.
* **Rationale & Recommendation**: «guarda ese `slug` con `PUT /customer/wishlist/<slug>` y borra la cookie»; igualar firmas.

### Referencias vagas en tareas - Severity: Nit
* **Reviewer Lens:** `egm-comprehension` (hallazgo 10)
* **Affected Scope:** `tasks.md` 6.1, 8.6, 9.2, 11.2
* **Discrepancy Description**: 6.1 manda buscar archivos con `grep`; 8.6 cita «la e2e del límite por IP de `web-order-flow`» sin ruta; 9.2 no nombra las funciones; 11.2 no da la zona horaria.
* **Rationale & Recommendation**: rutas y nombres concretos; zona `America/La_Paz`.

### `SessionService.list` solo aparece en las tareas - Severity: Nit
* **Reviewer Lens:** `egm-comprehension` (hallazgo 11)
* **Affected Scope:** `design.md` D6; `tasks.md` 4.4
* **Discrepancy Description**: 4.4 usa `list`; D6 no lo menciona.
* **Rationale & Recommendation**: nombrarlo en D6 o quitarlo de 4.4.
