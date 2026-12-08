# Design

## Context

Hechos comprobados el 2026-12-08 en el código y en `services/api/node_modules/@nestjs/authentication/dist` (versión 0.1.5). Este change parte del estado que deja `web-order-flow` aplicado.

- **Personal.** `identity` es solo del personal. `users` exige correo y `StaffJwtAuth` (proveedor `JwtBearerProvider`, registrado con `order` 0) rechaza al usuario sin roles. `RolesGuard` es un guard de ruta: lo pone `@Roles(...)` y corre después de los globales. `identity.module.ts` arma `AuthenticationModule.forRootAsync` con `buildAuthenticationOptions` y registra el almacén `refreshTokens` con `AuthenticationStorage.registerSource`.
- **Clientas por teléfono.** `customers` guarda a la clienta por teléfono en E.164 para los pedidos (`PhoneNumber`, `^\+[1-9][0-9]{7,14}$`). No hay cuentas de clienta, ni sesiones, ni tablas de OIDC.
- **El guard global del paquete** (`AuthenticationGuard`) corre los proveedores registrados en orden ascendente y gana el primero que devuelve usuario; guarda el resultado en la petición.
  - Con `@Authenticate({ providers })` solo corren los proveedores que son `instanceof` de esas clases, que pueden ser abstractas, y un resultado guardado de otro proveedor no cuenta.
  - `@Authenticate` fija `public: false`, así que vuelve a exigir el guard aunque la clase lleve `@Public()`. Con `@Public()`, ningún proveedor corre.
  - Dos proveedores no pueden compartir `order`: el arranque falla.
- **La cookie de sesión.** `SessionCookieProvider.authenticate()` devuelve `null` («sin credenciales») con una cookie ausente, vencida o desconocida, y también con una escritura de otro origen. Si `validate(session)` no da usuario, descarta la sesión y devuelve `null`.
  - El nombre de la cookie se fija con `session.cookieName`. Por defecto es `__Host-sid`, o `sid` si `cookie.secure` es `false`.
  - El paquete rechaza `__Host-` y `__Secure-` sin `Secure`, y `SameSite=None` sin `Secure`.
- **OIDC: entrar.** `OidcService.start(provider, { link })` devuelve `{ url, cookies }` y pone la cookie de transacción. `finish(provider, query)` consume el estado antes de hablar con el proveedor. Ese regreso responde:
  - 400 si el estado no coincide con la cookie («state mismatch»), si es desconocido o vencido, o si el proveedor devolvió un error (la clienta canceló);
  - 401 si la verificación falla;
  - 502 si el proveedor no responde.
- **OIDC: configuración.** La cookie de transacción no tiene opción de nombre: es `__Host-oidc_tx`, u `oidc_tx` con `cookie.secure: false`.
  - `oidc.providers` puede ser una función por nombre; si devuelve `undefined`, la ruta responde 404.
  - `oidc` y un `OidcAccountResolver` registrado van juntos o el arranque falla.
  - `google()` fija el emisor `https://accounts.google.com`, y una configuración propia puede cambiar `issuer` y `scopes`.
- **OIDC: conectar una cuenta.** El flujo `link` exige una sesión viva al empezar y la misma al terminar, y rechaza con 403 una conexión empezada desde otro sitio (`Sec-Fetch-Site: cross-site`). Si el resolvedor devuelve `null` o otro usuario, responde 403.
- **Almacenes.** `registerSource` suma contratos: falla si dos fuentes registran el mismo contrato o si se registra después de iniciar el módulo. `oidc` usa los contratos `sessions` y `oidcStates`. `@nestjs/authentication/testing` exporta `authenticationStoreContract(create, { contracts, concurrent, maxPending })`.
- **Sesiones y contraseñas del paquete.**
  - `SignInService.signIn(userId, { method })` crea la sesión, borra la anterior del navegador y pone `Set-Cookie`.
  - `rotateSession()` renueva la sesión de este navegador.
  - `SessionService.revokeAll(userId, { except })` cierra las demás sesiones. `signOutEverywhere` también recorre las familias de refresh tokens, que son del personal.
  - `PasswordHasher.verify(password, undefined)` hace el mismo trabajo con un hash ficticio.
- **Origen de las escrituras.** La regla del paquete dice que una petición sin `Sec-Fetch-Site` ni `Origin` no es de otro origen. El `fetch` de Node 26 desde el servidor de la tienda no manda ninguna de las dos, deja poner `cookie` a mano y lee las cookies con `getSetCookie()`.
- **El restablecimiento del paquete.** `PasswordResetService` va por correo y no devuelve el enlace, así que no sirve aquí.
- **Errores.** El filtro de errores traduce `FieldValidationError` a 422, `NotFoundError` a 404, `ConflictError` a 409, `UnauthenticatedError` a 401 y `ForbiddenError` a 403. No hay 410.
- **Pruebas de la tienda.** Las páginas de la tienda se prueban con el contenedor de Astro, que no corre el middleware ni pone `Set-Cookie`; por eso se usan `testLocals` y `setCookies` de `web-order-flow`. Lo que depende del servidor construido se comprueba con `check:proxy`.
- **Cabecera de la tienda.** `StoreHeader.astro` muestra el logo y la lupa de 44 px, y desde `md` también el menú y el botón de WhatsApp. En el teléfono quedan logo y lupa.

## Goals / Non-Goals

**Goals:**
- Cuenta de clienta con número y contraseña o Google, sesión de 30 días y «Mis datos».
- Recuperación por enlace del equipo, historial, lista de deseos y carrito guardado.
- El pedido con sesión fuera del límite por IP.
- Una sesión de clienta que nunca abre rutas del personal.

**Non-Goals:** verificar el número, traer los pedidos viejos de un número, TikTok, correo, enlaces mágicos, segundo factor, unir cuentas, borrar la cuenta desde la tienda, direcciones, avisos, reseñas y puntos.

## Decisions

### D1. Contexto `accounts` y sus tablas

`accounts` es un contexto nuevo con las tres capas (ubicación abajo). No usa `users` ni `customers`. Tablas, con restricciones al estilo del repo:

- **`customer_accounts`:**
  - Columnas: `id uuid` (`PK_customer_accounts`), `name varchar(80) NULL`, `phone varchar(16) NULL`, `password_hash text NULL`, `created_at` y `updated_at`.
  - `CK_customer_accounts_password_phone`: si `password_hash` no es nulo, `phone` tampoco.
  - Índice único parcial `UQ_customer_accounts_password_phone` sobre `phone`, solo donde `password_hash IS NOT NULL`. Así el número identifica a quien entra con contraseña, y una cuenta solo de Google puede tener cualquier número de contacto sin bloquear a nadie.
- **`customer_identities`:** `(provider varchar(32), subject varchar(255), account_id uuid, created_at)`, con `PK_customer_identities (provider, subject)` y `FK_customer_identities_account` (`ON DELETE CASCADE`). No guarda correo, foto ni tokens.
- **`customer_sessions`:** almacén `sessions` del paquete. Columnas: `id`, `user_id` (la cuenta, sin clave foránea: la suite del paquete crea sesiones de usuarios que no existen; las sesiones de una cuenta se borran de forma explícita), `created_at`, `expires_at`, `last_active_at`, `mfa`, `metadata jsonb`, con índice por `user_id`. Las columnas exactas salen de `SessionRecord` en la tarea del almacén.
- **`customer_oidc_logins`:** almacén `oidcStates`. Guarda `state` (PK), `provider`, `nonce`, `code_verifier`, `redirect_to`, `link_user_id`, `link_session_id`, `created_at` y `expires_at`, sin clave foránea por el mismo motivo. El almacén recibe al construirse el tope de pendientes, global y no por proveedor: 100 en el módulo; en su e2e, el mismo número que `maxPending` de la suite del paquete, que guarda `maxPending + 2` y comprueba que las dos que vencen primero ya no están.
- **`customer_password_resets`:** `token_hash char(64)` (PK), `account_id` (FK en cascada), `created_by uuid NOT NULL` (sin clave foránea a `users`, como `orders.created_by`), `created_at`, `expires_at` y `used_at NULL`, con índice por `account_id`.
- **`customer_wishlist_items`:** `(account_id, product_id, created_at)`, con PK `(account_id, product_id)`, FK a la cuenta en cascada y FK a `products` en cascada.
- **`customer_carts`:** `account_id` (PK y FK en cascada), `lines jsonb NOT NULL` y `updated_at`.
- **`orders.account_id uuid NULL`:** `FK_orders_account` hacia `customer_accounts` (`ON DELETE SET NULL`) e índice `IDX_orders_account_created` sobre `(account_id, created_at DESC)`.

Dos migraciones:
- `1795100000001-CreateCustomerAccounts` crea las siete tablas.
- `1795100000002-AddOrderAccount` suma la columna a `orders`.

`docs/database.dbml` y `TABLES` de `test/docs/dbml.e2e-spec.ts` se ponen al día en la misma tarea de cada migración.

**Alternativa descartada:** meter a las clientas en `users` con roles vacíos. Rompe `StaffJwtAuth` y `RolesGuard`, obliga a inventar un correo y mezcla dos poblaciones con permisos opuestos.

### D2. El número no está verificado

No hay canal de WhatsApp para mandar un código. Por eso:
- La cuenta no se enlaza a `customers` ni a los pedidos de ese número. Si lo hiciera, cualquiera escribiría el número de otra persona y vería su historial.
- Un pedido es de una cuenta solo por `orders.account_id`, que se pone en dos casos: con la sesión abierta al pedir (D9), o al reclamar el `ultimo_pedido` del navegador (D9).
- Que dos cuentas con contraseña no compartan número sirve para entrar, no para probar que el número es suyo.
- Si alguien registró el número de otra persona, la dueña escribe a la tienda desde su WhatsApp y el equipo le manda un enlace de contraseña a ese número (D8).

### D3. La configuración raíz del paquete en un módulo de composición

`AuthenticationModule.forRootAsync` sale de `identity.module.ts` y pasa a `src/authentication/authentication-root.module.ts`, un módulo de composición al lado de `app.module.ts` y sin dominio.
- Su fábrica junta `buildStaffAuthenticationOptions` (hoy `buildAuthenticationOptions`, renombrado, en `identity/infrastructure/external/`) y `buildCustomerAuthenticationOptions` (nuevo, en `accounts/infrastructure/external/`). La fábrica inyecta `CLOCK` y se lo pasa a `buildCustomerAuthenticationOptions(settings, clock)`. `ClockModule` no es global, así que la llamada lleva `imports: [ClockModule]` e `inject: [ConfigService, CLOCK]` (`forRootAsync` acepta `imports`, del `ConfigurableModuleBuilder` de Nest).
- `allowInMemoryStorage: false` sigue en la raíz.
- Solo este módulo y `app.module.ts` importan de los dos contextos. `accounts` no importa nada interno de `identity`, salvo el decorador `@Roles` en su única ruta del personal, como ya hace `orders`. `identity` no importa nada de `accounts`.
- Cada contexto registra sus almacenes desde su propio módulo: `identity` registra `refreshTokens` y `accounts` registra `sessions` y `oidcStates`. El paquete suma las fuentes por contrato y comprueba la falta de almacenes al iniciar, después de los dos registros.

**Alternativa descartada:** que `identity` importe las opciones de `accounts`. Ataría el personal a las clientas, y un cambio de clientas obligaría a tocar `identity`.

### D4. Sesión y cookies de la API

`buildCustomerAuthenticationOptions(settings)` devuelve dos bloques.

- **`session`:**
  - `cookieName: 'clic_customer_sid'`.
  - `absoluteTtl` y `idleTtl` de `${CUSTOMER_SESSION_DAYS}d`.
  - `cookie: { secure: false, sameSite: 'lax', path: '/' }`.
  - `metadata` con el `user-agent` recortado a 200 caracteres.
  - `now: () => clock.now().getTime()`: el paquete mide el vencimiento con este reloj, así que una e2e con `FakeClock` (override de `CLOCK` en `startApp`) puede vencer una sesión.
- **`oidc`:**
  - `callbackUrl: <SHOP_PUBLIC_URL>/cuenta/entrar/:provider/regreso`.
  - `providers` como función: con las dos credenciales, `google` devuelve `{ ...google({ clientId, clientSecret }), issuer: GOOGLE_ISSUER ?? 'https://accounts.google.com', scopes: ['openid', 'profile'] }`; sin ellas, o con otro nombre, devuelve `undefined` (404).
  - `transactionTtl: '10m'`.
  - `now: () => clock.now().getTime()`, el mismo reloj que la sesión.
  - `cookie: { secure: false }`, así que la transacción viaja en `oidc_tx`.
  - Sin `redirectAfterLogin`: la tienda decide adónde va la clienta (D14).

Por qué `secure: false` y nombres sin prefijo: la API no habla con navegadores. Solo la tienda la llama, por la red interna y por `http`. La tienda copia cada cookie a una propia, con sus atributos (D14). Con `secure: true`, los nombres serían `__Host-…` y no viajarían bien por `http` entre servidores.

`scopes` sin `email`: la cuenta no guarda correo, así que no se pide.

El personal no cambia: sigue con JWT y su techo de 8 horas. Ninguna opción de `session` le toca.

### D5. Separación del personal sin depender del orden de los guards

Cuatro piezas en `shared/infrastructure/auth/customer-session.ts` (las usan `accounts` y `orders`, que no se importan entre sí):

- `CustomerPrincipal`: `{ readonly id: string; readonly kind: 'customer' }`.
- `CUSTOMER_ROUTE`: la clave de metadatos que marca una ruta de clienta.
- `CustomerSessionProvider`: clase abstracta, `extends SessionCookieProvider<CustomerPrincipal>`, con `@Inject(Reflector)` por propiedad, igual que el paquete inyecta `SessionService`. Sobrescribe `authenticate(context)`: lee la marca en el método y en la clase y, si no está, devuelve `null` antes de llamar a `super.authenticate`.
- `CustomerRoute(options?: { optional?: boolean })`: compone `SetMetadata(CUSTOMER_ROUTE, true)` con `Authenticate({ providers: [CustomerSessionProvider], optional })`.

`CustomerSessionAuth` (`accounts/infrastructure/http/customer-session-auth.provider.ts`) extiende la base, se registra con `registry.registerProvider(this, { order: 1 })` e implementa `validate(session)`: busca la cuenta por `session.userId` y devuelve `{ id, kind: 'customer' }`, o `null` si ya no existe.

Qué asegura cada lado:

- **Ruta del personal.** Sin `@CustomerRoute`, el guard corre los dos proveedores. `CustomerSessionAuth` devuelve `null` aunque la cookie sea válida, así que una clienta nunca llega como usuario: 401 `missing_credentials`, también en `GET /auth/me`. Con el token del Gerente y la cookie a la vez, gana el Gerente y la clienta no aparece.
- **Ruta de clienta.** `@CustomerRoute()` deja correr solo a `CustomerSessionProvider`, así que un token del personal cuenta como ninguna credencial: 401, o sin usuario en la variante opcional.

`POST /public/orders` deja `@Public()` y pasa a `@CustomerRoute({ optional: true })`: con `@Public()` ningún proveedor corre y la sesión no se leería. Una cookie vencida o desconocida sigue dando «sin sesión» y nunca 401. Las demás rutas públicas no cambian.

Dos e2e lo comprueban. Las dos sacan la tabla de rutas con `DiscoveryService` y los metadatos de ruta de Nest, no con el enrutador de Express:
- `test/accounts/route-separation.e2e-spec.ts` llama a cada ruta del personal con solo la cookie de una clienta.
- La misma e2e llama a cada ruta `@CustomerRoute` con solo el token del Gerente.

**Alternativa descartada (change estacionado):** un guard global que rechace después de autenticar. Depende del orden de los guards, y una ruta que solo exige estar autenticado vería a la clienta antes del rechazo.

### D6. Registro, entrada y contraseña

- **Objetos de valor y errores (dominio).** `AccountName` (1 a 80 tras recortar), `AccountPhone` (E.164, misma regla que `customers`, sin importarla), `PlainPassword` (8 a 128 caracteres; no se guarda) y `ProviderIdentity` (`provider` y `subject`, 1 a 255). Errores: `PhoneTakenError`, `IdentityTakenError`, `InvalidCredentialsError` y `PasswordRequiresPhoneError`.
- **`CustomerAccount` (entidad).** Lleva `id`, `name`, `phone`, `passwordHash` (nulo sin contraseña) y sus fechas; `hasPassword` sale de `passwordHash`. `setPassword(hash)` exige teléfono. El repositorio devuelve la entidad con el hash, que solo usan los casos de uso para verificar; `AccountResult` nunca lo lleva.
- **`SignUpCustomerUseCase`:**
  - valida los tres campos y los junta en un solo `FieldValidationError`;
  - hashea con `CustomerPasswordHasherPort` y crea con `CustomerAccountsRepository.createWithPassword`;
  - el índice único parcial decide la carrera de dos registros simultáneos: el repositorio traduce la violación a `PhoneTakenError` y el caso de uso a 422 en `phone` («Ese número ya tiene cuenta. Entra con tu contraseña o escríbenos por WhatsApp»);
  - devuelve el `AccountResult`.
- **`SignInCustomerUseCase`:**
  - busca con `findByPasswordPhone(phone)`;
  - verifica siempre con `hasher.verify(password, account?.passwordHash)`: sin cuenta pasa `undefined` y el paquete hace el mismo trabajo;
  - si no coincide, lanza `InvalidCredentialsError` (401, «El número o la contraseña no coinciden»).

  Un número mal escrito también da 401, no 422, para no distinguir casos.
- **Después del caso de uso.** El controlador llama a `CustomerSessionsPort.open(accountId)`. Su adaptador es `SignInService.signIn(id, { method: 'password' })`, que pone `Set-Cookie`.
- **`UpdateAccountUseCase`.** Nombre y teléfono. Con contraseña, un teléfono ocupado da 422 en `phone`. Sin contraseña, cualquier teléfono.
- **`ChangePasswordUseCase`.** Con contraseña exige `currentPassword` correcta (si no, 422 en `currentPassword`). Sin contraseña exige teléfono (si no, 422 en `phone` «Primero guarda tu WhatsApp») y que el número no lo use otra cuenta con contraseña. Guarda el hash y después:
  - `CustomerSessionsPort.rotateCurrent()`, que es `SignInService.rotateSession()` y devuelve el id de la sesión nueva (o `null` si el navegador no tenía sesión);
  - `closeOthers(accountId, exceptSessionId)`, que es `SessionService.revokeAll(accountId, { except: exceptSessionId })`. Sin sesión nueva, `closeAll(accountId)`.
- **`SignOutCustomerUseCase`.** Llama a `closeCurrent()`, que es `SignInService.signOut()`.
- **`CustomerSessionsPort` solo funciona completo dentro de un handler.** `SignInService` saca la petición y la respuesta de un ámbito que el interceptor del paquete abre alrededor de cada handler. Fuera de él, `signIn()` crea la sesión sin poner la cookie, `rotateSession()` da `null` y `signOut()` da `false`. Los casos de uso corren dentro del handler, así que `ChangePasswordUseCase` lo usa sin problema; las pruebas del adaptador fuera de una petición se limitan a lo que vale ahí (tarea 4.4).

Rutas de `CustomerAuthController` (`customer/auth`):
- `POST signup` y `POST login`, con `@Public()`;
- `POST logout`, con `@CustomerRoute({ optional: true })`;
- `GET :provider/login`, `GET :provider/callback` y `POST reset`, con `@Public()`.

Rutas de `CustomerAccountController` (`customer/me`), con `@CustomerRoute()`: `GET`, `PATCH` y `PUT password`.

`PublicAccountOptionsController` responde `GET /public/account-options` con `{ google: boolean }`, y la tienda lo guarda 15 s como la configuración. Las respuestas de cuenta llevan `{ id, name, phone, hasPassword, google: boolean }` y `Cache-Control: no-store`.

### D7. Google por el paquete

Rutas `GET /customer/auth/:provider/login?link=true|false` y `GET /customer/auth/:provider/callback`.
- Llaman a `OidcService.start` y `finish` y responden **JSON** `{ url }` con 200, en lugar de una redirección. Las cookies van en `Set-Cookie`, como las pone el paquete.
- La tienda las llama con `fetch`. Con JSON, `fetch` no sigue redirecciones y no hace falta `redirect: 'manual'` en ninguna llamada de cuenta.
- No se pasa `redirectTo` al paquete: `volver` es de la tienda.

`CustomerOidcResolver` (`accounts/infrastructure/external/customer-oidc.resolver.ts`) extiende `OidcAccountResolver` y se registra con `registerHandler('oidc', this)`:
- **Con `context.linkTo`:** llama a `LinkIdentityUseCase`. Una identidad de otra cuenta lanza `IdentityTakenError`, que el resolvedor traduce a `null`, y el paquete responde 403. Una identidad ya de esta cuenta da `{ id }` sin cambios.
- **Sin `linkTo`:** llama a `SignInWithIdentityUseCase`, que busca por `(provider, subject)` o crea la cuenta con `name` = `profile.name` recortado a 80 (nulo si viene vacío), sin teléfono, en una transacción. Si dos primeras entradas del mismo `subject` chocan, la PK de `customer_identities` deja una sola cuenta: la segunda relee y devuelve la que quedó.

Lo que se guarda es solo `provider`, `subject` y la cuenta. Correo, foto y tokens no salen del resolvedor.

Para las e2e, `test/support/oidc-issuer.ts` levanta con `node:http`, en `127.0.0.1` y un puerto libre:
- un emisor de prueba con discovery, JWKS (clave RS256 de `node:crypto`), `authorize` y `token`;
- `authorize` redirige con `code` o con `error=access_denied`;
- `token` firma un ID token con el `nonce` recibido y el `sub` que pide la prueba.

`GOOGLE_ISSUER` apunta a él. El paquete acepta `http` solo en loopback.

### D8. Enlace de contraseña creado por el equipo

**Crear el enlace.** `CustomerResetLinksController` (`customer-accounts/reset-links`, `@Roles('GERENTE', 'ATENCION')`, `createdBy` de `@CurrentUser()` como en `orders.controller.ts`) llama a `CreateResetLinkUseCase`:
- `AccountPhone` inválido da 422 en `phone`;
- `findByPasswordPhone`; sin cuenta con contraseña lanza `ResetAccountNotFoundError` (404, «Ese número no tiene una cuenta con contraseña»);
- `ResetTokensPort.generate()` da `{ token, hash }`: token de 32 bytes de `randomBytes` en base64url (43 caracteres) y `hash` SHA-256 en hexadecimal;
- `PasswordResetsRepository.issue({ accountId, hash, createdBy, expiresAt: now + CUSTOMER_RESET_TTL_SECONDS, now })` borra los enlaces sin usar de esa cuenta e inserta el nuevo, en una transacción;
- responde `{ url: <SHOP_PUBLIC_URL>/cuenta/nueva-clave?t=<token>, expiresAt, name, phone }`.

El token no se registra en ningún log.

**Usar el enlace.** `UseResetLinkUseCase` (`POST /customer/auth/reset`, `@Public()`, cupo `customer-signup`):
- valida `PlainPassword` (422 en `password`) y calcula el hash del token y el de la contraseña;
- llama a `PasswordResetsRepository.consume({ tokenHash, passwordHash, now })`, que en una sola transacción:
  1. `UPDATE customer_password_resets SET used_at = $now WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $now RETURNING account_id`; sin fila, termina y devuelve `null`;
  2. pone el `password_hash` de la cuenta;
  3. borra sus filas de `customer_identities`;
  4. borra sus filas de `customer_sessions`;
- con `null` lanza `ResetLinkInvalidError` (404, «El enlace venció o ya se usó. Pídenos otro por WhatsApp»).

La escritura condicional del paso 1 decide la carrera de dos usos simultáneos.

Por qué se quitan los Google: el número no está verificado. Si alguien registró el número de otra persona y le enlazó su Google, el enlace que el equipo manda al WhatsApp de la dueña deja la cuenta con una sola forma de entrar, la de ella.

El paquete no cubre este caso: `PasswordResetService` va por correo y no devuelve el enlace.

### D9. Pedidos de la cuenta

Todo vive en `orders`, que lee la cuenta del `CustomerPrincipal` de `shared` y nunca importa `accounts`.

- **Pedido con sesión.** `PlaceWebOrderCommand` suma `accountId: string | null`, que el controlador toma de `@CurrentUser()` solo si `kind === 'customer'`.
  - Después de delegar, si hay cuenta, `PlaceWebOrderUseCase` llama a `OrderAccountLinksPort.link(orderId, accountId)`: una sola escritura condicional, `UPDATE orders SET account_id = $2 WHERE id = $1 AND source = 'WEB' AND (account_id IS NULL OR account_id = $2)`.
  - El resultado (`true` si quedó enlazado o ya lo estaba) no cambia la respuesta. Una repetición desde otra cuenta recibe el pedido original y no lo mueve.
  - `PlaceOrderCommand` y su huella no cambian.
- **Reclamar.** `ClaimOrderUseCase` (`POST /customer/orders/claim { orderId }`, `@CustomerRoute()`) valida con `isOrderId` y llama a `link`. Si da `false` o el id no es válido, lanza `OrderNotFoundError` (404 `ORDER_NOT_FOUND`). Con `true` responde 200 `{ orderId }`.
- **Listar.** `ListAccountOrdersUseCase` (`GET /customer/orders?page=`, `@CustomerRoute()`, 20 por página) lee una página con `AccountOrdersReader.page(accountId, page, 20)`.
  - `page` devuelve `{ total, rows }`. Cada fila trae `id`, `number`, `status`, `deliveryMode`, `createdAt`, `expiresAt` (el menor de sus reservas `ACTIVE`, con la misma regla que `OrderDeskReader`) y sus líneas (`variantId`, `units`, `priceCents`, `status`).
  - El caso de uso pide las descripciones de todas las variantes de la página en una llamada a `LineDescriptionsPort.describe` y arma cada pedido con `publicOrderFrom(row, descriptions)`.
  - `publicOrderFrom` es la lista blanca de `toPublicOrder`, separada para que la usen las dos lecturas. Una prueba compara sus claves con las de `PublicOrderResult`.

**Por qué un puerto nuevo y no un filtro de `OrderDeskReader`.** `OrderDeskReader` es la lectura del personal: trae teléfono y nombres, grupos y búsqueda. Sumarle «por cuenta» metería un camino de clienta en una consulta que lleva datos de contacto, y una regresión los dejaría salir. `AccountOrdersReader` lee solo columnas sin datos personales y usa el índice `(account_id, created_at DESC)`. Son dos consultas: la página y sus líneas con `= ANY`.

`OrderAccountLinksPort` es un puerto aparte y no un método de `OrdersRepository`. Toda acción del ciclo del pedido pasa por `modify` (bloquea, aplica la función pura y publica eventos). Enlazar la cuenta no es parte de ese ciclo: no cambia el estado, no publica eventos y no necesita el bloqueo.

### D10. Límites

`ThrottlingModule` suma tres throttlers.

| Throttler | Variables (valor por defecto) | Cuenta | Lo cuenta |
|---|---|---|---|
| `customer-login` | `CUSTOMER_LOGIN_LIMIT` (10), `CUSTOMER_LOGIN_WINDOW_SECONDS` (600) | Por número normalizado; sin número, por IP | `CustomerLoginThrottlerGuard`, como `LoginThrottlerGuard` |
| `customer-signup` | `CUSTOMER_SIGNUP_LIMIT` (20), `CUSTOMER_SIGNUP_WINDOW_SECONDS` (600) | Por IP | `CustomerSignupThrottlerGuard`, en `signup`, `:provider/login`, `:provider/callback` y `reset` |
| `web-order-account` | `WEB_ORDER_ACCOUNT_LIMIT` (10), en `WEB_ORDER_WINDOW_SECONDS` | Por cuenta | `WebOrderThrottlerGuard` |

`WebOrderThrottlerGuard` cambia:
- `getTracker` da `web-order-account:<id>` si `request.user` es un `CustomerPrincipal`, y `web-order:<ip>` si no;
- `handleRequest` cuenta `web-order` solo sin cuenta y `web-order-account` solo con cuenta.

Esto funciona porque el guard global de autenticación corre antes que los de ruta, así que `request.user` ya está puesto.

La tienda reenvía `X-Forwarded-For` en las llamadas de cuenta, como en los pedidos.

### D11. Lista de deseos

- **`WishlistRepository` (dominio):**
  - `add(accountId, productId, now, max)` bloquea la fila de la cuenta (`SELECT … FOR UPDATE`), cuenta, inserta con `ON CONFLICT DO NOTHING` y devuelve `'ADDED' | 'ALREADY' | 'FULL'`;
  - `remove(accountId, productId)`, `has(accountId, productId)` y `list(accountId)` (ids del último guardado al primero).

  El bloqueo hace que dos guardados a la vez no pasen de 100.
- **`WishlistProductsPort` (aplicación de `accounts`):** `publishedIdBySlug(slug)` y `cards(productIds)`, que devuelve `Map<id, WishlistCard>`. `WishlistCard` es `{ readonly slug: string; readonly [key: string]: unknown }`: `accounts` no conoce la forma de la tarjeta, solo la reenvía.
- **Adaptador `CatalogWishlistProducts`** (`accounts/infrastructure/catalog/`): llama a dos casos de uso nuevos de `catalog`, como `orders` usa `customers` por `CustomersDirectoryAdapter`:
  - `FindPublishedProductIdUseCase(slug)`;
  - `ListPublicCardsUseCase({ productIds })`.

  Esos casos de uso se apoyan en dos métodos nuevos de `PublicCatalogReader`, `publishedIdBySlug` y `cardsByIds` (una consulta con `= ANY`), y arman cada tarjeta con el mismo mapeo de `ListPublicCatalogUseCase`. Así la tarjeta de la lista es la del catálogo.
- **Casos de uso:**
  - `SaveToWishlistUseCase`: sin producto publicado, 404; con `FULL`, 422 en `slug` con el mensaje del spec.
  - `RemoveFromWishlistUseCase`: resuelve con `publishedIdBySlug`. Un `slug` que no existe o que no está publicado responde 204 sin cambiar nada: el producto despublicado sigue guardado, la lista no lo muestra y vuelve a salir si se publica otra vez.
  - `IsSavedUseCase`.
  - `ListWishlistUseCase`: lista los ids y pide sus tarjetas; un producto despublicado no vuelve en las tarjetas y no sale.

`WishlistProductsPort` tiene una sola lectura por `slug`, `publishedIdBySlug`, para guardar, consultar y quitar.

### D12. Carrito guardado

- **`SavedCart` (entidad de `accounts`):**
  - hasta 50 líneas `CartLine` (`slug` y `sku` recortados, de 1 a 120 caracteres; `units` entero de 1 a 50);
  - sin SKU repetido sin distinguir mayúsculas;
  - los errores juntos en un `FieldValidationError` con `lines[i].…`.
- **`SavedCartsRepository`:** `get(accountId)` (vacío si no hay fila) y `put(accountId, cart, now)` (`INSERT … ON CONFLICT (account_id) DO UPDATE`).
- **Casos de uso y rutas:** `GetSavedCartUseCase` y `ReplaceSavedCartUseCase`, en `GET` y `PUT /customer/cart` con `@CustomerRoute()`.

La API no junta carritos ni aplica los topes de las reglas de compra: eso lo hace la tienda con `addLine` y las reglas (D14), igual que con la cookie.

### D13. Configuración

Variables nuevas de `env.schema.ts`, con su prueba y en `services/api/.env.example` sin secretos:

| Variable | Valor por defecto | Rango o forma |
|---|---|---|
| `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` | vacías (Google apagado) | las dos o ninguna |
| `GOOGLE_ISSUER` | vacía (emisor de Google) | URL absoluta |
| `SHOP_PUBLIC_URL` | `http://localhost:10012` | URL absoluta |
| `CUSTOMER_SESSION_DAYS` | 30 | 1 a 365 |
| `CUSTOMER_LOGIN_LIMIT` y `CUSTOMER_LOGIN_WINDOW_SECONDS` | 10 y 600 | 1 a 1000 y 1 a 86400 |
| `CUSTOMER_SIGNUP_LIMIT` y `CUSTOMER_SIGNUP_WINDOW_SECONDS` | 20 y 600 | 1 a 1000 y 1 a 86400 |
| `WEB_ORDER_ACCOUNT_LIMIT` | 10 | 1 a 1000 |
| `CUSTOMER_RESET_TTL_SECONDS` | 3600 | 60 a 86400 |

La dirección de regreso que se registra en Google es `<SHOP_PUBLIC_URL>/cuenta/entrar/google/regreso`.

### D14. Tienda

**Piezas puras (`apps/shop/src/lib/`), cada una con su prueba:**

- `return-to.ts`: `safeReturn(raw)` devuelve `raw` si empieza con `/` y no con `//` ni `/\`; si no, `/cuenta`.
- `account-cookies.ts`:
  - `SHOP_COOKIE_OF` traduce los nombres: `clic_customer_sid` → `cuenta` y `oidc_tx` → `cuenta_google`.
  - `shopCookiesFrom(setCookies, { secure })` lee las cookies de la API con su `Max-Age` (o `Expires`) y devuelve las de la tienda: `httpOnly`, `sameSite: 'lax'`, `path: '/'`, `secure` si el sitio es `https` y la misma duración. Una cookie de la API con duración 0 borra la de la tienda.
  - `apiCookieHeader(cookies)` arma la cabecera `cookie` hacia la API.
- `account-api.ts`: cliente de servidor de `/customer/*` y `/public/account-options`, con tiempo máximo de 8 s.
  - Cada llamada recibe `{ session, oidc, clientIp }`, manda `cookie` y `X-Forwarded-For` (solo si hay IP) y devuelve `{ status, body, cookies }` con `getSetCookie()`.
  - Lanza `AccountUnavailableError` si la API no responde.
  - `accountOptions()` guarda la respuesta 15 s.
- `cart-merge.ts`: `mergeCarts(saved, cookie, rules)` aplica `addLine` línea por línea (mismo SKU: gana la cantidad mayor) y devuelve `{ lines, dropped }`. `rules` es `{ maxPairs, maxLines } | null`: con `null` (`checkout-rules.ts` nunca pudo leer las reglas) junta con los límites de forma del carrito, 50 líneas y 50 unidades por línea, sin tope de pares; no se pierde nada, y `/carrito` y la API aplican las reglas reales después.
- `finish-sign-in.ts`: `finishSignIn(ctx)`. Corre en orden, cada paso en su propio `try`:
  1. guardar la cookie `cuenta`;
  2. juntar el carrito (`GET` y `PUT /customer/cart`, y la cookie copia);
  3. reclamar `ultimo_pedido`;
  4. guardar `deseo_pendiente` y borrarlo;
  5. devolver `safeReturn(volver)`.

  Un paso que falla se anota en el registro del servidor sin datos personales y no corta los siguientes.

**Cookies propias.**
- `cuenta`: la sesión.
- `cuenta_google`: la transacción, 10 min.
- `cuenta_volver`: 10 min, el destino durante la entrada con Google.
- `deseo_pendiente`: 10 min, el `slug`.
- `cuenta_aviso`: un solo uso.

Todas son `httpOnly`, `sameSite=lax`, ruta `/` y `secure` en `https`.

**Navegación.** El middleware deja `locals.signedIn` (`true` si existe la cookie `cuenta`), sin llamar a la API; `env.d.ts` lo declara y `testLocals` lo pone en `false`. `StoreHeader.astro` suma `AccountNavLink.astro`: icono `user` de 44 px, nombre accesible «Cuenta», enlace a `/cuenta`, igual para todos. En el teléfono la cabecera queda con logo, lupa y cuenta. La barra inferior no cambia.

**Páginas (`src/pages/cuenta/`):**
- `entrar.astro` (`GET` y `POST`): «Entrar con Google» si `accountOptions().google`; aviso de `cuenta_aviso`.
- `crear.astro` (`GET` y `POST`): normaliza con `toE164Bo` y muestra los 422 junto al campo.
- `entrar/google.astro`:
  - `GET` para entrar: guarda `cuenta_volver`, pide `{ url }` a la API, guarda `cuenta_google` y responde 303 a Google.
  - `POST` para conectar desde «Mis datos»: lo protege `checkOrigin`, porque el paquete solo rechaza `Sec-Fetch-Site: cross-site` en la petición que le llega, y la tienda no lo reenvía.
- `entrar/google/regreso.astro`: reenvía la consulta, `cuenta_google` y, si existe, `cuenta`.
  - Con 200 borra `cuenta_google` y corre `finishSignIn`.
  - Si venía de conectar, vuelve a `/cuenta/datos` con aviso.
  - Con 400, 401 o 502 vuelve a `/cuenta/entrar` con «No se pudo entrar con Google»; con 403, a `/cuenta/datos` con «Ese Google ya está en otra cuenta».
- `index.astro`: sin sesión, 303 a `/cuenta/entrar?volver=/cuenta`. Si la API responde 401, borra `cuenta` y hace lo mismo.
- `datos.astro`: tres formularios `POST` con `accion` (`datos`, `clave`, `google`).
- `pedidos.astro`: paginación `?pagina=`.
- `deseos.astro`: `GET` lista; `POST` con `accion` `guardar` o `quitar`, más `slug` y `volver`.
- `nueva-clave.astro`: `GET` sin API; `POST` usa el enlace.
- `salir.astro`: solo `POST`. Llama a `logout`, borra `cuenta` y la cookie del carrito y responde 303 a `/`.

Todas responden `Cache-Control: private, no-store` y `noindex`, y `nueva-clave` además `Referrer-Policy: no-referrer`.

**Carrito con sesión.** Con `signedIn`:
- `carrito.astro` lee y escribe `GET`/`PUT /customer/cart`, aplica `agregar`, `cambiar` y `quitar` sobre el carrito de la cuenta y deja la misma lista en la cookie.
- Si la API responde 401, borra `cuenta` y sigue con la cookie.
- Al confirmar, vacía los dos como hoy.
- `placeWebOrder` suma la opción `session`.
- Con sesión, el formulario llega con `name` y `phone` de `GET /customer/me`, el teléfono mostrado con `localBoPhone(e164)`, función nueva de `phone.ts` (`+59171234567` da `7123 4567`; otro país, el número tal cual). Si la cuenta no tenía teléfono, después del pedido manda `PATCH /customer/me { phone }` y espera esa llamada dentro de un `try`, con un tiempo máximo de 2 s; un fallo o el tiempo agotado no cambian la respuesta del pedido.

**Invitaciones.** `AccountInvite.astro`: bloque secundario sin sesión en `/carrito` y `/pedido/<id>`, con «Crea tu cuenta» hacia `/cuenta/crear?volver=<página>`.

**Detalle.** `SaveToListForm.astro`, botón secundario debajo del bloque `data-live="cta"`.
- Con `signedIn` pregunta `GET /customer/wishlist/<slug>` y responde `Cache-Control: private, no-store`.
- Sin sesión el formulario va a `/cuenta/deseos` con `accion=guardar`, que guarda `deseo_pendiente` y lleva a `/cuenta/entrar?volver=/p/<slug>`.
- La respuesta del detalle sin cookie no cambia.

**`robots.txt`** suma `Disallow: /cuenta`.

**`check:proxy`** suma tres comprobaciones contra el servidor construido. La API de mentira responde `POST /customer/auth/login` con `Set-Cookie: clic_customer_sid=abc; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax` y guarda lo que recibe:
1. `POST /cuenta/entrar` con `volver=/p/sandalia-mia`, detrás del proxy `https`, responde 303 a `/p/sandalia-mia` con `cuenta=abc; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax; Secure`.
2. El mismo envío con `volver=https://otro.sitio` responde 303 a `/cuenta`.
3. `GET /cuenta/pedidos` con `cuenta=abc` llega a la API con `cookie: clic_customer_sid=abc` y el `X-Forwarded-For` de la clienta.

### D15. Panel

- **`src/lib/session.ts`.** `Permission` suma `'accounts:reset'` (`GERENTE`, `ATENCION`). `allLinks` suma `{ href: '/cuentas', label: 'Cuentas', icon: 'key' }` con ese permiso.
- **Proxy.** `src/lib/proxy-paths.ts` (de `web-order-flow`) acepta `customer-accounts/reset-links` exacto.
- **`src/lib/phone.ts`.** Copia `toE164Bo` de la tienda con su prueba. Los proyectos no comparten código.
- **`src/pages/cuentas.astro`.** Sin el permiso, redirige al inicio. Lleva la isla `ResetLinkForm.tsx`:
  - campo «WhatsApp de la clienta», «Crear enlace», el resultado en una región `aria-live="polite"`, «Copiar» (portapapeles) y «Enviar por WhatsApp» (`wa.me` con el número sin `+` y un mensaje de dos líneas, con la dirección sola en la última y nada después, para que WhatsApp no sume un signo al enlace: «Hola <nombre>, con este enlace creas tu contraseña nueva. Vence a las HH:MM.» y en la línea siguiente `<url>`);
  - junto a «Copiar» y «Enviar por WhatsApp», el aviso «Mándalo solo al WhatsApp de la cuenta. Quien tenga el enlace puede entrar»;
  - un 404 va junto al campo.

### Ubicación de cada pieza

| Pieza | Capa | Archivo |
|---|---|---|
| `CustomerAccount`, `SavedCart`, `CartLine` | domain | `accounts/domain/entities/` |
| `AccountName`, `AccountPhone`, `PlainPassword`, `ProviderIdentity` | domain | `accounts/domain/value-objects/` |
| `CustomerAccountsRepository`, `PasswordResetsRepository`, `WishlistRepository`, `SavedCartsRepository` | domain (puertos) | `accounts/domain/*.repository.port.ts` |
| Errores de cuentas | domain | `accounts/domain/errors/account.errors.ts` |
| `CustomerPasswordHasherPort`, `CustomerSessionsPort`, `ResetTokensPort`, `WishlistProductsPort` | application (puertos) | `accounts/application/ports/` |
| Casos de uso de D6, D7, D8, D11 y D12 | application | `accounts/application/use-cases/` |
| Comandos y resultados | application | `accounts/application/dtos/` |
| Repositorios TypeORM, entidades ORM y almacenes del paquete | infrastructure | `accounts/infrastructure/persistence/` |
| `PackageCustomerPasswordHasher`, `PackageCustomerSessions`, `RandomResetTokens`, `CustomerOidcResolver`, `buildCustomerAuthenticationOptions` | infrastructure | `accounts/infrastructure/external/` |
| `CatalogWishlistProducts` | infrastructure | `accounts/infrastructure/catalog/` |
| Controladores, `CustomerSessionAuth` y guards de límite | infrastructure | `accounts/infrastructure/http/` |
| `CustomerPrincipal`, `CUSTOMER_ROUTE`, `CustomerSessionProvider`, `CustomerRoute` | shared | `shared/infrastructure/auth/customer-session.ts` |
| Módulo raíz del paquete | composición | `src/authentication/authentication-root.module.ts` |
| `OrderAccountLinksPort`, `AccountOrdersReader` | domain (puertos de `orders`) | `orders/domain/` |
| `ClaimOrderUseCase`, `ListAccountOrdersUseCase`, `publicOrderFrom` | application de `orders` | `orders/application/` |
| `SqlOrderAccountLinks`, `SqlAccountOrdersReader`, `CustomerOrdersController` | infrastructure de `orders` | `orders/infrastructure/` |
| `FindPublishedProductIdUseCase`, `ListPublicCardsUseCase` | application de `catalog` | `catalog/application/use-cases/` |

### Pruebas de contrato por puerto

| Puerto | Implementación | Fake | Contrato |
|---|---|---|---|
| `CustomerAccountsRepository` | `TypeOrmCustomerAccountsRepository` | `InMemoryCustomerAccounts` | `customerAccountsContract` (fake y Postgres) |
| `PasswordResetsRepository` | `TypeOrmPasswordResetsRepository` | `InMemoryPasswordResets` | `passwordResetsContract` |
| `WishlistRepository` | `TypeOrmWishlistRepository` | `InMemoryWishlist` | `wishlistContract` |
| `SavedCartsRepository` | `TypeOrmSavedCartsRepository` | `InMemorySavedCarts` | `savedCartsContract` |
| `CustomerPasswordHasherPort` | `PackageCustomerPasswordHasher` | `FakePasswordHasher` | `passwordHasherContract` (los dos en `*.spec.ts`) |
| `ResetTokensPort` | `RandomResetTokens` | `FakeResetTokens` | `resetTokensContract` (los dos en `*.spec.ts`) |
| `CustomerSessionsPort` | `PackageCustomerSessions` | `FakeCustomerSessions` | fake con `customerSessionsContract` en `*.spec.ts`; el adaptador, por las e2e de rutas 7.1 y 7.2 y la e2e corta de 4.4 (el contrato no corre contra el paquete fuera de una petición, D6) |
| `WishlistProductsPort` | `CatalogWishlistProducts` | `FakeWishlistProducts` | `wishlistProductsContract` con `publishedIdBySlug` y `cards` (fake; adaptador contra Postgres) |
| `sessions`, `oidcStates` del paquete | `TypeOrmCustomerSessionStore`, `TypeOrmCustomerOidcStateStore` | los del paquete en memoria | `authenticationStoreContract` con `concurrent: true` y `maxPending` |
| `OrderAccountLinksPort` | `SqlOrderAccountLinks` | `FakeOrderAccountLinks` | `orderAccountLinksContract` |
| `AccountOrdersReader` | `SqlAccountOrdersReader` | `InMemoryAccountOrdersReader` | `accountOrdersReaderContract` |
| `PublicCatalogReader` (dos métodos nuevos) | `SqlPublicCatalogReader` | su fake | el contrato existente, ampliado |

En cada contrato contra Postgres van primero los casos que siembran y leen.

## Risks / Trade-offs

- **[Número sin verificar y cuenta ocupada por otra persona]** → Alguien registra el número de otra y la dueña no puede crear su cuenta con contraseña. Mitigación: el mensaje del 422 la manda a escribir a la tienda; el equipo crea el enlace para ese número (D8), que deja la cuenta con la contraseña de la dueña, sin Google ajenos y sin sesiones abiertas. Como la cuenta no trae pedidos por número (D2), quien ocupó el número no vio nada de ella.
- **[Dos cuentas para la misma persona]** → Entrar con número y otro día con Google sin conectarlo da dos cuentas, con historiales separados. Aceptado y especificado. «Mis datos» ofrece «Conectar Google» y la página de entrar explica las dos formas.
- **[Cuenta creada para saltarse el límite]** → Una cuenta no cuenta por IP. Mitigación:
  - límite por cuenta (10 en 10 minutos);
  - registro limitado por IP (20 en 10 minutos);
  - el tope de 2 pares apartados por teléfono sigue para todo pedido web;
  - los dos límites se suben o bajan sin tocar código.
- **[Sesión robada en un teléfono compartido]** → La sesión dura 30 días. Mitigación:
  - cerrar sesión borra la cookie de sesión y la del carrito;
  - cambiar la contraseña cierra las demás sesiones;
  - el enlace del equipo las cierra todas;
  - la cookie es `httpOnly`;
  - las páginas de cuenta no se guardan en caché.
- **[Paquete 0.1.x]** → Su forma puede cambiar entre versiones menores. Mitigación: la versión queda fija en el lockfile; los almacenes pasan la suite oficial con concurrencia; la separación del personal y Google tienen e2e propias que fallan ante un cambio de comportamiento. Una subida del paquete corre esas e2e antes de entrar.
- **[`POST /public/orders` deja `@Public()`]** → Ahora el guard corre en esa ruta. Una caída del almacén de sesiones daría 500 a un pedido con cookie. Mitigación: la tienda manda la cookie solo si la tiene; sin cookie el proveedor no lee el almacén; una e2e comprueba que sin cookie y con una cookie desconocida el pedido se crea igual.
- **[El token del enlace viaja en la dirección]** → Va en la consulta (`?t=`), así que queda en el historial del navegador y en los registros del proxy. Mitigación: un solo uso, 60 minutos, `Referrer-Policy: no-referrer`, `no-store`, y el `GET` no lo gasta. Alternativa descartada: llevarlo en el fragmento (`#`), que exige JavaScript.
- **[Juntar el carrito falla al entrar]** → Si la API no responde al leer o guardar el carrito en ese paso, las líneas que estaban solo en la cookie se reemplazan por el carrito de la cuenta en el siguiente `/carrito`. Aceptado: la API acaba de responder la entrada, el fallo queda en el registro y la clienta puede agregar el par otra vez. Alternativa descartada: juntar en cada visita a `/carrito`, que haría reaparecer en un navegador lo que ella quitó en otro.
- **[Enlace mandado a quien no es la dueña]** → Con «Copiar», alguien del equipo puede pegar el enlace en el chat de quien lo pide desde otro número, y quien lo recibe entra a la cuenta. Mitigación: «Enviar por WhatsApp» abre siempre el chat del número de la cuenta, la pantalla lo avisa junto a «Copiar», el enlace vale 60 minutos y una sola vez, y `created_by` deja quién lo creó.
- **[Entrada bloqueada por intentos ajenos]** → El límite de entrada cuenta por número: 10 intentos fallidos de un tercero dejan a la dueña sin entrar con contraseña durante la ventana. Aceptado, igual que la entrada del personal (por correo): la ventana es de 10 minutos, el límite se cambia sin tocar código, Google sigue disponible si lo conectó y comprar no exige cuenta.
- **[Cookies de la API sin `Secure`]** → Solo viajan entre servidores por la red interna. El navegador recibe las de la tienda, con `Secure` en `https`, que `check:proxy` comprueba.
- **[El detalle varía con sesión]** → Con la cookie de sesión, el detalle responde `Cache-Control: private, no-store` y no se guarda en una caché compartida. Sin cookie, la respuesta es la de siempre.
- **[`orders` con una clave foránea a `customer_accounts`]** → Es una dependencia de esquema entre contextos, como la de `orders.customer_id`. Borrar una cuenta, cuando exista, deja sus pedidos sin cuenta (`ON DELETE SET NULL`).

## Migration Plan

1. Correr las migraciones `1795100000001` y `1795100000002`. Solo crean tablas y una columna nula, así que no hace falta parar nada.
2. Desplegar la API con Google apagado, `SHOP_PUBLIC_URL` con el dominio de la tienda y los demás valores por defecto. Comprobar `GET /public/account-options` → `{ google: false }`.
3. Desplegar la tienda y el panel. Pasar `check:proxy` contra la tienda construida con `SITE_URL`.
4. Google, cuando el dueño lo decida:
   1. En Google Cloud Console, con la cuenta del dueño, crear un proyecto y configurar la pantalla de consentimiento (nombre «Clic Moda», correo de soporte, dominio de la tienda). Ámbitos: solo `openid` y `profile`.
   2. Crear un ID de cliente OAuth de tipo «Aplicación web» con la URI de redirección autorizada `<SHOP_PUBLIC_URL>/cuenta/entrar/google/regreso`. Para probar en local, sumar `http://localhost:10012/cuenta/entrar/google/regreso`; Google acepta `http://localhost`.
   3. Poner `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` solo en el `.env` de la API (en producción, en las variables de Coolify), nunca en el repositorio, y reiniciar la API.
   4. Comprobar `GET /public/account-options` → `{ google: true }` y entrar una vez con una cuenta de prueba.
   5. Publicar la app en la pantalla de consentimiento. Mientras esté en prueba, solo entran los usuarios de prueba.
5. **Vuelta atrás.**
   - Apagar Google quitando las dos variables.
   - Volver al código anterior de la tienda, que no muestra «Cuenta».
   - Volver al código anterior de la API, que ignora `orders.account_id`.

   Las tablas pueden quedarse sin uso. El `down` de las migraciones borra las tablas y la columna, y con ellas las cuentas.

## Open Questions

- **Borrado de cuenta.** Cómo se atiende un pedido de borrado antes de abrir al público: quién lo recibe, en qué plazo, qué se borra (cuenta, lista, carrito, identidades y sesiones) y qué queda (los pedidos, sin cuenta, por contabilidad). Tampoco está decidido cuánto se conserva una cuenta que deja de usarse. Este change no lo construye, pero hay que fijarlo antes de producción.
- **Credenciales de Google.** A nombre de quién se registra la app y con qué dominio de producción.

## Para los changes siguientes

- `whatsapp-channel`: con el canal oficial se puede verificar el número con un código y, ya verificado, traer a la cuenta los pedidos de ese número.
- `sales-agent`: el agente puede ofrecer crear la cuenta y nunca la crea por la clienta.
- Unir dos cuentas, borrar la cuenta desde la tienda, direcciones y avisos: en changes posteriores.

## Diferencias con el roadmap

`openspec/ROADMAP.md` sacó las cuentas del plan («Qué pasó con el plan anterior», rebanada 3) y lista «Cuentas con Google o TikTok» y «favoritos» en «Fuera de alcance». Por decisión del dueño del 2026-12-08, este change trae las cuentas (sin TikTok), la lista de deseos, el historial y el carrito guardado, y se aplica después de `web-order-flow`. La última tarea del change pone el roadmap al día.
