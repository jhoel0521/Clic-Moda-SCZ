# Design

## Resumen

- La clienta crea su cuenta con su correo y una contraseña, o entra con Google. Las dos formas llevan a la misma cuenta, porque el correo es el mismo.
- Después completa su perfil: nombre y WhatsApp. Comprar nunca lo exige; solo las páginas de «Mi cuenta» lo piden.
- El WhatsApp no se verifica con un mensaje. Cuando ella escribe a la tienda desde ese número, alguien del equipo lo valida a mano en el panel. Validado, su historial suma los pedidos que hizo antes con ese número.
- Si olvida su contraseña, el equipo le crea en el panel un enlace de un solo uso y se lo manda a su WhatsApp.
- La cuenta guarda su historial de pedidos, su lista de deseos y su carrito.
- Una cuenta aparta como máximo 2 pares a la vez, igual que un teléfono, y el tope global de la web sigue valiendo.
- Hay una página `/privacidad`. El Gerente borra una cuenta cuando ella lo pide por WhatsApp.
- Queda para una etapa 2: registrarse por WhatsApp y validar el número sin una persona, cuando exista el canal oficial.

## Context

Hoy comprar no exige cuenta (decisión del 2026-12-02) y el pedido web de `web-order-flow` no tiene a quién pertenecer: la clienta vuelve a su pedido solo por el enlace secreto o por la cookie `ultimo_pedido`. El 2026-12-08 el dueño pidió cuentas: «para tener mi cuenta, historial de compra, lista de deseo y guardar mi carrito». Ese mismo día fijó el modelo: el correo identifica la cuenta, el WhatsApp va en el perfil y el equipo lo valida a mano, porque validarlo por mensaje es caro y el canal oficial todavía no existe.

Los encabezados `## Context`, `## Goals / Non-Goals`, `## Decisions`, `## Risks / Trade-offs`, `## Migration Plan` y `## Open Questions` son los del formato de OpenSpec y quedan en inglés.

### Términos

- **Cuenta:** la cuenta de una clienta, en la tabla `customer_accounts`. No es un usuario del personal ni la fila de `customers` que registra el teléfono de un pedido.
- **Correo normalizado:** el correo recortado y en minúsculas (`normalizeEmail`).
- **Correo verificado:** el que Google afirmó como verificado. La cuenta guarda cuándo (`email_verified_at`); es nulo hasta entonces.
- **Perfil completo:** la cuenta tiene nombre y WhatsApp.
- **WhatsApp validado:** el número que una persona del equipo marcó como de esa clienta, con fecha y autor.
- **Sesión de clienta:** la sesión del paquete `@nestjs/authentication` en la cookie `clic_customer_sid` de la API, que la tienda guarda en su cookie `cuenta`.
- **Ruta del personal / ruta de clienta:** ver D8.
- **Enlace de contraseña:** el enlace de un solo uso que crea el equipo (D10).

### Estado verificado

Las rutas van desde la raíz del repositorio.

**Código actual (2026-12-08).**
- `identity` es solo del personal: `users` exige correo, `StaffJwtAuth` (`JwtBearerProvider`, `order` 0) rechaza al usuario sin roles y `RolesGuard` corre después de los guards globales. `services/api/src/identity/identity.module.ts` arma `AuthenticationModule.forRootAsync` y registra el almacén `refreshTokens`.
- `LoginThrottlerGuard` (`services/api/src/identity/infrastructure/http/login-throttler.guard.ts`) cuenta cada intento por correo recortado y en minúsculas, o por IP sin correo.
- El filtro `services/api/src/shared/infrastructure/http/domain-error.filter.ts` traduce `ValidationError` a 400, `FieldValidationError` a 422 con `issues`, `UnauthenticatedError` a 401, `ForbiddenError` a 403, `NotFoundError` a 404 y `ConflictError` a 409. El cuerpo lleva solo `statusCode`, `error` (el código), `message` e `issues`.
- `orders` guarda con SQL a mano (`services/api/src/orders/infrastructure/persistence/order.rows.ts`, `typeorm-orders.repository.ts`): no hay entidad ORM de `orders`. `requestHashOf` (`services/api/src/orders/application/support/order-request.ts`) arma la huella campo por campo, así que un campo nuevo del comando no la cambia.
- `PublishedProduct` (`services/api/src/catalog/domain/public-catalog.reader.port.ts`) no tiene `id`. `PublicCatalogReader` tiene `list`, `findBySlug`, `filters` y `slugs`, sin fake ni contrato: solo `StubReader` dentro de `services/api/src/catalog/application/use-cases/public-catalog.use-cases.spec.ts`. `toCard` y `resolvePhotos` viven en `services/api/src/catalog/application/support/to-public.ts`.
- `apps/shop/src/test/api-stub.ts` responde solo a `/store-settings` y `/public/catalog*`.
- `apps/admin/src/layouts/AdminLayout.astro` arma `allLinks` con `managerOnly` y filtra con `can(session, 'catalog:write')`.
- El script del escaneo de secretos es `pnpm secrets:scan`.

**Paquete `@nestjs/authentication` 0.1.5 (`services/api/node_modules/@nestjs/authentication/dist`).**
- El guard global corre los proveedores en orden ascendente y gana el primero que da usuario. `@Authenticate({ providers })` deja correr solo esos proveedores y fija `public: false`; con `@Public()` no corre ninguno. Dos proveedores no comparten `order`.
- `SessionCookieProvider.authenticate()` da `null` con una cookie ausente, vencida o desconocida. El nombre se fija con `session.cookieName`; con `cookie.secure: false` no lleva prefijo.
- `OidcService.finish` responde 400 si el estado no coincide, es desconocido o vencido, o si la clienta canceló; 401 si la verificación falla; 502 si el proveedor no responde; y **403 si el resolvedor devuelve `null`** (`oidc/oidc.service.js`). La cookie de transacción es `oidc_tx` con `cookie.secure: false`. `oidc.providers` como función devuelve `undefined` para 404.
- `OidcProfile` trae `email` y `emailVerified`, que es `true` solo si el proveedor lo afirmó (`interfaces/oidc-provider.interface.d.ts`). Los ámbitos por defecto son `openid email profile`. El propio paquete avisa: unir por correo solo es seguro si los dos lados lo verificaron.
- El cliente OIDC lanza con un emisor vacío (`oidc/oidc.client.js`).
- `SessionStore.createSession` y `OidcStateStore.saveOidcState` son el lugar para borrar las filas vencidas. Los almacenes devuelven los campos opcionales ausentes, nunca `null`.
- `AuthenticationStorage` exige almacenes registrados al arrancar solo cuando `refusesInMemory()`, que pide `NODE_ENV=production` (`storage/authentication.storage.js`). En las e2e, un almacén sin registrar cae en memoria sin avisar.
- `@nestjs/authentication/testing` exporta `authenticationStoreContract(create, { contracts, concurrent, maxPending })`, que **devuelve casos** `{ name, contract, run() }`.
- `SignInService` saca la petición del ámbito del interceptor del paquete: fuera de un handler, `signIn()` no pone la cookie y `rotateSession()` da `null`.

**Lo que deja `web-order-flow` (todavía no está en el código; se comprueba en `openspec/changes/web-order-flow/`).** Ver el Anexo A.

## Goals / Non-Goals

**Goals:**
- Cuenta con correo y contraseña, o con Google, que lleva a la misma cuenta.
- Perfil con WhatsApp, validado a mano por el equipo, que trae los pedidos de ese número.
- Historial, lista de deseos y carrito guardado.
- Una sesión de clienta que nunca abre rutas del personal.
- Una política de privacidad y un borrado de cuenta.

**Non-Goals:** verificar el correo con un mensaje (la tienda no manda correos), registrarse o validar el número por WhatsApp (etapa 2), TikTok, enlaces mágicos, segundo factor, conectar Google desde «Mis datos», cambiar el correo, unir dos cuentas, borrar la cuenta desde la tienda, direcciones, avisos, reseñas y puntos.

## Decisions

### D1. Contexto `accounts` y sus tablas

`accounts` es un contexto nuevo con sus tres capas (Anexo B). No usa `users` ni `customers`. Una migración, `1795100000001-CreateCustomerAccounts`, crea:

- **`customer_accounts`:** `id`, `email`, `email_verified_at`, `name`, `phone`, `phone_validated_at`, `phone_validated_by` (uuid del personal, sin clave foránea, como `orders.created_by`), `password_hash`, `google_subject`, `created_at`, `updated_at`. Índices únicos: el correo, `google_subject` y un índice parcial sobre `phone` solo donde `phone_validated_at` no es nulo (`UQ_customer_accounts_validated_phone`). Un `CHECK` exige que la fecha y el autor de la validación vayan juntos y con número.
- **`customer_sessions`** y **`customer_oidc_logins`:** los almacenes `sessions` y `oidcStates` del paquete, con las columnas de `SessionRecord` y `OidcTransaction`, sin clave foránea (la suite del paquete crea sesiones de usuarios que no existen).
- **`customer_password_resets`:** el hash del token, la cuenta (en cascada), quién lo creó, el vencimiento y cuándo se usó.
- **`customer_wishlist_items`** y **`customer_carts`:** la lista (cuenta y producto, en cascada a los dos) y el carrito (una fila por cuenta, `lines` en `jsonb`).
- **`orders.account_id`:** nula, con clave foránea `ON DELETE SET NULL` y un índice por cuenta y fecha.

Las columnas, los nombres de las restricciones y el `down` están en la tarea de la migración.

Por qué una sola migración: las tablas y la columna de `orders` se despliegan juntas y se vuelven atrás juntas. Por qué `google_subject` es una columna: hay un solo proveedor; la etapa 2 suma WhatsApp, no otro OIDC.

**Alternativa descartada:** meter a las clientas en `users`; rompe `StaffJwtAuth` y `RolesGuard` y mezcla dos poblaciones con permisos opuestos. **Alternativa descartada:** una tabla genérica de identidades `(provider, subject)`; suma una tabla, una entidad y una carrera para un solo proveedor. **Alternativa descartada:** dos migraciones; no hay un estado útil entre las dos.

### D2. El correo identifica la cuenta

- El correo se guarda normalizado, con un máximo de 254 caracteres y una comprobación simple de forma (`texto@texto.texto`, sin espacios). Es único.
- Correo repetido al registrarse: 422 en `email` con «Ese correo ya tiene cuenta. Entra con tu contraseña o con Google». Esto deja saber qué correos tienen cuenta; se acepta (Risks). El error de entrar sigue siendo genérico.
- El correo no se verifica con un mensaje: la tienda no tiene servicio de correo. Solo Google lo verifica (D4).
- El correo no se puede cambiar en este plan.

**Alternativa descartada:** el número de WhatsApp como identificador; con números sin verificar, quien registra primero un número ajeno bloquea a su dueña, y validar cada número por mensaje es caro (decisión del dueño, 2026-12-08). **Alternativa descartada:** un mensaje genérico al registrarse; la clienta mayor que olvidó que ya tenía cuenta no sabría qué hacer.

### D3. Registro en dos pasos y perfil

1. Correo y contraseña (8 a 128), o Google. La cuenta existe y la sesión queda abierta.
2. «Completa tu perfil» (`/cuenta/perfil`): nombre (1 a 80 tras recortar) y WhatsApp (E.164, la tienda normaliza con `toE164Bo`). Con Google el nombre llega escrito.

Mientras el perfil no esté completo, `/cuenta`, `/cuenta/datos`, `/cuenta/pedidos` y `/cuenta/deseos` llevan a `/cuenta/perfil?volver=<página>`. No lo piden entrar, crear, Google, el perfil, la contraseña nueva ni salir. `/cuenta/perfil` ofrece «Ahora no», que lleva a `volver`. Comprar nunca lo exige.

Un WhatsApp sin validar puede repetirse entre cuentas. Cambiarlo quita su validación y borra los enlaces de contraseña sin usar de la cuenta (el enlace se mandó al número viejo); los pedidos ya enlazados se quedan.

**Alternativa descartada:** pedir nombre y WhatsApp en el mismo formulario del registro; Google no los trae, así que igual haría falta el segundo paso. **Alternativa descartada:** exigir el perfil para comprar; la regla del dueño es que nunca se exige una cuenta para comprar.

### D4. Google

- Ámbitos `openid email profile`. `CustomerOidcResolver` devuelve `null` si `profile.emailVerified` es falso, y el paquete responde 403.
- `SignInWithGoogleUseCase({ subject, email, name })` busca en este orden:
  1. por `google_subject`: abre esa cuenta;
  2. por correo normalizado:
     - sin cuenta: la crea con el correo verificado, el nombre de Google (recortado a 80, nulo si viene vacío) y sin WhatsApp;
     - cuenta con el correo verificado: le suma el Google;
     - cuenta con el correo nunca verificado (creada con contraseña): **Google gana**. En una transacción, le suma el Google, marca el correo como verificado, quita la contraseña, borra el WhatsApp y su validación, borra sus sesiones y sus enlaces de contraseña sin usar. Conserva carrito, lista y pedidos;
     - cuenta con otro `google_subject` para el mismo correo: rechaza (`null`, 403).
- Dos primeras entradas a la vez: el índice único decide; la que pierde vuelve a leer y abre la cuenta que quedó.
- Se guardan el correo y el identificador. No se guardan foto ni tokens.

Por qué Google gana: alguien pudo registrar ese correo antes que su dueña. Con esto el intruso pierde la entrada y no puede pedir un enlace de contraseña a su número, porque el WhatsApp se borró.

**Alternativa descartada:** pedir la contraseña para unir; más pantallas, y la dueña no la conoce si otra persona registró su correo. **Alternativa descartada:** vaciar la cuenta entera; castiga a la clienta legítima que se registró con contraseña y después usa Google. **Alternativa descartada:** conectar Google desde «Mis datos» (flujo `link` del paquete); el dueño no lo pidió y Google ya llega a la misma cuenta por el correo.

### D5. WhatsApp validado a mano

- En «Cuentas» del panel, Gerente y Atención buscan la cuenta por correo o por número y tocan «Validar WhatsApp». La pantalla dice «Valídalo solo si esta persona te escribió desde ese número».
- `ValidateWhatsAppUseCase` marca el número como validado, con fecha y autor. Un número validado es único: si otra cuenta lo tiene validado, `PhoneAlreadyValidatedError` (409 `PHONE_ALREADY_VALIDATED`), con el correo de esa cuenta en el mensaje, porque el filtro de errores solo manda `message`. El índice único parcial decide la carrera.
- Después pide a `orders`, por `PhoneOrdersPort`, que enlace a la cuenta los pedidos `WEB` sin cuenta hechos con ese número **que existen en ese momento**, y responde cuántos.
- Validar otra vez la misma cuenta y el mismo número responde 200 y vuelve a correr el enlace. Por eso, si el enlace falla después de validar, la ruta responde 500 y la persona del equipo vuelve a tocar «Validar».
- `PhoneOrdersPort` lo implementa `OrdersPhoneLinks` (`services/api/src/accounts/infrastructure/orders/orders-phone-links.adapter.ts`), que llama a `LinkWebOrdersByPhoneUseCase`, exportado por `OrdersModule`. Es el mismo patrón que `orders` usa con `customers` (`CustomersDirectoryAdapter`). `orders` sigue sin importar nada de `accounts`.

**Alternativa descartada:** validar con un código por WhatsApp; necesita el canal oficial (etapa 2). **Alternativa descartada:** que `accounts` actualice `orders` con SQL propio; un contexto escribiría las tablas de otro. **Alternativa descartada:** enlazar cada pedido nuevo sin sesión del número validado; el pedido sin sesión puede llevar cualquier número, y la clienta con cuenta pide con sesión.

### D6. La configuración raíz del paquete en un módulo de composición

`AuthenticationModule.forRootAsync` sale de `identity.module.ts` y pasa a `services/api/src/authentication/authentication-root.module.ts`, un módulo sin dominio junto a `app.module.ts`.
- Su fábrica junta `buildStaffAuthenticationOptions` (hoy `buildAuthenticationOptions`, en `identity/infrastructure/external/authentication.options.ts`) y `buildCustomerAuthenticationOptions(settings, clock)` (nueva). Lleva `imports: [ClockModule]` e `inject: [ConfigService, CLOCK]`, porque `ClockModule` no es global.
- `allowInMemoryStorage: false` sigue en la raíz.
- Cada contexto registra sus almacenes desde su módulo: `identity` registra `refreshTokens`; `accounts`, `sessions` y `oidcStates`.
- `accounts` no importa nada interno de `identity`, salvo el decorador `@Roles` en sus rutas del personal, como `orders`. `identity` no importa nada de `accounts`.

**Alternativa descartada:** que `identity` importe las opciones de `accounts`; un cambio de clientas obligaría a tocar el personal.

### D7. Sesión y cookies de la API

`buildCustomerAuthenticationOptions(settings, clock)` devuelve dos bloques:
- **`session`:** `cookieName: 'clic_customer_sid'`; `absoluteTtl` e `idleTtl` de `'30d'`, así que la sesión vence 30 días después de abrirse, se use o no; `cookie: { secure: false, sameSite: 'lax', path: '/' }`; `metadata` con el `user-agent` recortado a 200 caracteres; `now: () => clock.now().getTime()`.
- **`oidc`:** `callbackUrl` `<SHOP_PUBLIC_URL>/cuenta/:provider/regreso`; `providers` como función (D4, D15); `transactionTtl: '10m'`; el mismo `now`; `cookie: { secure: false }`; sin `redirectAfterLogin`.

Por qué `secure: false` y nombres sin prefijo: la API no habla con navegadores. Solo la tienda la llama, por la red interna y por `http`, y copia cada cookie a una propia con `Secure` en `https` (D17). Por qué 30 días fijos: una clienta que comparte el teléfono no queda abierta para siempre, y la que lo usa a diario entra una vez al mes.

**Alternativa descartada:** JWT para clientas, como el personal; no se puede cerrar una sesión de inmediato. **Alternativa descartada:** una sesión que se alarga con el uso; en un teléfono prestado quedaría abierta mientras alguien la use.

### D8. Separación del personal sin depender del orden de los guards

Cuatro piezas en `services/api/src/shared/infrastructure/auth/customer-session.ts`, que usan `accounts` y `orders`:
- `CustomerPrincipal`: `{ readonly id: string; readonly kind: 'customer' }`.
- `CUSTOMER_ROUTE`: la clave de metadatos que marca una ruta de clienta.
- `CustomerSessionProvider`: clase abstracta, `extends SessionCookieProvider<CustomerPrincipal>`, con `@Inject(Reflector)` por propiedad. Sin la marca en el método ni en la clase, `authenticate` devuelve `null` antes de llamar a `super`.
- `CustomerRoute(options?: { optional?: boolean })`: `SetMetadata(CUSTOMER_ROUTE, true)` más `Authenticate({ providers: [CustomerSessionProvider], optional })`.

`CustomerSessionAuth` (`accounts/infrastructure/http/customer-session-auth.provider.ts`) extiende la base con `order: 1` y en `validate(session)` busca la cuenta: `{ id, kind: 'customer' }` o `null` si ya no existe.

Definiciones: una **ruta del personal** no lleva `@Public()` ni `@CustomerRoute`, también las de `customer-accounts`; una **ruta de clienta** lleva `@CustomerRoute`; es **obligatoria** sin `optional` y **opcional** con `optional: true` (`POST /customer/auth/logout` y `POST /public/orders`).

- En una ruta del personal, `CustomerSessionAuth` devuelve `null` aunque la cookie sea válida: 401 `missing_credentials`, también en `GET /auth/me`.
- En una ruta de clienta corre solo `CustomerSessionProvider`: un token del personal es «sin credenciales»: 401 en una obligatoria, sin usuario en una opcional.
- `POST /public/orders` deja `@Public()` y pasa a `@CustomerRoute({ optional: true })`; con `@Public()` la sesión no se leería.

Una e2e (`services/api/test/accounts/route-separation.e2e-spec.ts`) saca la tabla de rutas con `DiscoveryService` y los metadatos de Nest, y hace dos comprobaciones: cada ruta del personal con solo la cookie de una clienta, y cada ruta de clienta con solo el token del Gerente.

**Alternativa descartada (change estacionado en la rama `parked/customer-accounts`):** un guard global que rechace después de autenticar; depende del orden de los guards.

### D9. Rutas y errores de la API

Rutas de clienta (`customer/*`) y públicas:

| Ruta | Marca | Respuesta |
|---|---|---|
| `POST /customer/auth/signup` | `@Public()` | 201 cuenta |
| `POST /customer/auth/login` | `@Public()` | 200 cuenta |
| `POST /customer/auth/logout` | `@CustomerRoute({ optional: true })` | 204 |
| `GET /customer/auth/:provider/login` | `@Public()` | 200 `{ url }` |
| `GET /customer/auth/:provider/callback` | `@Public()` | 200 `{ account }` |
| `POST /customer/auth/reset` | `@Public()` | 204 |
| `GET` y `PATCH /customer/me` | `@CustomerRoute()` | 200 cuenta |
| `PUT /customer/me/password` | `@CustomerRoute()` | 200 cuenta |
| `GET` y `PUT /customer/cart` | `@CustomerRoute()` | 200 carrito |
| `GET /customer/wishlist` | `@CustomerRoute()` | 200 `{ items }` |
| `GET` y `PUT /customer/wishlist/:slug` | `@CustomerRoute()` | 200 `{ saved }` |
| `DELETE /customer/wishlist/:slug` | `@CustomerRoute()` | 204 |
| `GET /customer/orders?page=` | `@CustomerRoute()` | 200 `{ items, total, page }` |
| `POST /customer/orders/claim` | `@CustomerRoute()` | 200 `{ orderId }` |
| `GET /public/account-options` | `@Public()` | 200 `{ google }` |

Rutas del personal (`customer-accounts`), con `@Roles('GERENTE', 'ATENCION')` salvo el borrado, que es solo `GERENTE`: `GET ?q=` (200), `POST :id/reset-links` (201), `POST :id/whatsapp-validation` (200) y `DELETE :id` (204).

La cuenta que ve la clienta es `{ id, email, name, phone, phoneValidated, hasPassword, hasGoogle, profileComplete }`. La que ve el equipo suma `phoneValidatedAt` y `createdAt`. Ninguna lleva el hash. Toda respuesta de cuenta lleva `Cache-Control: no-store`.

Controladores: `CustomerAuthController` (`signup`, `login`, `logout`, `reset`), `CustomerOidcController` (`:provider/login`, `:provider/callback`), `PublicAccountOptionsController`, `CustomerAccountController` (`customer/me`), `CustomerCartController`, `CustomerWishlistController`, `CustomerAccountsStaffController` (`customer-accounts`) y, en `orders`, `CustomerOrdersController`.

Errores (en `services/api/src/accounts/domain/errors/account.errors.ts`, salvo los de `orders`):

| Error | Clase base | HTTP y código | Mensaje |
|---|---|---|---|
| correo con forma inválida, nombre, WhatsApp, contraseña | `FieldValidationError` | 422 | el del campo |
| `EmailTakenError` | `ConflictError` | el registro lo pasa a 422 en `email` | «Ese correo ya tiene cuenta. Entra con tu contraseña o con Google» |
| `InvalidCredentialsError` | `UnauthenticatedError` | 401 `INVALID_CREDENTIALS` | «El correo o la contraseña no coinciden» |
| contraseña actual errada o ausente | `FieldValidationError` | 422 en `currentPassword` | «La contraseña actual no coincide» o «Tu cuenta entra con Google y no tiene contraseña» |
| `AccountNotFoundError` | `NotFoundError` | 404 `ACCOUNT_NOT_FOUND` | «Esa cuenta ya no existe» |
| `AccountWithoutPhoneError` | `ConflictError` | 409 `ACCOUNT_WITHOUT_PHONE` | «Esta cuenta no tiene WhatsApp. Pídele que lo guarde en Mis datos» |
| `PhoneAlreadyValidatedError` | `ConflictError` | 409 `PHONE_ALREADY_VALIDATED` | «Ese número ya está validado en la cuenta <correo>» |
| `ResetLinkInvalidError` | `NotFoundError` | 404 `RESET_LINK_INVALID` | «El enlace venció o ya se usó. Pídenos otro por WhatsApp» |
| `ProductNotPublishedError` | `NotFoundError` | 404 `PRODUCT_NOT_FOUND` | «Ese producto no está disponible» |
| lista llena | `FieldValidationError` | 422 en `slug` | «Tu lista llegó a 100 productos. Quita alguno para guardar otro» |
| `AccountPairLimitExceededError` (`orders`) | `ConflictError` | 409 `ACCOUNT_PAIR_LIMIT_EXCEEDED` | «La cuenta ya tiene el máximo de pares apartados» |
| `OrderNotFoundError` (existe) | `NotFoundError` | 404 `ORDER_NOT_FOUND` | el de hoy |

Si `open(accountId)` falla después de crear la cuenta, el registro responde 500 y la cuenta queda creada: el segundo intento dice «Ese correo ya tiene cuenta» y ella entra con su contraseña.

**Alternativa descartada:** responder la entrada con Google con una redirección; la tienda la llama con `fetch` y tendría que leer `Location` a mano.

### D10. Enlace de contraseña del equipo

- **Crear.** `CreateResetLinkUseCase({ accountId, createdBy })` exige que la cuenta tenga WhatsApp, validado o no (`AccountWithoutPhoneError`), porque el enlace se manda solo a ese número. Genera 32 bytes al azar (`randomBytes`, base64url, 43 caracteres) y guarda su SHA-256. `PasswordResetsRepository.issue` borra en una transacción los enlaces sin usar de la cuenta y los de cualquier cuenta vencidos hace más de 30 días, e inserta el nuevo con 60 minutos de vida. Responde la dirección `<SHOP_PUBLIC_URL>/cuenta/nueva-clave?t=<token>`, el vencimiento, el correo, el nombre y el WhatsApp. El token no se escribe en ningún registro.
- **Usar.** `UseResetLinkUseCase({ token, password })` valida la contraseña primero (un 422 no gasta el enlace). `consume` hace en una transacción: marcar el enlace usado con una escritura condicional (sin fila, termina y da `null`), poner o reemplazar la contraseña y borrar las sesiones de la cuenta. No quita el Google: una cuenta de Google consigue así su contraseña.
- La tienda, después de usarlo, lleva a `/cuenta/entrar?aviso=clave-nueva`, sin sesión: ella entra a mano con su contraseña nueva.
- Antes de crear el enlace, la persona del equipo comprueba que el chat viene del WhatsApp de la cuenta.

**Alternativa descartada (C7 de la revisión):** un token sin estado firmado con HMAC; un solo uso exige guardar estado de todos modos, pierde quién lo creó en la base y pide un secreto nuevo. **Alternativa descartada:** `PasswordResetService` del paquete; va por correo y no devuelve el enlace. **Alternativa descartada:** el token en el fragmento (`#`); exige JavaScript.

### D11. Pedidos de la cuenta

Todo vive en `orders`, que lee la cuenta del `CustomerPrincipal` de `shared` y nunca importa `accounts`.

- **Pedido con sesión.** `PlaceWebOrderCommand` y `PlaceOrderCommand` suman `accountId?: string | null`, que el controlador toma de `@CurrentUser()` solo si `kind === 'customer'`. `requestHashOf` no lo lee: la huella no cambia. `CreateGuard` suma `account: { id: string; pairLimit: number } | null`, que `PlaceOrderUseCase` llena solo para el origen `WEB` con cuenta, con `maxPairsPerCustomer`.
- **Dentro de `OrdersRepository.create`,** después de buscar la clave y junto al tope global de `web-order-flow`: si los pares de los pedidos de la cuenta en `RESERVING`, `RESERVED` o `CONFIRMING` (los mismos estados que el tope por teléfono) más los del nuevo pasan el tope, lanza `AccountPairLimitExceededError`; si no, inserta el pedido con `account_id`. Un reintento con la misma clave devuelve el pedido original sin mirar el tope ni cambiar su cuenta. Como el pedido nace con su cuenta, no hay un paso posterior que pueda fallar.
- **Reclamar.** `ClaimOrderUseCase` valida el id con `isOrderId` y llama a `OrderAccountLinksPort.link(orderId, accountId)`, una escritura condicional que enlaza un pedido `WEB` sin cuenta o ya de esa cuenta. `false` o un id inválido dan `OrderNotFoundError`.
- **Por número validado.** `LinkWebOrdersByPhoneUseCase({ accountId, phone })` llama a `OrderAccountLinksPort.linkByPhone`, que enlaza en una escritura los pedidos `WEB` sin cuenta cuya clienta (`customers`) tiene ese teléfono, y devuelve cuántos.
- **Listar.** `ListAccountOrdersUseCase` valida `page` (entero de 1 a 1000) y lee con `AccountOrdersReader.page(accountId, page, 20)` en dos consultas fijas: la página con el total, y sus líneas y reservas. Cada fila trae `id`, `number`, `status`, `deliveryMode`, `createdAt`, `expiresAt` y sus líneas con `lineNo`, `variantId`, `sku`, `units`, `priceCents` y `status`. El caso de uso describe todas las líneas en una llamada a `LineDescriptionsPort.describe` y arma cada pedido con `publicOrderFrom(row, descriptions)`, que suma `totalCents` como la suma de `units × priceCents`. `publicOrderFrom` es la lista blanca de `toPublicOrder`, separada para las dos lecturas.

**Alternativa descartada:** enlazar después de crear (`link` tras delegar); si el enlace fallara, la clienta recibiría 500 con el stock apartado, y el tope por cuenta no se podría contar en la misma transacción. **Alternativa descartada:** revisar el tope por cuenta antes de delegar; rechazaría el reintento de un pedido ya creado (como en `web-order-flow` D4). **Alternativa descartada:** un filtro «por cuenta» en `OrderDeskReader`; esa lectura trae teléfono y nombres, y una regresión los dejaría salir.

### D12. Límites

`throttlerOptions(config)` de `web-order-flow` suma tres throttlers:

| Throttler | Valor | Cuenta | Guard |
|---|---|---|---|
| `customer-auth` | `CUSTOMER_AUTH_LIMIT` (30) en `CUSTOMER_AUTH_WINDOW_SECONDS` (600) | por IP: registrarse, entrar, Google al empezar y al volver, usar el enlace | `CustomerAuthThrottlerGuard` |
| `customer-login` | `CUSTOMER_LOGIN_LIMIT` (10) en la misma ventana | por correo normalizado al entrar; por cuenta al cambiar la contraseña | `CustomerLoginThrottlerGuard` |
| `web-order-account` | `WEB_ORDER_LIMIT` en `WEB_ORDER_WINDOW_SECONDS` | por cuenta, con o sin IP | `WebOrderThrottlerGuard` |

- Todo intento cuenta, salga bien o mal, como `LoginThrottlerGuard`. Un texto que no es correo no cuenta en `customer-login`: solo en el cupo de la IP.
- `WebOrderThrottlerGuard` cuenta `web-order-account` (clave `web-order-account:<id>`) si `request.user` es un `CustomerPrincipal`; si no, sigue como en `web-order-flow` (`web-order` o `web-order-no-ip`). El guard global de autenticación corre antes que los de ruta, así que `request.user` ya está puesto.
- Techo real con cuentas gratis: una IP crea hasta 30 cuentas cada 10 minutos, y cada una aparta como máximo 2 pares (D11), así que 60 pares; el tope global de la web (200) limita a todas juntas. El panel ya muestra los pares apartados sin pago y suma el volumen de cuentas nuevas (D20).
- Las entradas con Google pendientes se guardan hasta 500; cada una cuenta en `customer-auth` de su IP, y el almacén borra las vencidas al guardar.

Por qué variables y no constantes: las e2e necesitan subirlas y es el patrón del repositorio (decisión del dueño, 2026-12-08). Se juntan donde se puede: una ventana para los dos cupos de cuentas, y el cupo por cuenta usa los valores de pedidos que ya existen.

**Alternativa descartada:** contar los pedidos con cuenta por IP, con un techo más alto; la regla del dueño es que el límite por IP vale solo sin cuenta. **Alternativa descartada:** exigir antigüedad a una cuenta nueva; frena a la clienta que se registra para comprar en un Live. **Alternativa descartada:** un campo para suspender cuentas; el Gerente puede borrarla y el tope de pares ya limita el daño.

### D13. Lista de deseos

- **`WishlistRepository`:** `add(accountId, productId, now)` (`INSERT … ON CONFLICT DO NOTHING`, da `'ADDED' | 'ALREADY'`), `remove`, `has`, `count` y `list` (ids del último guardado al primero).
- **El tope cuenta solo los publicados.** `SaveToWishlistUseCase` pide `count`; si es 100 o más, pide las tarjetas de toda la lista y cuenta las que vuelven. Con 100 publicadas, 422. Un despublicado guardado no ocupa lugar, no se ve y vuelve si se publica otra vez. Dos guardados a la vez pueden dejar 101: se acepta.
- **`WishlistProductsPort`:** `publishedIdBySlug(slug)` y `cards(ids)`, que da `Map<id, WishlistCard>`; `WishlistCard` es `{ readonly slug: string; readonly [key: string]: unknown }`, porque `accounts` solo reenvía la tarjeta.
- **`CatalogWishlistProducts`** llama a dos casos de uso de `catalog`: `FindPublishedProductIdUseCase(slug)`, que usa `findBySlug`, y `ListPublicCardsUseCase({ productIds })`, que usa el método nuevo `PublicCatalogReader.listByIds(ids)` (una consulta con `= ANY`) y arma cada tarjeta con `resolvePhotos` y `toCard`. `PublishedProduct` suma `id`.
- `RemoveFromWishlistUseCase` y `IsSavedUseCase` resuelven el `slug` con `publishedIdBySlug`: un `slug` que no existe o no está publicado da 204 al quitar y `{ saved: false }` al preguntar. `ListWishlistUseCase` pide las tarjetas de todos los ids en una llamada.

Por qué se guarda el id y no el `slug`: el `slug` de un producto puede cambiar. Por qué `FindPublishedProductIdUseCase` se queda: `accounts` llega a `catalog` solo por casos de uso, y el detalle público no expone ids.

**Alternativa descartada:** bloquear la fila de la cuenta (`FOR UPDATE`) para que el tope sea exacto; un producto de más no hace daño. **Alternativa descartada:** que quitar borre también un despublicado; obliga a resolver `slug` de productos no publicados, que la lectura pública no hace.

### D14. Carrito guardado

- **`SavedCart`:** hasta 50 líneas `CartLine` (`slug` y `sku` recortados, de 1 a 120; `units` de 1 a 50), sin SKU repetido sin distinguir mayúsculas, errores juntos con `lines[i].…`. Vacío vale. El esquema HTTP descarta las claves que no son `slug`, `sku` ni `units`.
- **`SavedCartsRepository`:** `get` (vacío sin fila) y `put` (`INSERT … ON CONFLICT (account_id) DO UPDATE`).
- La API no junta carritos ni aplica `maxPairs` ni `maxLines`: eso lo hace la tienda (D19).

**Alternativa descartada:** juntar en la API; la API tendría que leer las reglas de compra de `orders` y duplicar `addLine`.

### D15. Configuración

Variables nuevas de `services/api/src/shared/infrastructure/config/env.schema.ts`, en su prueba y en `services/api/.env.example`:

| Variable | Por defecto | Regla |
|---|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | ausentes (Google apagado) | vacío cuenta como ausente; las dos o ninguna |
| `GOOGLE_ISSUER` | ausente (`https://accounts.google.com`) | URL absoluta; con `NODE_ENV=production`, ausente o `https://accounts.google.com` |
| `SHOP_PUBLIC_URL` | `http://localhost:10012` fuera de producción | URL absoluta; obligatoria con `NODE_ENV=production` |
| `CUSTOMER_LOGIN_LIMIT` | 10 | 1 a 1000 |
| `CUSTOMER_AUTH_LIMIT` | 30 | 1 a 1000 |
| `CUSTOMER_AUTH_WINDOW_SECONDS` | 600 | 1 a 86400 |

Constantes: sesión de 30 días, enlace de 60 minutos, 500 entradas con Google pendientes, 100 productos en la lista y 20 pedidos por página.

Por qué el emisor fijo en producción: la cuenta se une por un correo que el emisor afirma como verificado. Otro emisor podría afirmar cualquier correo y entrar a cualquier cuenta. `GOOGLE_ISSUER` existe solo para el emisor de prueba de las e2e.

La dirección de regreso que se registra en Google es `<SHOP_PUBLIC_URL>/cuenta/google/regreso`.

### D16. Privacidad y borrado

- `/privacidad` en la tienda dice qué se guarda (correo, nombre, WhatsApp, lo que entrega Google, pedidos, carrito y lista), para qué (atender sus pedidos y su cuenta), quién lo ve (el equipo de la tienda), que no se vende ni se comparte, cómo pedir el borrado (por WhatsApp; la tienda borra la cuenta en 7 días) y qué queda: los pedidos, sin la cuenta, con el nombre y el WhatsApp con que se hicieron, como registro de venta. Solo promete lo que se cumple: el borrado de los pedidos que nunca se pagaron llega con `privacy-retention`.
- La enlazan el pie de toda página, `/cuenta/crear` («Al crear tu cuenta aceptas la política de privacidad») y la pantalla de permiso de Google (Migration Plan).
- «Borrar cuenta» en «Cuentas», solo Gerente, con confirmación: `DeleteAccountUseCase` borra en una transacción la cuenta y sus sesiones; las claves foráneas en cascada borran enlaces, lista y carrito, y `orders.account_id` queda nulo.
- Ningún registro que agrega este plan escribe el correo, el nombre, el WhatsApp ni el token.

**Alternativa descartada:** un botón de borrado en la tienda; con tres personas en el equipo, el pedido por WhatsApp alcanza y evita borrados por una sesión robada.

### D17. Tienda: piezas puras y cookies

En `apps/shop/src/lib/`, cada una con su prueba:
- `return-to.ts`: `safeReturn(raw)` devuelve `raw` si empieza con una sola `/` y no tiene `\` ni caracteres de código 0x20 o menor en ninguna posición; si no, `/cuenta`. Vale para todo destino de cuenta y de la lista.
- `account-cookies.ts`: `SHOP_COOKIE_OF` (`clic_customer_sid` → `cuenta`, `oidc_tx` → `cuenta_google`); `shopCookiesFrom(setCookies, { secure })` da las cookies de la tienda con la misma duración (`httpOnly`, `sameSite: 'lax'`, `path: '/'`, `secure` en `https`; duración 0 borra); `apiCookieHeader(cookies)` arma la cabecera `cookie` hacia la API.
- `account-notices.ts`: `NOTICE_TEXT`, los avisos que viajan en `?aviso=` (`clave-nueva`, `google-error`, `google-sin-verificar`, `sesion-vencida`, `lista-llena`, `carrito-fuera`).
- `account-api.ts`: el cliente de servidor (D18).
- `cart-merge.ts`: `mergeCarts(saved, cookie, rules)` (D19).
- `finish-sign-in.ts`: `finishSignIn` (D18).

Cookies propias, todas `httpOnly`, `sameSite=lax`, ruta `/` y `secure` en `https`: `cuenta` (la sesión), `cuenta_google` (la transacción, 10 min) y `cuenta_volver` (el destino durante Google, 10 min). Los avisos viajan en `?aviso=` con un código fijo, no en cookies.

El middleware deja `locals.signedIn` (`true` si existe `cuenta`), sin llamar a la API. `testLocals` lo pone en `false`.

**Alternativa descartada:** una cookie `deseo_pendiente` para guardar el producto después de entrar; la clienta vuelve al producto y lo guarda con un toque, y la cookie sumaba un paso que podía fallar.

### D18. Tienda: páginas y cliente

**Cliente `account-api.ts`.** Cada función recibe `ctx: AccountCallContext = { session: string | null; oidc: string | null; clientIp: string | null }`, manda `cookie` con `apiCookieHeader`, manda `X-Forwarded-For` solo si hay IP (la de `locals.clientIp`, D8 de `web-order-flow`), espera 8 s como máximo y devuelve `AccountReply<T> = { status, body, cookies }` con `getSetCookie()`. Si la API no responde, lanza `AccountUnavailableError`. Las funciones están en la tarea del cliente.

**`finishSignIn({ cookies, api, ctx, account, volver, rules, secure })`**, en orden y cada paso en su propio `try`: 1) guarda `cuenta`; 2) junta el carrito (`getSavedCart`, `mergeCarts`, `putSavedCart` y la cookie); 3) reclama `ultimo_pedido` si existe; 4) devuelve `safeReturn(volver)`, o `/cuenta/perfil?volver=<destino>` si `account.profileComplete` es falso. Un paso que falla se anota en el registro del servidor sin datos personales.

**Páginas (`apps/shop/src/pages/cuenta/`)**, todas con `Cache-Control: private, no-store` y `noindex` (`AccountLayout.astro`):
- `entrar.astro`, `crear.astro`: `GET` pinta; `POST` llama a la API, guarda la cookie y corre `finishSignIn`. Crear lleva el aviso de privacidad.
- `perfil.astro`: nombre y WhatsApp con `toE164Bo`; «Ahora no» enlaza a `volver`.
- `google.astro` (solo `POST`): guarda `cuenta_volver`, pide `{ url }`, guarda `cuenta_google` y responde 303 a Google.
- `google/regreso.astro`: reenvía la consulta, `cuenta_google` y `cuenta`. Con 200 borra `cuenta_google` y `cuenta_volver` y corre `finishSignIn`. Con 400, 401 o 502 borra las dos y lleva a `/cuenta/entrar?aviso=google-error`; con 403, a `?aviso=google-sin-verificar`.
- `index.astro`: saludo y tres enlaces, sin estado propio.
- `datos.astro`: dos formularios `POST` con `accion` (`datos`, `clave`); `clave` solo si `hasPassword`; copia la cookie nueva tras cambiar la contraseña.
- `pedidos.astro`: `?pagina=`; `deseos.astro`: `GET` lista y `POST` con `accion` `guardar` o `quitar`, `slug` y `volver`.
- `nueva-clave.astro`: `GET` sin API, `Referrer-Policy: no-referrer`; `POST` usa el enlace.
- `salir.astro` (solo `POST`): `logout` y borra `cuenta`, `carrito` y `ultimo_pedido`.
- `apps/shop/src/pages/privacidad.astro`: la política (D16), indexable.

`apps/shop/src/lib/account-page.ts` tiene `loadAccount(Astro, path)`, que usan las páginas que exigen sesión: sin cookie, 303 a entrar; con 401, borra `cuenta` y va a entrar con `aviso=sesion-vencida`; sin API, la página de «No pudimos abrir tu cuenta»; con el perfil incompleto, 303 a `/cuenta/perfil`.

Todos los formularios `POST` de `/cuenta/*` y el de la lista en el detalle pasan por la protección de origen de Astro (`security.checkOrigin`, `web-order-flow` D8).

### D19. Tienda: carrito, confirmar, detalle y `check:proxy`

**Juntar.** `mergeCarts(saved, cookie, rules)` empieza con las líneas de la cuenta. Por cada línea de la cookie: con el mismo SKU, deja la cantidad mayor; con otro SKU, la suma si cabe. Con `rules`, una línea que haría pasar `maxPairs` o `maxLines` queda en `dropped`; con `rules` nulo solo vale el máximo de 50 líneas. Devuelve `{ lines, dropped }`. Si hay `dropped`, `/carrito` muestra «Algunos pares de tu carrito anterior no entraron: puedes apartar hasta N pares por pedido» (`?aviso=carrito-fuera`).

**Carrito con sesión** (`carrito.astro`): lee `getSavedCart`; `agregar`, `cambiar` y `quitar` calculan con las funciones de `cart.ts` y guardan primero en la cuenta; solo si la API responde 200 cambian la cookie. Así se resuelve una escritura que la cookie aceptaría y la cuenta no.

| Falla | Qué hace la tienda |
|---|---|
| La API no responde al leer el carrito | pinta la cookie |
| La API no responde al guardar un cambio | no cambia nada y dice «No pudimos guardar el cambio. Intenta otra vez» |
| 401 en cualquier llamada de cuenta | borra `cuenta` y sigue sin sesión |
| Falla vaciar el carrito de la cuenta al confirmar | el pedido sigue; el registro lo anota |
| Dos teléfonos cambian el carrito | gana el último que guarda |

**Confirmar con sesión.** `placeWebOrder(body, key, clientIp, session)` (cuarto argumento nuevo) manda la cookie. Con perfil completo, el formulario llega con el nombre y `localBoPhone(phone)` (`+59171234567` da `7123 4567`; otro país, tal cual). Al vaciar la cookie del carrito, también `putSavedCart([])`. Un 409 `ACCOUNT_PAIR_LIMIT_EXCEEDED` muestra su texto con `maxPairs`.

**Invitación.** `AccountInvite.astro`, después de la acción principal, solo sin sesión: «Crea tu cuenta y guarda tus pedidos».

**Detalle.** `SaveToListForm.astro`, con el estilo secundario de «Consultar por WhatsApp». Con `signedIn` pregunta `isSaved` y responde `Cache-Control: private, no-store`; la respuesta privada no se guarda en cachés compartidas. Sin sesión, el formulario manda a `/cuenta/deseos`, que lleva a `/cuenta/entrar?volver=/p/<slug>`. Un 422 vuelve al detalle con `?aviso=lista-llena`.

**`check:proxy`** suma tres comprobaciones contra el servidor construido (la tarea fija los valores): la cookie `cuenta` con sus atributos detrás del proxy `https`; `volver` externo termina en `/cuenta`; una página de cuenta llega a la API con la cookie y el `X-Forwarded-For` de la clienta.

**Alternativa descartada:** pedir el carrito de la cuenta solo al entrar y trabajar con la cookie; otro navegador no vería los cambios.

### D20. Panel

- **Permisos** (`apps/admin/src/lib/session.ts`): `accounts:manage` (Gerente y Atención) y `accounts:delete` (Gerente).
- **Menú** (`AdminLayout.astro`): el tipo de `allLinks` suma `permission?: Permission` y el filtro exige `can(session, link.permission)` cuando lo trae; «Cuentas» (`/cuentas`, icono `key`) lleva `accounts:manage`.
- **Proxy** (`apps/admin/src/lib/proxy-paths.ts`): acepta `customer-accounts` exacto y `customer-accounts/<uuid>` con nada, `/reset-links` o `/whatsapp-validation` detrás.
- **`apps/admin/src/lib/phone.ts`:** copia `toE164Bo` de la tienda; los proyectos no comparten código.
- **`/cuentas`** con la isla `AccountsBoard.tsx`: buscador «Correo o WhatsApp», la línea del volumen, y por cada cuenta su correo, nombre, WhatsApp con «Validado» o «Sin validar» y las acciones «Validar WhatsApp», «Crear enlace» y, para el Gerente, «Borrar cuenta» con un `<dialog>`. Los resultados se anuncian en una región `aria-live="polite"`.
- **Mensaje del enlace** (`apps/admin/src/lib/customer-accounts.ts`): dos líneas, «Hola <nombre>, con este enlace creas tu contraseña nueva. Vence a las HH:MM.» (o «Hola, con este enlace…» sin nombre) y la dirección sola en la última, para que WhatsApp no le sume un signo. La hora es la de `America/La_Paz` con reloj de 24 horas.

## Risks / Trade-offs

- **[Los correos con cuenta se pueden averiguar]** El 422 del registro dice que el correo ya tiene cuenta. Se acepta (decisión del dueño): ayuda a la clienta que olvidó que la tenía. Lo frena el cupo por IP (D12). El error de entrar no lo dice.
- **[Correo ocupado por otra persona]** Alguien registra el correo de otra con contraseña. Si la dueña usa Google, Google gana (D4). Si no usa Google, su única salida es escribir a la tienda: el Gerente borra la cuenta ocupada y ella la crea de nuevo.
- **[Correo sin verificar]** Una cuenta con contraseña nunca prueba que el correo es suyo. No se usa el correo para nada más que entrar, y Google gana sobre ella.
- **[Validar el número equivocado]** La validación depende de que la persona del equipo mire de qué número le escriben. Lo recuerda la pantalla. Un número validado por error trae pedidos ajenos (vista pública, sin datos personales) hasta que la cuenta cambie el número o el Gerente la borre.
- **[Números prepago reciclados]** Un número que cambió de dueño puede pedir un enlace para una cuenta vieja. Mitigación: el enlace vale 60 minutos y una vez, y el equipo pregunta por el correo de la cuenta antes de crearlo.
- **[Atención puede entrar a cualquier cuenta]** Quien crea un enlace puede usarlo. Queda `created_by`. Se acepta con un equipo de tres personas.
- **[Enlace mandado a quien no es la dueña]** «Copiar» permite pegarlo en otro chat. Mitigación: «Enviar por WhatsApp» abre siempre el número de la cuenta, la pantalla lo avisa y el enlace vale una vez.
- **[Sesión robada]** Con la sesión de otra, alguien cambia el WhatsApp y pide un enlace. Mitigación: cambiar el WhatsApp quita su validación y borra los enlaces sin usar, y el equipo manda el enlace solo al número desde el que le escriben. Cerrar sesión borra `cuenta`, `carrito` y `ultimo_pedido`; cambiar la contraseña cierra las demás sesiones.
- **[Quien tiene el id de un pedido puede reclamarlo]** El id va en `/pedido/<id>`, que se comparte. Quien lo reclama primero se lo queda en su historial; ve la vista pública, sin datos personales. Se acepta.
- **[Teléfono compartido]** Si alguien entra en un teléfono donde otra persona pidió, reclama el `ultimo_pedido` de ella. Mitigación: cerrar sesión borra `ultimo_pedido`; sin cerrar sesión, se acepta.
- **[Cuentas gratis para apartar stock]** Techo en D12: 60 pares cada 10 minutos por IP, dentro del tope global de 200. El panel muestra el volumen.
- **[Juntar el carrito falla al entrar]** Si la API no guarda el carrito juntado, las líneas que estaban solo en la cookie se pierden en el siguiente `/carrito`. Se acepta: la API acaba de responder la entrada y el fallo queda en el registro.
- **[Repetir la clave de otro pedido]** Con la misma `Idempotency-Key` y el mismo contenido, otra cuenta recibe la vista pública del pedido original. La clave la crea la tienda al pintar el formulario (`web-order-flow` D12) y solo la conoce ese navegador; el pedido no cambia de cuenta.
- **[Dos teléfonos con el mismo carrito]** Gana el último que guarda. Se acepta.
- **[`POST /public/orders` deja `@Public()`]** El guard corre en esa ruta. Con el almacén de sesiones caído, un pedido con cookie daría 500; sin cookie, el proveedor no lee el almacén. La tienda reintenta con la misma clave (`web-order-flow` D12).
- **[El token viaja en la dirección]** Queda en el historial del navegador y en los registros del proxy. Mitigación: un solo uso, 60 minutos, `no-referrer`, `no-store` y el `GET` no lo gasta.
- **[Paquete 0.1.x]** Su forma puede cambiar entre versiones menores. Mitigación: versión fija en el lockfile, la suite oficial de los almacenes con concurrencia y e2e propias de la separación y de Google.
- **[Sin límite en el carrito, el reclamo y el perfil]** Son rutas con sesión y escrituras pequeñas; el reclamo necesita un id imposible de adivinar. Se acepta.
- **[Cookies de la API sin `Secure`]** Viajan solo por la red interna. El navegador recibe las de la tienda, que `check:proxy` comprueba.
- **[`orders` con una clave foránea a `customer_accounts`]** Es una dependencia de esquema entre contextos, como `orders.customer_id`. Borrar una cuenta deja sus pedidos sin cuenta.
- **[Datos de pedidos sin plazo de borrado]** Los pedidos guardan el nombre y el WhatsApp aunque se borre la cuenta. Lo cierra `privacy-retention`.

## Migration Plan

1. Correr la migración `1795100000001`. Crea tablas y una columna nula con su índice; `orders` tiene miles de filas, así que no hace falta parar nada.
2. Desplegar la API con Google apagado y `SHOP_PUBLIC_URL` con el dominio de la tienda (con `NODE_ENV=production` es obligatoria). Comprobar `GET /public/account-options` → `{ google: false }`.
3. Desplegar la tienda y el panel. Pasar `check:proxy` contra la tienda construida con `SITE_URL`.
4. Google, cuando el dueño lo decida (lo hace `production-deploy`):
   1. En Google Cloud Console, con la cuenta del dueño, crear un proyecto y la pantalla de permiso: nombre «Clic Moda», correo de soporte, dominio de la tienda y el enlace a `<SHOP_PUBLIC_URL>/privacidad`. Ámbitos: `openid`, `email` y `profile`.
   2. Crear un ID de cliente OAuth «Aplicación web» con la URI de regreso `<SHOP_PUBLIC_URL>/cuenta/google/regreso` (y `http://localhost:10012/cuenta/google/regreso` para probar en local).
   3. Poner `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` solo en el `.env` de la API (en producción, en Coolify), dejar `GOOGLE_ISSUER` vacía y reiniciar.
   4. Comprobar `{ google: true }` y entrar una vez con una cuenta de prueba.
   5. Publicar la app en la pantalla de permiso.
5. **Vuelta atrás:** apagar Google quitando las dos variables; volver a la tienda anterior, que no muestra «Cuenta»; volver a la API anterior, que ignora `orders.account_id`. El `down` de la migración borra las tablas y la columna, y con ellas las cuentas.

## Open Questions

- **Credenciales de Google.** A nombre de quién se registra la app y con qué dominio: lo resuelve `production-deploy`.

## Para los changes siguientes

- **Hoja de ruta.** Este plan es el tercero de «Etapa 1. La línea de venta con personas», después de `web-order-flow` y `paid-order-hold` y antes de `order-delivery`.
- **`production-deploy`** (etapa 2): la pantalla de permiso de Google con el enlace a `/privacidad`.
- **`privacy-retention`** (etapa 2): borrar las cuentas sin uso y los datos de los pedidos que nunca se pagaron.
- **Etapa 2 de las cuentas** (etapa 4 de la hoja de ruta, con `whatsapp-channel`): registrarse por WhatsApp y validar el número sin una persona.
- **`sales-agent`:** el agente puede ofrecer crear la cuenta y nunca la crea por la clienta.
- Cambiar el correo, unir cuentas, borrar desde la tienda, direcciones y avisos: en changes posteriores.

## Anexos

### Anexo A. Heredado de `web-order-flow`

Piezas que crea `openspec/changes/web-order-flow/` y que este plan usa tal como las describen su `design.md` y su `tasks.md`.

| Pieza | Archivo | Qué hace |
|---|---|---|
| `PlaceWebOrderUseCase`, `PlaceWebOrderCommand` | `services/api/src/orders/application/use-cases/place-web-order.use-case.ts`, `…/dtos/web-order.dtos.ts` | crea el pedido web (D3) |
| `PublicOrdersController` | `services/api/src/orders/infrastructure/http/public-orders.controller.ts` | `POST` y `GET /public/orders` |
| `WebOrderThrottlerGuard`, `throttlerOptions` | `…/http/web-order-throttler.guard.ts`, `services/api/src/shared/infrastructure/http/throttling.module.ts` | límites por IP (D7) |
| `CreateGuard.webHoldLimit`, `WebHoldLimitReachedError` | `services/api/src/orders/domain/orders.repository.port.ts`, `…/domain/errors/order.errors.ts` | tope global (D4) |
| `toPublicOrder`, `PublicOrderResult`, `LineDescriptionsPort` | `services/api/src/orders/application/support/public-order.ts`, `…/dtos/public-order.dtos.ts`, `…/ports/line-descriptions.port.ts` | vista pública (D5, D9) |
| `cart.ts` (`readCart`, `writeCart`, `addLine`, `setUnits`, `removeLine`, `cartPairs`, `CART_COOKIE`) | `apps/shop/src/lib/cart.ts` | carrito en la cookie |
| `checkoutRules()` | `apps/shop/src/lib/checkout-rules.ts` | reglas de compra, `null` sin respuesta |
| `placeWebOrder`, `getPublicOrder` | `apps/shop/src/lib/orders.ts` | cliente de pedidos |
| `toE164Bo` | `apps/shop/src/lib/phone.ts` | normaliza el WhatsApp |
| `ORDER_STATUS_TEXT` | `apps/shop/src/lib/order-status.ts` | estado en palabras |
| `clientIp`, `locals.clientIp`, `locals.cartCount` | `apps/shop/src/lib/client-ip.ts`, `apps/shop/src/middleware.ts` | IP de la clienta (D8) |
| `security.checkOrigin`, `allowedDomains` | `apps/shop/astro.config.mjs` | protección de origen |
| `ultimo_pedido`, `carrito`, `carrito_aviso` | `apps/shop/src/pages/carrito.astro` | cookies del pedido y el carrito (D12) |
| `CheckoutForm.astro`, `pedido/[id].astro` | `apps/shop/src/components/`, `apps/shop/src/pages/` | confirmar y página del pedido |
| `testLocals`, `setCookies`, `stubApi` con `ApiWorld.rules`, `orders`, `placeOrder` y registro de peticiones | `apps/shop/src/test/locals.ts`, `cookies.ts`, `api-stub.ts` | pruebas de páginas |
| `check:proxy` | `apps/shop/scripts/check-proxy.mjs` | comprobación detrás del proxy |
| `proxy-paths.ts`, permiso `orders:write`, icono `receipt` | `apps/admin/src/lib/` | panel |

### Anexo B. Ubicación de cada pieza

| Pieza | Capa | Archivo |
|---|---|---|
| `CustomerAccount`, `SavedCart`, `CartLine` | domain | `services/api/src/accounts/domain/entities/` |
| `AccountEmail`, `AccountName`, `AccountPhone`, `PlainPassword` | domain | `services/api/src/accounts/domain/value-objects/` |
| `CustomerAccountsRepository`, `PasswordResetsRepository`, `WishlistRepository`, `SavedCartsRepository` | domain | `services/api/src/accounts/domain/*.repository.port.ts` |
| Errores de cuentas | domain | `services/api/src/accounts/domain/errors/account.errors.ts` |
| `CustomerPasswordHasherPort`, `CustomerSessionsPort`, `ResetTokensPort`, `WishlistProductsPort`, `PhoneOrdersPort` | application | `services/api/src/accounts/application/ports/` |
| Casos de uso de D2 a D5, D10, D13, D14 y D16 | application | `services/api/src/accounts/application/use-cases/` |
| Repositorios, entidades ORM y almacenes | infrastructure | `services/api/src/accounts/infrastructure/persistence/` |
| `PackageCustomerPasswordHasher`, `PackageCustomerSessions`, `RandomResetTokens`, `CustomerOidcResolver`, `buildCustomerAuthenticationOptions` | infrastructure | `services/api/src/accounts/infrastructure/external/` |
| `CatalogWishlistProducts` | infrastructure | `services/api/src/accounts/infrastructure/catalog/` |
| `OrdersPhoneLinks` | infrastructure | `services/api/src/accounts/infrastructure/orders/` |
| Controladores de D9, `CustomerSessionAuth` y guards de límite | infrastructure | `services/api/src/accounts/infrastructure/http/` |
| `CustomerPrincipal`, `CUSTOMER_ROUTE`, `CustomerSessionProvider`, `CustomerRoute` | shared | `services/api/src/shared/infrastructure/auth/customer-session.ts` |
| Módulo raíz del paquete | composición | `services/api/src/authentication/authentication-root.module.ts` |
| `OrderAccountLinksPort`, `AccountOrdersReader`, `AccountPairLimitExceededError` | domain de `orders` | `services/api/src/orders/domain/` |
| `ClaimOrderUseCase`, `ListAccountOrdersUseCase`, `LinkWebOrdersByPhoneUseCase`, `publicOrderFrom` | application de `orders` | `services/api/src/orders/application/` |
| `SqlOrderAccountLinks`, `SqlAccountOrdersReader`, `CustomerOrdersController` | infrastructure de `orders` | `services/api/src/orders/infrastructure/` |
| `FindPublishedProductIdUseCase`, `ListPublicCardsUseCase` | application de `catalog` | `services/api/src/catalog/application/use-cases/` |

### Anexo C. Pruebas de contrato por puerto

Cada contrato corre contra el fake en un `*.spec.ts` y contra Postgres en una e2e; en las de Postgres van primero los casos que siembran y leen.

| Puerto | Implementación | Fake | Contrato |
|---|---|---|---|
| `CustomerAccountsRepository` | `TypeOrmCustomerAccountsRepository` | `InMemoryCustomerAccounts` | `customerAccountsContract` |
| `PasswordResetsRepository` | `TypeOrmPasswordResetsRepository` | `InMemoryPasswordResets` | `passwordResetsContract` |
| `WishlistRepository` | `TypeOrmWishlistRepository` | `InMemoryWishlist` | `wishlistContract` |
| `SavedCartsRepository` | `TypeOrmSavedCartsRepository` | `InMemorySavedCarts` | `savedCartsContract` |
| `CustomerPasswordHasherPort` | `PackageCustomerPasswordHasher` | `FakePasswordHasher` | `passwordHasherContract` (los dos en `*.spec.ts`) |
| `ResetTokensPort` | `RandomResetTokens` | `FakeResetTokens` | `resetTokensContract` (los dos en `*.spec.ts`) |
| `CustomerSessionsPort` | `PackageCustomerSessions` | `FakeCustomerSessions` | `customerSessionsContract` contra el fake; el adaptador, en `services/api/test/accounts/package-customer-sessions.e2e-spec.ts` y en las e2e de rutas, porque fuera de un handler funciona solo en parte |
| `WishlistProductsPort` | `CatalogWishlistProducts` | `FakeWishlistProducts` | `wishlistProductsContract` |
| `PhoneOrdersPort` | `OrdersPhoneLinks` | `FakePhoneOrders` | lo prueban el caso de uso y `services/api/test/accounts/customer-accounts-staff.e2e-spec.ts` |
| `sessions`, `oidcStates` del paquete | `TypeOrmCustomerSessionStore`, `TypeOrmCustomerOidcStateStore` | los del paquete | `authenticationStoreContract` con `concurrent: true` y `maxPending` |
| `OrderAccountLinksPort` | `SqlOrderAccountLinks` | `FakeOrderAccountLinks` | `orderAccountLinksContract` |
| `AccountOrdersReader` | `SqlAccountOrdersReader` | `InMemoryAccountOrdersReader` | `accountOrdersReaderContract` |
| `PublicCatalogReader` | `SqlPublicCatalogReader` | `InMemoryPublicCatalogReader` (nuevo) | `publicCatalogReaderContract` (nuevo) |
| `OrdersRepository` (ampliado) | `TypeOrmOrdersRepository` | `InMemoryOrdersRepository` | su contrato, con casos del tope por cuenta |
