# Tasks

## Cómo se ejecutan estas tareas

- **Antes de empezar.** Este change se aplica con `web-order-flow` ya aplicado y archivado. Usa sus piezas tal como las describe su design: `PlaceWebOrderUseCase`, `PublicOrdersController`, `WebOrderThrottlerGuard`, `toPublicOrder`, `LineDescriptionsPort`, `src/lib/cart.ts`, `src/lib/phone.ts`, `src/lib/orders.ts`, `carrito.astro`, `pedido/[id].astro`, `testLocals`, `setCookies`, `check:proxy` y `proxy-paths.ts`. Si alguna no existe con ese nombre, se para con el árbol limpio y se informa.
- **Dónde.** Las rutas se escriben completas desde la raíz del repositorio.
  - Las decisiones citadas son secciones de `design.md`: D1 a D15, «Ubicación de cada pieza» y «Pruebas de contrato por puerto».
  - Los escenarios se citan con el prefijo de su spec: CA (`customer-accounts`), PR (`customer-password-recovery`), OH (`customer-order-history`), WL (`customer-wishlist`), SV (`customer-saved-cart`), SAP (`shop-account-pages`), ACA (`admin-customer-accounts`), SA (`staff-auth`), WC (`web-checkout`), SC (`shop-cart`), SK (`shop-checkout`) y SCP (`shop-catalog-pages`).
- **Capas.** Cada tarea de `services/api` lleva su capa: `[domain]`, `[application]`, `[infrastructure]` o `[shared]`.
  - Las que solo tocan `src/<contexto>/testing/` llevan `[testing]`, y las de documentación `[documentación]`.
  - Una tarea lleva dos capas cuando un puerto y su implementación tienen que entrar en el mismo commit para que compile.
  - Las de la tienda llevan `[shop]` y las del panel `[admin]`.
  - `domain` no importa frameworks y `application` solo `@nestjs/common` (lo revisa el lint).
  - `accounts` no importa nada interno de `identity` (salvo `@Roles`, D3), de `customers` ni de `orders`. `orders` no importa nada de `accounts`. Los dos usan `shared/infrastructure/auth/customer-session.ts`.
- **Qué corre el hook.** `.husky/pre-commit` corre `pnpm verify:projects`, el escaneo de secretos, `pnpm lint:all`, `pnpm test:all` (solo pruebas unitarias) y `pnpm build:all`. No corre las e2e de la API ni Playwright: la tarea que las nombra en «Verifica» las corre a mano, con la base levantada (`pnpm docker:up`).
- **El cierre de cada tarea**, en este orden, desde la raíz:
  1. `pnpm --dir <proyecto> format`.
  2. En `services/api`, `pnpm --dir services/api exec tsc --noEmit -p tsconfig.json` sin errores (compila también las pruebas).
  3. Un commit en español con el formato del repo (`feat(accounts): …`, `feat(orders): …`, `feat(catalog): …`, `test(accounts): …`, `feat(shop): …`, `feat(admin): …`, `docs: …`) que incluye la casilla marcada `[x]`. Sin `Co-Authored-By`, sin enlaces de sesión y nunca con `--no-verify`.

  En «Verifica», «el cierre» nombra estos pasos.
- **Comandos.** Corren en `sh` (Git Bash en Windows), desde la raíz.
  - Una e2e de la API: `pnpm --dir services/api test:e2e <archivo>`, sin `--`.
  - Una prueba unitaria: `pnpm --dir <proyecto> test <archivo>`.
  - Las e2e de la API van en serie, nunca dos a la vez (una sola base `clic_moda_test`).
- **Pruebas de la API.**
  - `useTestDatabase` deja `ORDER_SETTLE_WAIT_MS=0` y la prueba avanza con `drainAll`.
  - `startApp({ env })` sustituye la configuración.
  - Todas las peticiones de supertest salen de la misma IP: una e2e que registra más de 20 cuentas o pide más de 20 veces la entrada con Google arranca con `CUSTOMER_SIGNUP_LIMIT: '1000'`, salvo la del límite.
  - Para mandar la cookie de clienta, las e2e usan la ayuda `signUpCustomer(app, input)` de `services/api/test/support/accounts.ts` (tarea 7.1), que devuelve la cuenta y la cabecera `cookie`.
- **Pruebas de la tienda.** Las pruebas de páginas usan el contenedor con `locals: testLocals(…)` y leen las cookies con `setCookies(response)`. Lo que depende del servidor construido (cookies reenviadas con sus atributos, `volver` externo, el middleware) va en `check:proxy` (10.10).
- **Funciones de 25 líneas.** El lint impone 25 líneas por función, sin líneas en blanco ni comentarios, también en pruebas. Un `describe` largo se parte en funciones `xxxCases(make)`.
- **Contratos.** En cada contrato contra Postgres van primero los casos que siembran y leen. Ningún valor sembrado en un contrato compartido puede ser uno que el esquema rechaza (uuid válidos, teléfonos E.164, SKU y `slug` válidos).
- **UI.** Antes de escribir HTML, CSS o JavaScript de cliente, la tarea usa la skill `modern-web-guidance`; sigue `.ux/config.yaml` y `.ux/standard/` y usa solo los tokens de `.ux/standard/tokens.json`. Las tareas que cierran una pantalla corren `ux-check`.
- **Si el texto de una tarea choca con el código o con `design.md`**, se para con el árbol limpio y se informa; no se decide por cuenta propia.

### Orden de los grupos

Las tareas van en el orden de su número. Solo pueden ir a la vez, en otro árbol (`git worktree add`, con `pnpm install:all`), tareas que no corren e2e de la API, no dependen una de otra y no tocan los mismos archivos: la cadena 9.1 a 9.4 de la tienda puede ir en paralelo con los grupos 2 a 8, y 11.1 con cualquier tarea de la API. El resto, en serie.

## 1. Esquema y configuración

- [ ] 1.1 [shared] Variables de cuentas.
  - Archivos: modifica `services/api/src/shared/infrastructure/config/env.schema.ts`, `services/api/src/shared/infrastructure/config/env.schema.spec.ts` y `services/api/test/config.e2e-spec.ts`.
  - Hace (D13): las variables de la tabla con su valor por defecto, su rango y un comentario de una línea cada una; un `superRefine` exige `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` juntas y nombra las dos en el error.
  - Pruebas: CA «Defaults»; CA «Only one Google credential»; cada variable fuera de rango (`0`, el máximo más 1, `diez`) impide arrancar; `SHOP_PUBLIC_URL` `tienda` y `GOOGLE_ISSUER` `x` impiden arrancar.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/config/env.schema.spec.ts`; 2) `pnpm --dir services/api test:e2e test/config.e2e-spec.ts`; 3) el cierre.
  - Depende de: ninguna.

- [ ] 1.2 [infrastructure] Migración de las tablas de cuentas.
  - Archivos: crea `services/api/src/shared/infrastructure/database/migrations/1795100000001-CreateCustomerAccounts.ts`; modifica `docs/database.dbml` y `services/api/test/docs/dbml.e2e-spec.ts` (`TABLES` suma las siete tablas).
  - Hace (D1): las siete tablas con sus restricciones, el índice único parcial y el `CHECK` de contraseña con teléfono. Las columnas de `customer_sessions` y `customer_oidc_logins` salen de `SessionRecord` y `OidcTransaction` (`services/api/node_modules/@nestjs/authentication/dist/interfaces/`); lo opcional es nulo. `down` borra todo en orden inverso.
  - Pruebas: la e2e del dbml compara las siete tablas.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/docs/dbml.e2e-spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 1.3 [infrastructure] Migración de `orders.account_id`.
  - Archivos: crea `services/api/src/shared/infrastructure/database/migrations/1795100000002-AddOrderAccount.ts`; modifica `docs/database.dbml` (columna y nota de `orders`) y la entidad ORM de `orders` (columna `accountId`, nula, sin uso todavía).
  - Hace (D1): `ALTER TABLE orders ADD COLUMN account_id uuid NULL`, `FK_orders_account` con `ON DELETE SET NULL` e `IDX_orders_account_created`; `down` los quita.
  - Pruebas: la e2e del dbml compara `orders` con la columna nueva.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/docs/dbml.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/`; 3) el cierre.
  - Depende de: 1.2.

- [ ] 1.4 [shared] Throttlers de cuentas.
  - Archivos: modifica `services/api/src/shared/infrastructure/http/throttling.module.ts`.
  - Hace (D10): constantes `CUSTOMER_LOGIN_THROTTLER_NAME`, `CUSTOMER_SIGNUP_THROTTLER_NAME` y `WEB_ORDER_ACCOUNT_THROTTLER_NAME`, y los tres throttlers con sus variables. Ningún guard los usa todavía.
  - Pruebas: las e2e de los límites existentes siguen pasando.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/identity/auth-login.e2e-spec.ts`; 2) el cierre.
  - Depende de: 1.1.

## 2. Dominio y persistencia de `accounts`

- [ ] 2.1 [domain] Objetos de valor y errores de cuentas.
  - Archivos: crea `services/api/src/accounts/domain/value-objects/account-name.vo.ts`, `account-phone.vo.ts`, `plain-password.vo.ts`, `provider-identity.vo.ts`, `services/api/src/accounts/domain/value-objects/value-objects.spec.ts` y `services/api/src/accounts/domain/errors/account.errors.ts`.
  - Hace (D6): las reglas de cada objeto; los errores de D6, D8 y D11 como subclases de los de `shared/domain/errors/domain.error.ts`. Son estos:
    - `PhoneTakenError`, `IdentityTakenError` e `InvalidCredentialsError` (`UnauthenticatedError`).
    - `PasswordRequiresPhoneError`, `ResetAccountNotFoundError` y `ResetLinkInvalidError` (`NotFoundError`).
    - `WishlistFullError`.
  - Pruebas:
    - `AccountName`: «  Ana  » da «Ana»; vacío, solo espacios y 81 caracteres fallan.
    - `AccountPhone`: `+59171234567` vale y `71234567` falla.
    - `PlainPassword`: 7 y 129 caracteres fallan; 8 y 128 valen; no se recorta.
    - `ProviderIdentity`: `subject` vacío y de 256 caracteres fallan.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/domain/`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 2.2 [domain] `CustomerAccount`, `CustomerAccountsRepository`, su fake y su contrato.
  - Archivos: crea `services/api/src/accounts/domain/entities/customer-account.entity.ts`, `services/api/src/accounts/domain/entities/customer-account.entity.spec.ts`, `services/api/src/accounts/domain/customer-accounts.repository.port.ts`, `services/api/src/accounts/testing/in-memory-customer-accounts.ts`, `services/api/src/accounts/testing/customer-accounts.contract.ts` y `services/api/src/accounts/testing/in-memory-customer-accounts.spec.ts`.
  - Hace (D1, D6): la entidad (`setPassword` sin teléfono lanza `PasswordRequiresPhoneError`) y el puerto con su token, con estos métodos:
    - `createWithPassword` (número ocupado: `PhoneTakenError`), `createWithIdentity`, `findById`, `findByPasswordPhone`, `findByIdentity`;
    - `linkIdentity` (identidad de otra cuenta: `IdentityTakenError`; de la misma: sin cambios);
    - `update` (nombre, teléfono y hash; teléfono ocupado por otra cuenta con contraseña: `PhoneTakenError`);
    - `identitiesOf`.

    El fake aplica las mismas reglas.
  - Pruebas: la entidad. El contrato, en `seedCases`, `passwordCases` e `identityCases`:
    - primero, «crea con contraseña y lee por id y por número», y las dos lecturas traen el `passwordHash` sembrado (una cuenta de Google lo trae nulo);
    - después: número ocupado; cuenta de Google con el mismo número que una con contraseña (las dos existen); `findByPasswordPhone` no devuelve la de Google;
    - `linkIdentity` propia y ajena; `update` a un número ocupado;
    - CA «Number and Google without linking».
  - Verifica: 1) `pnpm --dir services/api test src/accounts/`; 2) el cierre.
  - Depende de: 2.1.

- [ ] 2.3 [infrastructure] `TypeOrmCustomerAccountsRepository`.
  - Archivos: crea `services/api/src/accounts/infrastructure/persistence/customer-account.orm-entity.ts`, `customer-identity.orm-entity.ts`, `typeorm-customer-accounts.repository.ts` y `services/api/test/accounts/typeorm-customer-accounts.repository.e2e-spec.ts`.
  - Hace (D1): el repositorio sobre las dos tablas.
    - `createWithIdentity` inserta cuenta e identidad en una transacción.
    - La violación de `UQ_customer_accounts_password_phone` se traduce a `PhoneTakenError` y la de `PK_customer_identities` a `IdentityTakenError`.
  - Pruebas: el contrato de 2.2 contra Postgres, con `make` que vacía las tablas de cuentas; además, CA «Two sign-ups at once» (dos `createWithPassword` simultáneos con `Promise.all`: uno resuelve, el otro lanza `PhoneTakenError`).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/typeorm-customer-accounts.repository.e2e-spec.ts`; 2) el cierre.
  - Depende de: 1.2 y 2.2.

- [ ] 2.4 [domain] `SavedCart`, `SavedCartsRepository`, su fake y su contrato.
  - Archivos: crea `services/api/src/accounts/domain/entities/saved-cart.entity.ts`, su `*.spec.ts`, `services/api/src/accounts/domain/saved-carts.repository.port.ts`, `services/api/src/accounts/testing/in-memory-saved-carts.ts`, `services/api/src/accounts/testing/saved-carts.contract.ts` y `services/api/src/accounts/testing/in-memory-saved-carts.spec.ts`.
  - Hace (D12): la entidad con `CartLine`, que junta los errores en un `FieldValidationError` con `lines[i].slug`, `lines[i].sku`, `lines[i].units` y `lines`; y el puerto con `get` y `put`.
  - Pruebas:
    - Entidad: SV «Zero units», SV «Repeated SKU», SV «Too many lines», 50 líneas valen, `units` 51 falla.
    - Contrato: primero «guarda y lee»; después SV «Empty at first» y SV «Replace the cart».
  - Verifica: 1) `pnpm --dir services/api test src/accounts/`; 2) el cierre.
  - Depende de: 2.1.

- [ ] 2.5 [infrastructure] `TypeOrmSavedCartsRepository`.
  - Archivos: crea `services/api/src/accounts/infrastructure/persistence/customer-cart.orm-entity.ts`, `typeorm-saved-carts.repository.ts` y `services/api/test/accounts/typeorm-saved-carts.repository.e2e-spec.ts`.
  - Hace (D12): `put` con `INSERT … ON CONFLICT (account_id) DO UPDATE`; `lines` en `jsonb`.
  - Pruebas: el contrato de 2.4 contra Postgres (siembra la cuenta con el repositorio de 2.3).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/typeorm-saved-carts.repository.e2e-spec.ts`; 2) el cierre.
  - Depende de: 2.3 y 2.4.

- [ ] 2.6 [domain] `WishlistRepository`, su fake y su contrato.
  - Archivos: crea `services/api/src/accounts/domain/wishlist.repository.port.ts`, `services/api/src/accounts/testing/in-memory-wishlist.ts`, `services/api/src/accounts/testing/wishlist.contract.ts` y `services/api/src/accounts/testing/in-memory-wishlist.spec.ts`.
  - Hace (D11): `add(accountId, productId, now, max)` devuelve `'ADDED' | 'ALREADY' | 'FULL'`; también `remove`, `has` y `list`. `make()` devuelve `{ repo, seedAccount(), seedProduct() }` con ids uuid.
  - Pruebas: primero «guarda y lista»; después guardar dos veces da `ALREADY`; con `max` 2, el tercero da `FULL`; `remove` de uno que no está no falla; `list` del último guardado al primero; `has`.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/`; 2) el cierre.
  - Depende de: 2.1.

- [ ] 2.7 [infrastructure] `TypeOrmWishlistRepository`.
  - Archivos: crea `services/api/src/accounts/infrastructure/persistence/wishlist-item.orm-entity.ts`, `typeorm-wishlist.repository.ts` y `services/api/test/accounts/typeorm-wishlist.repository.e2e-spec.ts`; amplía `services/api/test/orders/orders-sql.ts` (o el archivo de ayudas SQL de la carpeta) con `insertPublishedProduct(db)` si no existe una ayuda equivalente.
  - Hace (D11): `add` en una transacción con `SELECT … FOR UPDATE` sobre la fila de la cuenta, conteo e `INSERT … ON CONFLICT DO NOTHING`.
  - Pruebas: el contrato de 2.6 contra Postgres; además, con 99 productos guardados, dos `add` simultáneos de productos distintos dejan 100 y uno da `FULL`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/typeorm-wishlist.repository.e2e-spec.ts`; 2) el cierre.
  - Depende de: 2.3 y 2.6.

- [ ] 2.8 [domain] `PasswordResetsRepository`, su fake y su contrato.
  - Archivos: crea `services/api/src/accounts/domain/password-resets.repository.port.ts`, `services/api/src/accounts/testing/in-memory-password-resets.ts`, `services/api/src/accounts/testing/password-resets.contract.ts` y `services/api/src/accounts/testing/in-memory-password-resets.spec.ts`.
  - Hace (D8): `issue({ accountId, hash, createdBy, expiresAt, now })` y `consume({ tokenHash, passwordHash, now })`, que devuelve `accountId | null`. `make()` devuelve:
    - `{ repo, seedAccount({ withGoogle }), seedSession(accountId) }`;
    - y para leer: `passwordHashOf`, `identityCount` y `sessionCount`.
  - Pruebas:
    - Primero, «emite y consume»: devuelve la cuenta, pone el hash y deja 0 identidades y 0 sesiones.
    - Después: un hash desconocido da `null` sin cambios; consumir dos veces da `null` la segunda; uno vencido da `null`.
    - Emitir otro invalida el anterior (PR «A new link voids the previous one»).
  - Verifica: 1) `pnpm --dir services/api test src/accounts/`; 2) el cierre.
  - Depende de: 2.1.

- [ ] 2.9 [infrastructure] `TypeOrmPasswordResetsRepository`.
  - Archivos: crea `services/api/src/accounts/infrastructure/persistence/password-reset.orm-entity.ts`, `typeorm-password-resets.repository.ts` y `services/api/test/accounts/typeorm-password-resets.repository.e2e-spec.ts`.
  - Hace (D8): `issue` en una transacción (borra los sin usar de la cuenta e inserta); `consume` con los cuatro pasos de D8 en una transacción. `created_by` es un `uuid` sin clave foránea (D1), así que el contrato no necesita sembrar personal.
  - Pruebas: el contrato de 2.8 contra Postgres (`seedSession` inserta en `customer_sessions`); además, PR «Two uses at once»: dos `consume` simultáneos, uno devuelve la cuenta y el otro `null`, y el hash final es el del ganador. También PR «What the table holds».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/typeorm-password-resets.repository.e2e-spec.ts`; 2) el cierre.
  - Depende de: 2.3 y 2.8.

## 3. Puertos de servicio de `accounts`

- [ ] 3.1 [application] [infrastructure] `CustomerPasswordHasherPort` y `PackageCustomerPasswordHasher`.
  - Archivos: crea `services/api/src/accounts/application/ports/customer-password-hasher.port.ts`, `services/api/src/accounts/infrastructure/external/package-customer-password-hasher.ts`, `services/api/src/accounts/testing/fake-password-hasher.ts`, `services/api/src/accounts/testing/password-hasher.contract.ts` y `services/api/src/accounts/testing/password-hasher.spec.ts`.
  - Hace (D6): `hash(plain)` y `verify(plain, hash | null)`. El adaptador envuelve `PasswordHasher` del paquete con `logN` de `AUTH_SCRYPT_LOG_N` y pasa `undefined` cuando no hay hash. El fake usa un prefijo reversible.
  - Pruebas: el contrato, contra el fake y contra el adaptador con `logN` bajo: verificar la correcta da `true`, una errada `false` y `null` `false`; dos hashes de la misma contraseña son distintos.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/testing/password-hasher.spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 3.2 [application] [infrastructure] `ResetTokensPort` y `RandomResetTokens`.
  - Archivos: crea `services/api/src/accounts/application/ports/reset-tokens.port.ts`, `services/api/src/accounts/infrastructure/external/random-reset-tokens.ts`, `services/api/src/accounts/testing/fake-reset-tokens.ts`, `services/api/src/accounts/testing/reset-tokens.contract.ts` y `services/api/src/accounts/testing/reset-tokens.spec.ts`.
  - Hace (D8): `generate()` da `{ token, hash }` y `hash(token)` da el SHA-256 en hexadecimal.
  - Pruebas: el contrato, contra los dos: `hash(generate().token)` es igual al `hash` generado; dos tokens seguidos son distintos. Solo contra el adaptador: el token tiene 43 caracteres base64url y el hash 64 hexadecimales.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/testing/reset-tokens.spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 3.3 [infrastructure] Almacenes `sessions` y `oidcStates` de clientas.
  - Archivos: crea `services/api/src/accounts/infrastructure/persistence/customer-session.orm-entity.ts`, `customer-oidc-login.orm-entity.ts`, `typeorm-customer-session.store.ts`, `typeorm-customer-oidc-state.store.ts` y `services/api/test/accounts/customer-auth-stores.e2e-spec.ts`.
  - Hace (D1): implementan `SessionStore` y `OidcStateStore` según los comentarios de cada método en `services/api/node_modules/@nestjs/authentication/dist/interfaces/`.
    - `deleteSession` devuelve si borró.
    - `consumeOidcState` es un `DELETE … RETURNING` atómico.
    - `saveOidcState` borra los vencidos y conserva como máximo el tope de pendientes, global y no por proveedor, que el almacén recibe al construirse: 100 en el módulo; en esta e2e, el mismo número que `maxPending`.
  - Pruebas: `authenticationStoreContract(create, { contracts: ['sessions', 'oidcStates'], concurrent: true, maxPending })`, con `create` que vacía las dos tablas (no tienen clave foránea a la cuenta, D1).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/customer-auth-stores.e2e-spec.ts`; 2) el cierre.
  - Depende de: 1.2.

- [ ] 3.4 [application] `CustomerSessionsPort`, su fake y su contrato.
  - Archivos: crea `services/api/src/accounts/application/ports/customer-sessions.port.ts`, `services/api/src/accounts/testing/fake-customer-sessions.ts`, `services/api/src/accounts/testing/customer-sessions.contract.ts` y `services/api/src/accounts/testing/fake-customer-sessions.spec.ts`.
  - Hace (D6): `open(accountId)`, `rotateCurrent()` (devuelve el id de la sesión nueva o `null`), `closeCurrent()`, `closeOthers(accountId, exceptSessionId)` y `closeAll(accountId)`. El fake lleva la sesión actual del «navegador». `make()` devuelve el puerto y `liveSessions(accountId)`.
  - Pruebas: el contrato es la prueba del fake, lo que los casos de uso esperan del puerto; no corre contra el adaptador del paquete, que solo funciona completo dentro de un handler (D6). Primero «abre y cuenta»; después `rotateCurrent` da un id nuevo y la sesión vieja ya no está; `closeOthers` con ese id deja solo esa; `closeAll` deja 0; `rotateCurrent` sin sesión da `null`.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/testing/fake-customer-sessions.spec.ts`; 2) el cierre.
  - Depende de: ninguna.

## 4. Configuración raíz y sesión de clienta

- [ ] 4.1 [infrastructure] Módulo raíz del paquete.
  - Archivos: crea `services/api/src/authentication/authentication-root.module.ts`; modifica `services/api/src/identity/identity.module.ts` (quita `AuthenticationModule.forRootAsync`), `services/api/src/identity/infrastructure/external/authentication.options.ts` (renombra a `buildStaffAuthenticationOptions`) y `services/api/src/app.module.ts`.
  - Hace (D3): el módulo raíz arma `forRootAsync` con las opciones del personal. Las de clientas se suman en 4.3. `identity` sigue registrando `refreshTokens`.
  - Pruebas: las e2e del personal siguen pasando sin cambios.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/identity/`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 4.2 [shared] Marca y proveedor base de la sesión de clienta.
  - Archivos: crea `services/api/src/shared/infrastructure/auth/customer-session.ts` y `services/api/src/shared/infrastructure/auth/customer-session.spec.ts`.
  - Hace (D5): `CustomerPrincipal`, `CUSTOMER_ROUTE`, `CustomerSessionProvider` (abstracta, con `@Inject(Reflector)` por propiedad) y `CustomerRoute`.
  - Pruebas, con una subclase de prueba y un `ExecutionContext` armado a mano:
    - sin la marca en el método ni en la clase, `authenticate` devuelve `null` y no llama a `super`;
    - con la marca en la clase, sí llama;
    - `CustomerRoute({ optional: true })` deja en los metadatos `optional: true`, `public: false` y `providers` con `CustomerSessionProvider`.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/auth/customer-session.spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 4.3 [infrastructure] `AccountsModule` con sesión de clienta.
  - Archivos: crea `services/api/src/accounts/accounts.module.ts`, `services/api/src/accounts/infrastructure/external/customer-authentication.options.ts`, su `*.spec.ts` y `services/api/src/accounts/infrastructure/http/customer-session-auth.provider.ts`; modifica `services/api/src/authentication/authentication-root.module.ts` (junta las opciones) y `services/api/src/app.module.ts`.
  - Hace (D3, D4, D5):
    - `buildCustomerAuthenticationOptions(settings, clock)` devuelve solo el bloque `session`, con `now: () => clock.now().getTime()`; la fábrica del módulo raíz inyecta `CLOCK` y se lo pasa (`forRootAsync` lleva `imports: [ClockModule]` e `inject: [ConfigService, CLOCK]`, porque `ClockModule` no es global) (el bloque `oidc` llega después, en la tarea de Google, junto con su resolvedor).
    - El módulo enlaza los repositorios de 2.3, 2.5, 2.7 y 2.9 y los puertos de 3.1 y 3.2, registra los almacenes de 3.3 con `registerSource({ sessions, oidcStates })` y provee `CustomerSessionAuth` (`order: 1`).
  - Pruebas:
    - Las opciones: `cookieName` `clic_customer_sid`, `secure: false`, `sameSite` `lax`, las duraciones con `CUSTOMER_SESSION_DAYS` 30 y 7, y `session.now()` devuelve la hora del reloj recibido (un `FakeClock` adelantado cambia el valor).
    - La app arranca con `allowInMemoryStorage: false` (las e2e de `identity` siguen pasando).
  - Verifica: 1) `pnpm --dir services/api test src/accounts/infrastructure/external/`; 2) `pnpm --dir services/api test:e2e test/identity/auth-login.e2e-spec.ts test/health.e2e-spec.ts`; 3) el cierre.
  - Depende de: 2.3, 2.5, 2.7, 2.9, 3.1, 3.2, 3.3, 4.1 y 4.2.

- [ ] 4.4 [infrastructure] `PackageCustomerSessions`.
  - Archivos: crea `services/api/src/accounts/infrastructure/external/package-customer-sessions.ts` y `services/api/test/accounts/package-customer-sessions.e2e-spec.ts`; modifica `services/api/src/accounts/accounts.module.ts`.
  - Hace (D6): el adaptador del puerto de 3.4 sobre `SignInService` (`signIn`, `rotateSession` y `signOut`) y `SessionService` (`revokeAll` con `except`, y `list`). Fuera de un handler el adaptador solo funciona en parte (D6), así que esta e2e no corre el contrato de 3.4.
  - Pruebas (e2e con `startApp`, llamando al adaptador desde la prueba): `open(accountId)` deja 1 sesión vigente en `customer_sessions`; con dos abiertas, `closeOthers(accountId, id)` deja solo esa y `closeAll(accountId)` deja 0; fuera de un handler, `rotateCurrent()` da `null` y `closeCurrent()` no lanza. La cookie, la rotación y el cierre dentro de una petición se prueban en 7.1 y 7.2.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/package-customer-sessions.e2e-spec.ts`; 2) el cierre.
  - Depende de: 3.4 y 4.3.

## 5. Casos de uso de `accounts`

- [ ] 5.1 [application] Registrarse y entrar.
  - Archivos: crea `services/api/src/accounts/application/dtos/account.dtos.ts`, `services/api/src/accounts/application/use-cases/sign-up-customer.use-case.ts`, `sign-in-customer.use-case.ts` y `services/api/src/accounts/application/use-cases/sign-in.use-cases.spec.ts`.
  - Hace (D6): los dos casos de uso, que devuelven `AccountResult` (`id`, `name`, `phone`, `hasPassword` y `google`). Ninguno abre la sesión: eso lo hace el controlador.
  - Pruebas (con fakes):
    - registro: CA «New account» (sin la contraseña en el resultado), CA «Number already has a password», CA «Short password»; tres campos inválidos dan tres problemas;
    - entrada: CA «Right password», CA «Unknown number and wrong password look the same». El hasher se llama también sin cuenta (con `null`), y un número que no es E.164 da 401.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/application/use-cases/sign-in.use-cases.spec.ts`; 2) el cierre.
  - Depende de: 2.2 y 3.1.

- [ ] 5.2 [application] Mis datos, contraseña y salir.
  - Archivos: crea `services/api/src/accounts/application/use-cases/get-account.use-case.ts`, `update-account.use-case.ts`, `change-password.use-case.ts`, `sign-out-customer.use-case.ts` y `services/api/src/accounts/application/use-cases/account.use-cases.spec.ts`.
  - Hace (D6): los cuatro casos de uso.
  - Pruebas (con fakes):
    - datos: CA «Change the name», CA «Number of another password account»; una cuenta de Google puede usar cualquier número;
    - contraseña: CA «Change with the current password» (`rotateCurrent` y `closeOthers` con el id que devolvió), CA «Wrong current password», CA «Google account without WhatsApp»; crear contraseña en una de Google con número ocupado da 422 en `phone`;
    - salir: llama a `closeCurrent`.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/application/use-cases/account.use-cases.spec.ts`; 2) el cierre.
  - Depende de: 3.4 y 5.1.

- [ ] 5.3 [application] Entrar y conectar con una identidad externa.
  - Archivos: crea `services/api/src/accounts/application/use-cases/sign-in-with-identity.use-case.ts`, `link-identity.use-case.ts` y `services/api/src/accounts/application/use-cases/identity.use-cases.spec.ts`.
  - Hace (D7): `SignInWithIdentityUseCase({ provider, subject, name })` busca o crea, y si `createWithIdentity` lanza `IdentityTakenError` relee. `LinkIdentityUseCase({ accountId, provider, subject })` deja pasar `IdentityTakenError`.
  - Pruebas: CA «First sign-in with Google» (nombre recortado a 80; vacío da `null`), CA «Returning with Google», CA «Connect Google», CA «Google of another account» y la carrera de dos primeras entradas (con un fake que lanza `IdentityTakenError` la primera vez).
  - Verifica: 1) `pnpm --dir services/api test src/accounts/application/use-cases/identity.use-cases.spec.ts`; 2) el cierre.
  - Depende de: 2.2.

- [ ] 5.4 [application] Enlace de contraseña.
  - Archivos: crea `services/api/src/accounts/application/use-cases/create-reset-link.use-case.ts`, `use-reset-link.use-case.ts` y `services/api/src/accounts/application/use-cases/reset.use-cases.spec.ts`.
  - Hace (D8): los dos casos de uso, con `ClockPort`, `CUSTOMER_RESET_TTL_SECONDS` y `SHOP_PUBLIC_URL` por inyección de valores. `CreateResetLinkUseCase` recibe el número y `createdBy`.
  - Pruebas (con fakes y `FakeClock`): PR «Link created» (URL, vencimiento, nombre y teléfono), PR «No password account for the number», 422 con un número inválido, PR «Link used», PR «Link already used» y una contraseña de 7 caracteres da 422 sin gastar el enlace.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/application/use-cases/reset.use-cases.spec.ts`; 2) el cierre.
  - Depende de: 2.8, 3.1 y 3.2.

- [ ] 5.5 [application] Carrito guardado.
  - Archivos: crea `services/api/src/accounts/application/use-cases/get-saved-cart.use-case.ts`, `replace-saved-cart.use-case.ts` y `services/api/src/accounts/application/use-cases/saved-cart.use-cases.spec.ts`.
  - Hace (D12): leer y reemplazar.
  - Pruebas: SV «Empty at first», SV «Replace the cart» y SV «Zero units» (no se guarda).
  - Verifica: 1) `pnpm --dir services/api test src/accounts/application/use-cases/saved-cart.use-cases.spec.ts`; 2) el cierre.
  - Depende de: 2.4.

- [ ] 5.6 [application] `WishlistProductsPort`, su fake y su contrato.
  - Archivos: crea `services/api/src/accounts/application/ports/wishlist-products.port.ts`, `services/api/src/accounts/testing/fake-wishlist-products.ts`, `services/api/src/accounts/testing/wishlist-products.contract.ts` y `services/api/src/accounts/testing/fake-wishlist-products.spec.ts`.
  - Hace (D11): `publishedIdBySlug(slug)` y `cards(ids)`. `make()` devuelve `{ port, seedProduct({ slug, published }) }`, que da el id.
  - Pruebas: primero «siembra y resuelve un publicado»; después un despublicado y un `slug` que no existe no se resuelven con `publishedIdBySlug`; `cards` no trae los despublicados y trae `slug` en cada tarjeta; lista vacía da mapa vacío.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/testing/fake-wishlist-products.spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 5.7 [application] Casos de uso de la lista de deseos.
  - Archivos: crea `services/api/src/accounts/application/use-cases/save-to-wishlist.use-case.ts`, `remove-from-wishlist.use-case.ts`, `is-saved.use-case.ts`, `list-wishlist.use-case.ts` y `services/api/src/accounts/application/use-cases/wishlist.use-cases.spec.ts`.
  - Hace (D11): los cuatro casos de uso, con el máximo de 100.
  - Pruebas (con fakes): WL «Save a product», WL «Save twice», WL «Unpublished product», WL «Full list», WL «Remove twice», quitar un producto despublicado responde sin error y lo deja guardado, WL «Saved product» y WL «Product unpublished after saving» (no sale y, publicado otra vez, vuelve).
  - Verifica: 1) `pnpm --dir services/api test src/accounts/application/use-cases/wishlist.use-cases.spec.ts`; 2) el cierre.
  - Depende de: 2.6 y 5.6.

## 6. Lecturas públicas de `catalog` para la lista

- [ ] 6.1 [domain] [infrastructure] `PublicCatalogReader`: id por `slug` y tarjetas por id.
  - Archivos: modifica `services/api/src/catalog/domain/public-catalog.reader.port.ts`, `services/api/src/catalog/infrastructure/persistence/sql-public-catalog.reader.ts`, el fake del lector y su contrato. Búscalos con `grep -rln "PublicCatalogReader" services/api/src/catalog/testing services/api/test/catalog`.
  - Hace (D11): suma dos métodos.
    - `publishedIdBySlug(slug)`: solo producto y categoría activos con al menos una variante activa, la misma regla que `findBySlug`.
    - `cardsByIds(ids)`: `PublishedProduct[]` con `id`, en una consulta con `= ANY`.

    `PublishedProduct` suma `id`.
  - Pruebas: casos nuevos del contrato, contra el fake y contra Postgres. Los de siembra y lectura van primero.
  - Verifica: 1) `pnpm --dir services/api test src/catalog/`; 2) la e2e del contrato del lector; 3) el cierre.
  - Depende de: ninguna.

- [ ] 6.2 [application] Casos de uso públicos de `catalog` para otros contextos.
  - Archivos: crea `services/api/src/catalog/application/use-cases/find-published-product-id.use-case.ts`, `list-public-cards.use-case.ts` y su `*.spec.ts`; modifica `services/api/src/catalog/catalog.module.ts` (los exporta) y, si el mapeo de la tarjeta vive dentro de `ListPublicCatalogUseCase`, lo saca a una función que los dos usan.
  - Hace (D11): `FindPublishedProductIdUseCase` devuelve `{ productId } | null`, solo de un producto publicado. `ListPublicCardsUseCase({ productIds })` devuelve `Map<id, PublicProductCardResult>`.
  - Pruebas: con el fake del lector, la tarjeta de `ListPublicCardsUseCase` es igual a la de `ListPublicCatalogUseCase` para el mismo producto (WL «Card shape» del lado de `catalog`).
  - Verifica: 1) `pnpm --dir services/api test src/catalog/`; 2) el cierre.
  - Depende de: 6.1.

- [ ] 6.3 [infrastructure] `CatalogWishlistProducts`.
  - Archivos: crea `services/api/src/accounts/infrastructure/catalog/catalog-wishlist-products.adapter.ts` y `services/api/test/accounts/catalog-wishlist-products.e2e-spec.ts`; modifica `services/api/src/accounts/accounts.module.ts` (importa `CatalogModule`).
  - Hace (D11): el adaptador sobre los casos de uso de 6.2.
  - Pruebas: el contrato de 5.6 contra el adaptador, con productos sembrados por la API del personal. Además, WL «Card shape»: las claves de cada tarjeta son las de una tarjeta de `GET /public/catalog/products`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/catalog-wishlist-products.e2e-spec.ts`; 2) el cierre.
  - Depende de: 4.3, 5.6 y 6.2.

## 7. Rutas de `accounts`

- [ ] 7.1 [infrastructure] Registrarse, entrar y salir.
  - Archivos: crea `services/api/src/accounts/infrastructure/http/customer-auth.controller.ts`, `customer-auth.schemas.ts`, `customer-login-throttler.guard.ts`, `customer-signup-throttler.guard.ts`, `services/api/test/support/accounts.ts` (`signUpCustomer`, `customerCookie`) y `services/api/test/accounts/customer-auth.e2e-spec.ts`; modifica `services/api/src/accounts/accounts.module.ts`.
  - Hace (D6, D10): `POST /customer/auth/signup` (201), `POST login` (200) y `POST logout` (204).
    - `signup` y `login` abren la sesión con `CustomerSessionsPort.open` y responden `Cache-Control: no-store`.
    - El guard de entrada cuenta por `phone` normalizado (recortado), o por IP sin número.
  - Pruebas:
    - CA «New account» (la respuesta trae `Set-Cookie` `clic_customer_sid` `HttpOnly`) y CA «Two sign-ups at once» (`Promise.all`, uno 201 y otro 422).
    - CA «Right password», CA «Unknown number and wrong password look the same» y CA «Sign out» (después de `logout`, `customer_sessions` ya no tiene la fila de esa cookie; que la cookie copiada deja de valer en una ruta de clienta se prueba en la tarea de «Mis datos»).
    - CA «Eleventh attempt for one number», CA «Other numbers are not affected», y el registro número 21 de una IP recibe 429.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/customer-auth.e2e-spec.ts`; 2) el cierre.
  - Depende de: 1.4, 4.4, 5.1 y 5.2.

- [ ] 7.2 [infrastructure] Mis datos y contraseña.
  - Archivos: crea `services/api/src/accounts/infrastructure/http/customer-account.controller.ts`, `customer-account.schemas.ts` y `services/api/test/accounts/customer-account.e2e-spec.ts`; modifica `services/api/src/accounts/accounts.module.ts`.
  - Hace (D6): `GET`, `PATCH` y `PUT password` en `customer/me`, con `@CustomerRoute()` y `Cache-Control: no-store`.
  - Pruebas: CA «Change the name», CA «Number of another password account», CA «Change with the current password» (dos sesiones; después del cambio, la cookie vieja de este navegador y la del otro no valen y la nueva sí), CA «Wrong current password», CA «Sign out» (la cookie copiada antes de salir da 401 en `GET /customer/me`), CA «Expired session» (arranca con `startApp({ overrides: [{ token: CLOCK, useValue: clock }] })` y un `FakeClock` adelantado más allá de la duración) y `GET /customer/me` sin cookie da 401.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/customer-account.e2e-spec.ts`; 2) el cierre.
  - Depende de: 7.1.

- [ ] 7.3 [testing] Emisor OIDC de prueba.
  - Archivos: crea `services/api/test/support/oidc-issuer.ts` y `services/api/test/support/oidc-issuer.e2e-spec.ts`.
  - Hace (D7): `startOidcIssuer()` en `127.0.0.1`, puerto libre. Responde `/.well-known/openid-configuration`, `/jwks`, `/authorize` y `/token`.
    - `/authorize` redirige al `redirect_uri` con `code` y `state`, o con `error=access_denied` si la prueba lo pide.
    - `/token` firma un ID token RS256 con `iss`, `aud`, `sub`, `name`, `nonce`, `iat` y `exp`.
    - `nextSubject(sub, name)` y `cancelNext()` preparan la siguiente entrada.
    - `close()` cierra el servidor.
  - Pruebas: la autoprueba pide el discovery, sigue `/authorize` con PKCE y canjea el código en `/token`; el ID token se verifica con la clave del JWKS.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/support/oidc-issuer.e2e-spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 7.4 [infrastructure] Google: opciones, resolvedor y rutas.
  - Archivos: crea `services/api/src/accounts/infrastructure/external/customer-oidc.resolver.ts`, su `*.spec.ts`, `services/api/src/accounts/infrastructure/http/customer-oidc.controller.ts` y `public-account-options.controller.ts`; modifica `services/api/src/accounts/infrastructure/external/customer-authentication.options.ts` (bloque `oidc`), su `*.spec.ts` y `services/api/src/accounts/accounts.module.ts`.
  - Hace (D4, D7): el bloque `oidc` y el resolvedor entran juntos, porque el paquete no arranca con uno sin el otro. Rutas:
    - `GET /customer/auth/:provider/login?link=` y `GET /customer/auth/:provider/callback` responden `{ url }` en JSON con `@Public()` y el guard de registro.
    - `GET /public/account-options` responde `{ google }`.
  - Pruebas:
    - las opciones: con las dos credenciales, `providers('google')` trae el emisor de `GOOGLE_ISSUER` y `scopes` sin `email`; sin ellas, y con otro nombre, da `undefined`; `callbackUrl` es `<SHOP_PUBLIC_URL>/cuenta/entrar/:provider/regreso`; `oidc.now()` devuelve la hora del reloj recibido;
    - el resolvedor, con fakes de los casos de uso de 5.3: sin `linkTo` devuelve `{ id }`; con `linkTo` e `IdentityTakenError` devuelve `null`;
    - CA «Google not configured» en una e2e corta: la app sin las variables responde 404 y `google: false`.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/infrastructure/external/`; 2) `pnpm --dir services/api test:e2e test/accounts/customer-google-off.e2e-spec.ts` (créala en esta tarea); 3) el cierre.
  - Depende de: 5.3 y 7.1.

- [ ] 7.5 [infrastructure] Google de punta a punta con el emisor de prueba.
  - Archivos: crea `services/api/test/accounts/customer-google.e2e-spec.ts`.
  - Pruebas, con `startApp({ env: { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_ISSUER: <emisor> } })`. La prueba sigue la `url` hasta el emisor y vuelve al callback con la cookie `oidc_tx`:
    - entrada: CA «First sign-in with Google», CA «Returning with Google», CA «Customer cancels at Google» (400, sin cuenta), CA «Forged state» (400), CA «Repeated return» (400);
    - conectar: CA «Connect Google» (`link=true` con la cookie de sesión) y CA «Google of another account» (403);
    - CA «What is stored from Google» (consulta a `customer_identities` y `customer_accounts`).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/customer-google.e2e-spec.ts`; 2) el cierre.
  - Depende de: 7.3 y 7.4.

- [ ] 7.6 [infrastructure] Enlace de contraseña: rutas.
  - Archivos: crea `services/api/src/accounts/infrastructure/http/customer-reset-links.controller.ts` y `services/api/test/accounts/customer-reset.e2e-spec.ts`; modifica `services/api/src/accounts/infrastructure/http/customer-auth.controller.ts` (`POST reset`) y `services/api/src/accounts/accounts.module.ts`.
  - Hace (D8): `POST /customer-accounts/reset-links` (201) con `@Roles('GERENTE', 'ATENCION')` y `POST /customer/auth/reset` (204) con `@Public()` y el guard de registro.
  - Pruebas:
    - crear el enlace: PR «Link created», PR «A new link voids the previous one», PR «Dispatch cannot create links», PR «No password account for the number»;
    - usarlo: PR «Link used» (entra con la nueva, la cookie vieja no vale y `customer_identities` no tiene filas de la cuenta), PR «Link already used» y PR «Two uses at once» (`Promise.all`: un 204 y un 404).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/customer-reset.e2e-spec.ts`; 2) el cierre.
  - Depende de: 5.4 y 7.1.

- [ ] 7.7 [infrastructure] Carrito guardado y lista de deseos: rutas.
  - Archivos: crea `services/api/src/accounts/infrastructure/http/customer-cart.controller.ts`, `customer-wishlist.controller.ts`, sus esquemas y `services/api/test/accounts/customer-cart-wishlist.e2e-spec.ts`; modifica `services/api/src/accounts/accounts.module.ts`.
  - Hace (D11, D12): las rutas con `@CustomerRoute()`.
    - Carrito: `GET` y `PUT /customer/cart`.
    - Lista: `GET /customer/wishlist`, y `GET`, `PUT` y `DELETE /customer/wishlist/:slug`, con 200, 200, 200 y 204.
  - Pruebas: SV «Replace the cart», SV «Too many lines», SV «Without a session», WL «Save a product», WL «Unpublished product», WL «Remove twice», WL «Saved product», WL «Product unpublished after saving» y que una cuenta no lee el carrito de otra.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/customer-cart-wishlist.e2e-spec.ts`; 2) el cierre.
  - Depende de: 5.5, 5.7, 6.3 y 7.1.

- [ ] 7.8 [infrastructure] Separación del personal sobre la tabla de rutas.
  - Archivos: crea `services/api/test/accounts/route-separation.e2e-spec.ts` y `services/api/test/support/routes.ts` (`listRoutes(app)` con `DiscoveryService`, `MetadataScanner` y los metadatos `path` y `method` de Nest, más las marcas `CUSTOMER_ROUTE` y de `@Public()`).
  - Hace (D5): recorre todas las rutas y las clasifica en:
    - del personal: sin `@Public()` ni `CUSTOMER_ROUTE`;
    - de clienta;
    - públicas.
  - Pruebas: SA «Customer session on staff routes» (cada ruta del personal con solo la cookie de una clienta da 401 con `missing_credentials`: el guard global responde antes de que corra el controlador, y eso prueba que no se ejecuta nada), SA «Staff token on customer routes» y SA «Both credentials together». Una prueba falla si la lista de rutas del personal queda vacía o si una ruta no cae en ninguno de los tres grupos.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/route-separation.e2e-spec.ts`; 2) el cierre.
  - Depende de: 7.2, 7.4, 7.6 y 7.7.

## 8. Pedidos de la cuenta (`orders`)

- [ ] 8.1 [domain] [infrastructure] `OrderAccountLinksPort` y `SqlOrderAccountLinks`.
  - Archivos: crea `services/api/src/orders/domain/order-account-links.port.ts`, `services/api/src/orders/testing/fake-order-account-links.ts`, `services/api/src/orders/testing/order-account-links.contract.ts`, su `*.spec.ts` contra el fake, `services/api/src/orders/infrastructure/persistence/sql-order-account-links.ts` y `services/api/test/orders/sql-order-account-links.e2e-spec.ts`; modifica `services/api/src/orders/orders.module.ts`.
  - Hace (D9): `link(orderId, accountId)` devuelve `boolean`, con una escritura condicional. `make()` devuelve:
    - `{ links, seedOrder({ source, accountId }), seedAccount(), accountOf(orderId) }`;
    - en Postgres, `seedOrder` usa las ayudas de `orders-sql.ts` y `seedAccount` inserta en `customer_accounts`.
  - Pruebas: primero «siembra y enlaza un pedido `WEB` sin cuenta»; después ya suyo da `true`; de otra cuenta da `false` sin cambios; `STAFF` da `false`; un id que no existe da `false`. Contra Postgres, además, OH «Two claims at once» (`Promise.all` de dos cuentas: uno `true`, otro `false`).
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/`; 2) `pnpm --dir services/api test:e2e test/orders/sql-order-account-links.e2e-spec.ts`; 3) el cierre.
  - Depende de: 1.3.

- [ ] 8.2 [domain] `AccountOrdersReader`, su fake y su contrato.
  - Archivos: crea `services/api/src/orders/domain/account-orders.reader.port.ts`, `services/api/src/orders/testing/in-memory-account-orders.reader.ts`, `services/api/src/orders/testing/account-orders.reader.contract.ts` y `services/api/src/orders/testing/account-orders.reader.spec.ts`.
  - Hace (D9): `page(accountId, page, pageSize)` devuelve `{ total, rows }` con los campos de D9. `make()` devuelve:
    - `{ reader, seed({ accountId, status, createdAt, lines, reservation? }) }`;
    - `seed` da `{ id, number }`.
  - Pruebas: primero «siembra y lee un pedido» con todos los campos, incluido `expiresAt`; después OH «Two orders» (orden), OH «Second page», OH «Same number, no link» (un pedido sin cuenta no sale) y uno de otra cuenta no sale.
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/account-orders.reader.spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 8.3 [infrastructure] `SqlAccountOrdersReader`.
  - Archivos: crea `services/api/src/orders/infrastructure/persistence/sql-account-orders.reader.ts` y `services/api/test/orders/sql-account-orders.reader.e2e-spec.ts`; modifica `services/api/src/orders/orders.module.ts`.
  - Hace (D9): dos consultas, la página por `(account_id, created_at DESC, id)` con `count(*) OVER ()`, y las líneas y reservas de esos pedidos con `= ANY`.
  - Pruebas: el contrato de 8.2 contra Postgres; además, la página de 20 pedidos hace las mismas consultas que la de 2 (cuenta las consultas con el registro de TypeORM, como la e2e del catálogo).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/sql-account-orders.reader.e2e-spec.ts`; 2) el cierre.
  - Depende de: 1.3 y 8.2.

- [ ] 8.4 [application] Listar y reclamar pedidos de la cuenta.
  - Archivos: crea `services/api/src/orders/application/use-cases/list-account-orders.use-case.ts`, `claim-order.use-case.ts` y `services/api/src/orders/application/use-cases/account-orders.use-cases.spec.ts`; modifica el archivo de `toPublicOrder` (`publicOrderFrom`, D9) y su prueba de claves.
  - Hace (D9): los dos casos de uso. `ListAccountOrdersUseCase` pide las descripciones en una sola llamada.
  - Pruebas (con fakes): OH «Two orders» con las claves de `PublicOrderResult`; las descripciones se piden una vez para toda la página; OH «Claim the order just placed», OH «Order of another account» (`OrderNotFoundError`) y un id que no es uuid da `OrderNotFoundError`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/account-orders.use-cases.spec.ts`; 2) el cierre.
  - Depende de: 8.1 y 8.2.

- [ ] 8.5 [application] El pedido web con sesión se enlaza a la cuenta.
  - Archivos: modifica `services/api/src/orders/application/dtos/web-order.dtos.ts`, `services/api/src/orders/application/use-cases/place-web-order.use-case.ts` y su `*.spec.ts`.
  - Hace (D9): `accountId` en el comando; después de delegar, `link` solo si hay cuenta. El resultado no cambia la respuesta.
  - Pruebas (con fakes): con cuenta, se llama a `link` con el id del pedido; sin cuenta, no; WC «Replay by another account» (`link` da `false` y la respuesta es la original); un error del delegado no llama a `link`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/place-web-order.use-case.spec.ts`; 2) el cierre.
  - Depende de: 8.1.

- [ ] 8.6 [infrastructure] `POST /public/orders` con sesión opcional y límite por cuenta.
  - Archivos: modifica `services/api/src/orders/infrastructure/http/public-orders.controller.ts` (`POST` deja `@Public()` y lleva `@CustomerRoute({ optional: true })`), `services/api/src/orders/infrastructure/http/web-order-throttler.guard.ts` y su prueba, y la e2e del límite por IP de `web-order-flow`; crea `services/api/test/orders/web-order-account.e2e-spec.ts`.
  - Hace (D5, D9, D10): el controlador pasa `accountId` desde `@CurrentUser()` cuando es un `CustomerPrincipal`, y el guard elige el throttler.
  - Pruebas:
    - WC «Order with a session» y WC «Order without a session»;
    - WC «Signed-in order on an exhausted IP» y WC «Eleventh order of one account» (con `WEB_ORDER_LIMIT: '1000'` salvo en el primero);
    - WC «Another account on the same IP» y WC «Replay by another account»;
    - un token del Gerente en `POST /public/orders` deja el pedido sin cuenta;
    - una cookie desconocida crea el pedido sin cuenta y sin 401.

    Las e2e del límite por IP existentes siguen pasando.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/web-order-account.e2e-spec.ts`; 2) las e2e de `test/orders/` con «public-orders» o «web-order» en el nombre; 3) el cierre.
  - Depende de: 1.4, 4.3, 7.1 y 8.5.

- [ ] 8.7 [infrastructure] Rutas de pedidos de la cuenta.
  - Archivos: crea `services/api/src/orders/infrastructure/http/customer-orders.controller.ts`, su esquema y `services/api/test/orders/customer-orders.e2e-spec.ts`; modifica `services/api/src/orders/orders.module.ts`.
  - Hace (D9): `GET /customer/orders?page=` y `POST /customer/orders/claim`, con `@CustomerRoute()` y `Cache-Control: no-store`.
  - Pruebas: OH «Claim the order just placed», OH «Order of another account», OH «Two orders», OH «Second page», OH «Without a session» y OH «Same number, no link» (un pedido sin sesión del mismo teléfono de la cuenta no sale).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/customer-orders.e2e-spec.ts`; 2) el cierre.
  - Depende de: 7.1, 8.3, 8.4 y 8.6.

- [ ] 8.8 [infrastructure] Flujo completo de la API.
  - Archivos: crea `services/api/test/accounts/customer-journey.e2e-spec.ts`.
  - Pruebas: con stock ingresado, una persona hace un pedido sin sesión y se registra; reclama ese pedido; hace otro pedido con sesión; `GET /customer/orders` trae los dos, del más nuevo al más viejo, sin teléfono ni nombres. Después cierra sesión y la lista responde 401. Corre de nuevo la e2e de 7.8, que ahora incluye las rutas de `orders`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/customer-journey.e2e-spec.ts test/accounts/route-separation.e2e-spec.ts`; 2) el cierre.
  - Depende de: 7.8 y 8.7.

## 9. Tienda: piezas puras

- [ ] 9.1 [shop] `volver` y cookies de cuenta.
  - Archivos: crea `apps/shop/src/lib/return-to.ts`, `apps/shop/src/lib/return-to.test.ts`, `apps/shop/src/lib/account-cookies.ts` y `apps/shop/src/lib/account-cookies.test.ts`.
  - Hace (D14): `safeReturn`, `SHOP_COOKIE_OF`, `shopCookiesFrom` y `apiCookieHeader`.
  - Pruebas:
    - `volver`: `/p/x` vale; `//x`, `/\x`, `https://x`, vacío y `javascript:x` dan `/cuenta`.
    - Cookies: `clic_customer_sid=abc; Max-Age=2592000` da `cuenta` con `maxAge` 2592000, `httpOnly`, `sameSite` `lax`, `path` `/` y `secure` según la opción; `Max-Age=0` borra; `oidc_tx` da `cuenta_google`; una cookie desconocida se ignora; `apiCookieHeader` arma `clic_customer_sid=abc; oidc_tx=def`.
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/return-to.test.ts src/lib/account-cookies.test.ts`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 9.2 [shop] Cliente de cuenta de la API.
  - Archivos: crea `apps/shop/src/lib/account-api.ts` y `apps/shop/src/lib/account-api.test.ts`.
  - Hace (D14): `accountCall(path, { method, body, session, oidc, clientIp })` y las funciones con nombre de cada ruta de D6 a D12, más `accountOptions()` con caché de 15 s.
  - Pruebas (con un `fetch` falso, como `orders.test.ts`):
    - manda `cookie` y `X-Forwarded-For` solo cuando los hay y devuelve las cookies de `getSetCookie()`;
    - una API caída lanza `AccountUnavailableError`;
    - `accountOptions` no repite la llamada dentro de 15 s.
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/account-api.test.ts`; 2) el cierre.
  - Depende de: 9.1.

- [ ] 9.3 [shop] Juntar carritos y teléfono local.
  - Archivos: crea `apps/shop/src/lib/cart-merge.ts` y `apps/shop/src/lib/cart-merge.test.ts`; modifica `apps/shop/src/lib/phone.ts` (`localBoPhone`) y `apps/shop/src/lib/phone.test.ts`.
  - Hace (D14): `mergeCarts(saved, cookie, rules)` y `localBoPhone`.
  - Pruebas: SC «Same SKU in both»; SC «Over the limit» (`dropped` trae la línea); con `rules` `null` junta las dos listas hasta 50 líneas y `dropped` solo trae lo que pasa de 50; dos carritos vacíos dan vacío; `localBoPhone('+59171234567')` da `7123 4567` y `+5491112345678` queda igual.
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/cart-merge.test.ts src/lib/phone.test.ts`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 9.4 [shop] Terminar la entrada.
  - Archivos: crea `apps/shop/src/lib/finish-sign-in.ts` y `apps/shop/src/lib/finish-sign-in.test.ts`.
  - Hace (D14): `finishSignIn({ cookies, api, volver, rules })` con los cinco pasos, cada uno en su propio `try`, y devuelve el destino.
  - Pruebas (con una `api` falsa que registra las llamadas):
    - el orden de las llamadas es carrito, reclamo y lista;
    - SAP «Claim fails» (un 404 del reclamo no corta, y la lista se guarda igual);
    - sin `ultimo_pedido` no reclama y sin `deseo_pendiente` no guarda;
    - `volver` externo da `/cuenta`;
    - la cookie del carrito queda con el resultado de juntar.
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/finish-sign-in.test.ts`; 2) el cierre.
  - Depende de: 9.1, 9.2 y 9.3.

## 10. Tienda: páginas

- [ ] 10.1 [shop] Acceso «Cuenta» en la cabecera y `robots.txt`.
  - Archivos:
    - crea `apps/shop/src/components/AccountNavLink.astro`;
    - modifica `apps/shop/src/middleware.ts` (`locals.signedIn`), `apps/shop/src/env.d.ts`, `apps/shop/src/test/locals.ts` (`signedIn: false`), `apps/shop/src/components/StoreHeader.astro`, `apps/shop/src/components/icons.ts` (icono `user`), `apps/shop/src/lib/sitemap.ts`, `apps/shop/src/lib/sitemap.test.ts` y `apps/shop/src/pages/index.test.ts`.
  - Hace (D14): el icono «Cuenta» igual para todos y `Disallow: /cuenta`.
  - Pruebas: SAP «Header on a phone» (la cabecera tiene un enlace a `/cuenta` con nombre accesible «Cuenta», y la barra inferior sigue con 5 enlaces) y SCP «Private pages excluded». Usa `modern-web-guidance` para el enlace con icono.
  - Verifica: 1) `pnpm --dir apps/shop test`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 10.2 [shop] Entrar y crear la cuenta.
  - Archivos: crea `apps/shop/src/pages/cuenta/entrar.astro`, `apps/shop/src/pages/cuenta/crear.astro`, `apps/shop/src/components/AccountLayout.astro` (cabeceras privadas, `noindex` y aviso de un solo uso) y `apps/shop/src/pages/account-sign-in.test.ts`.
  - Hace (D14): `GET` pinta, y `POST` llama a la API, guarda la cookie de la tienda con `shopCookiesFrom`, corre `finishSignIn` y responde 303. Usa `modern-web-guidance` para los formularios (`autocomplete="tel"`, `autocomplete="current-password"` y `new-password`).
  - Pruebas (con `stubApi`, `testLocals` y `setCookies`):
    - entrar: SAP «Google not active», SAP «Wrong number or password», SAP «Buying without an account», SAP «Back to the product» y SAP «Foreign destination»;
    - crear: SAP «Bolivian number without code», SAP «Number already registered» y SAP «Order made before creating the account» (la API recibe el reclamo con el id de `ultimo_pedido`);
    - privacidad: SAP «Headers of an account page» en las dos páginas.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/account-sign-in.test.ts`; 2) el cierre.
  - Depende de: 9.4 y 10.1.

- [ ] 10.3 [shop] Entrar y conectar con Google.
  - Archivos: crea `apps/shop/src/pages/cuenta/entrar/google.astro`, `apps/shop/src/pages/cuenta/entrar/google/regreso.astro` y `apps/shop/src/pages/account-google.test.ts`.
  - Hace (D14): los dos pasos, con `cuenta_volver` y `cuenta_google`.
  - Pruebas (con `stubApi`):
    - `GET` responde 303 a la `url` de la API y deja `cuenta_google`;
    - el regreso con 200 guarda `cuenta`, borra `cuenta_google` y llega a `volver`;
    - SAP «Cancelled at Google» (400) y SAP «Google unavailable» (502);
    - conectar por `POST` reenvía la cookie `cuenta`, y un 403 da SAP «Google of another account».
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/account-google.test.ts`; 2) el cierre.
  - Depende de: 10.2.

- [ ] 10.4 [shop] Inicio de la cuenta, mis datos y salir.
  - Archivos: crea `apps/shop/src/pages/cuenta/index.astro`, `apps/shop/src/pages/cuenta/datos.astro`, `apps/shop/src/pages/cuenta/salir.astro` y `apps/shop/src/pages/account-home.test.ts`.
  - Hace (D14): las tres páginas. Un 401 de la API borra `cuenta` y lleva a entrar.
  - Pruebas:
    - SAP «Account without a session» y SAP «Sign out from the account» (borra `cuenta` y la cookie del carrito; 303 a `/`) y SC «Shared phone» (tras salir, `cartCount` es 0 y la cookie del carrito no está; la segunda mitad, que al entrar recupera su carrito, la cubre el paso de juntar de 9.4 con la cookie vacía);
    - SAP «Password changed», un 422 de `phone` junto al campo y «Conectar Google» solo si Google está activo y la cuenta no lo tiene;
    - una cookie que la API rechaza con 401 lleva a `/cuenta/entrar`.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/account-home.test.ts`; 2) el cierre.
  - Depende de: 10.2.

- [ ] 10.5 [shop] Mis pedidos y mi lista.
  - Archivos: crea `apps/shop/src/pages/cuenta/pedidos.astro`, `apps/shop/src/pages/cuenta/deseos.astro` y `apps/shop/src/pages/account-lists.test.ts`.
  - Hace (D14):
    - `/cuenta/pedidos` usa los textos de estado de `src/lib/order-status.ts` y pagina con `Pagination.astro`.
    - `/cuenta/deseos` pinta las tarjetas con `ProductCard.astro` y suma «Quitar de mi lista».
    - Su `POST` atiende `guardar` y `quitar`; sin sesión, `guardar` deja `deseo_pendiente` y lleva a entrar.
  - Pruebas: SAP «Order in the list», SAP «No orders», SAP «Remove from the list page», la lista vacía explica cómo guardar, y `guardar` sin sesión deja `deseo_pendiente` y responde 303 a `/cuenta/entrar?volver=/p/<slug>`.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/account-lists.test.ts`; 2) el cierre.
  - Depende de: 10.4.

- [ ] 10.6 [shop] Contraseña nueva.
  - Archivos: crea `apps/shop/src/pages/cuenta/nueva-clave.astro` y `apps/shop/src/pages/account-reset.test.ts`.
  - Hace (D14): el `GET` no llama a la API y el `POST` usa el enlace. Cabecera `Referrer-Policy: no-referrer`.
  - Pruebas: PR «Link preview» (el `GET` no hace ninguna llamada a `stubApi`), SAP «Link used», SAP «Expired link» y las cabeceras de la página.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/account-reset.test.ts`; 2) el cierre.
  - Depende de: 10.2.

- [ ] 10.7 [shop] Carrito y confirmación con sesión.
  - Archivos: modifica `apps/shop/src/pages/carrito.astro`, `apps/shop/src/components/CheckoutForm.astro`, `apps/shop/src/lib/orders.ts` (opción `session` de `placeWebOrder`) y su prueba; crea `apps/shop/src/pages/cart-session.test.ts`.
  - Hace (D14): con `signedIn`, el carrito de la cuenta es la verdad; el formulario llega con los datos de la cuenta; el teléfono que faltaba se guarda con `PATCH /customer/me`, esperado dentro de un `try` con un tiempo máximo de 2 s.
  - Pruebas: SC «Change with a session» (la API recibe `PUT /customer/cart` y la cookie copia la lista), SC «Another browser», SK «Form with the account data», SK «Google account without WhatsApp» (la API recibe `PATCH /customer/me { phone }`; si responde 500 o no responde en 2 s, el pedido responde igual) y un 401 de la API borra `cuenta` y sigue con la cookie. Las pruebas de `cart-page.test.ts` y `checkout.test.ts` siguen pasando.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/`; 2) el cierre.
  - Depende de: 9.2 y 10.4.

- [ ] 10.8 [shop] Invitaciones a crear la cuenta.
  - Archivos: crea `apps/shop/src/components/AccountInvite.astro` y `apps/shop/src/pages/account-invite.test.ts`; modifica `apps/shop/src/pages/carrito.astro` y `apps/shop/src/pages/pedido/[id].astro`.
  - Pruebas: SK «Invitation on the order page» y SK «Signed in»; la invitación está después de la acción principal en el orden del documento.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/account-invite.test.ts`; 2) el cierre.
  - Depende de: 10.7.

- [ ] 10.9 [shop] «Guardar en mi lista» en el detalle.
  - Archivos: crea `apps/shop/src/components/SaveToListForm.astro`; modifica `apps/shop/src/pages/p/[slug].astro` y `apps/shop/src/pages/product-page.test.ts`.
  - Hace (D14): el formulario secundario. Con `signedIn`, pregunta a la API y responde `Cache-Control: private, no-store`.
  - Pruebas: SCP «Save with a session», SCP «Save without a session» (el formulario lleva `accion=guardar` y el `slug`), SCP «Secondary action» y SAP «Catalog without a cookie» (sin `signedIn`, `stubApi` no recibe llamadas de cuenta y la respuesta no trae `private`).
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/product-page.test.ts`; 2) el cierre.
  - Depende de: 10.5.

- [ ] 10.10 [shop] `check:proxy` con cuentas.
  - Archivos: modifica `apps/shop/scripts/check-proxy.mjs`.
  - Hace (D14): la API de mentira responde también:
    - `POST /customer/auth/login` (con el `Set-Cookie` del design);
    - `GET /customer/me`, `GET /customer/orders`, `GET` y `PUT /customer/cart`, y `POST /customer/orders/claim`;
    - `GET /public/account-options`.

    Suma las tres comprobaciones de D14. Funciones de 25 líneas como máximo.
  - Pruebas: SAP «Cookie attributes behind the proxy», SAP «Foreign destination» y SAP «Without JavaScript» (el `POST` de formulario responde 303 con la sesión).
  - Verifica: 1) `SITE_URL=https://tienda.example.bo pnpm --dir apps/shop build` y `pnpm --dir apps/shop check:proxy` terminan sin errores; 2) el cierre.
  - Depende de: 10.2 y 10.5.

- [ ] 10.11 [shop] Revisión de UX de las páginas de cuenta.
  - Hace: corre `ux-check` sobre los archivos de la tienda cambiados en los grupos 9 y 10; corrige en esta tarea lo que marque como bloqueante (Fitts y Hick). En el navegador del desarrollo, a 360 y 390 px, mide `/cuenta/entrar`, `/cuenta/crear`, `/cuenta/datos`, `/cuenta/pedidos` y el detalle con «Guardar en mi lista» (SAP «Phone width», SAP «Header on a phone»).
  - Verifica: 1) el informe de `ux-check` en `.ux/reports/` sin bloqueantes; 2) `pnpm --dir apps/shop lint` y `pnpm --dir apps/shop test`; 3) el cierre.
  - Depende de: 10.3, 10.6, 10.8, 10.9 y 10.10.

## 11. Panel

- [ ] 11.1 [admin] Permiso, menú, proxy y teléfono.
  - Archivos:
    - modifica `apps/admin/src/lib/session.ts`, `apps/admin/src/lib/session.test.ts`, `apps/admin/src/layouts/AdminLayout.astro`, `apps/admin/src/lib/icons.ts` (icono `key`), `apps/admin/src/lib/proxy-paths.ts` y `apps/admin/src/lib/proxy-paths.test.ts`;
    - crea `apps/admin/src/lib/phone.ts` y `apps/admin/src/lib/phone.test.ts`.
  - Hace (D15): `accounts:reset` para Gerente y Atención; «Cuentas» en el menú; `customer-accounts/reset-links` permitido en el proxy; `toE164Bo` copiado de la tienda.
  - Pruebas: `can` de `accounts:reset` para los tres roles; el proxy acepta `customer-accounts/reset-links` y rechaza `customer-accounts` y `customer/me`; `toE164Bo` con los casos de la tienda.
  - Verifica: 1) `pnpm --dir apps/admin test src/lib/session.test.ts src/lib/proxy-paths.test.ts src/lib/phone.test.ts`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 11.2 [admin] Pantalla «Cuentas».
  - Archivos: crea `apps/admin/src/pages/cuentas.astro`, `apps/admin/src/components/ResetLinkForm.tsx`, `apps/admin/src/lib/reset-link.ts` (mensaje y `wa.me`) y `apps/admin/src/lib/reset-link.test.ts`.
  - Hace (D15): la pantalla y la isla. Usa `modern-web-guidance` (portapapeles y región viva).
  - Pruebas: ACA «Send by WhatsApp» (el mensaje de D15 y la dirección de `wa.me`; la dirección del enlace es la última línea del mensaje y nada la sigue), ACA «Who gets the link» y la hora «HH:MM» en la zona de Bolivia.
  - Verifica: 1) `pnpm --dir apps/admin test src/lib/reset-link.test.ts`; 2) `ux-check` sobre los archivos nuevos, sin bloqueantes; 3) el cierre.
  - Depende de: 11.1.

- [ ] 11.3 [admin] Flujo de Playwright de «Cuentas».
  - Archivos: crea `apps/admin/e2e/cuentas.spec.ts`; modifica `apps/admin/playwright.config.ts` (agrega `cuentas\.spec\.ts` a `testMatch` de `escritorio`, `iphone` y `movil-360`), `apps/admin/e2e/support/start-api.mjs` (agrega `CUSTOMER_SIGNUP_LIMIT: '1000'` a su `env`, porque los tres proyectos corren contra una sola API desde `127.0.0.1`) y `apps/admin/e2e/support/session.ts` (ayuda `createCustomerAccount(api, phone)` con `POST /customer/auth/signup` de la API de flujos).
  - Pruebas:
    - ACA «Link for a customer» (sesión de Atención);
    - ACA «Number without a password account»;
    - ACA «Dispatch does not see Accounts» (sesión de Despacho; abrir `/cuentas` lleva al inicio);
    - ACA «Result announced» (la región tiene `aria-live`);
    - a 360 px no hay desplazamiento horizontal.

    Cada prueba usa un teléfono distinto.
  - Verifica: 1) `pnpm test:flows` con la base levantada; 2) el cierre.
  - Depende de: 7.6 y 11.2.

## 12. Documentación y cierre

- [ ] 12.1 [documentación] `ARCHITECTURE.md`: patrón del contexto `accounts`.
  - Archivos: modifica `services/api/ARCHITECTURE.md`.
  - Hace: sección nueva «Patrón: cuentas de clienta (contexto `accounts`)». Cubre:
    - el módulo raíz del paquete (D3);
    - la marca y el proveedor base en `shared` (D5), y la regla de que una ruta de clienta lleva `@CustomerRoute()`;
    - el número sin verificar (D2);
    - el enlace del equipo (D8);
    - `OrderAccountLinksPort` como excepción a «toda acción pasa por `modify`» (D9);
    - la tabla de puertos con implementación y fake.
  - Verifica: 1) `pnpm --dir services/api lint`; 2) el cierre.
  - Depende de: 8.8.

- [ ] 12.2 [documentación] `.env.example` y notas de despliegue.
  - Archivos: modifica `services/api/.env.example`.
  - Hace (D13): las variables nuevas con un comentario cada una, sin valores en las de Google. Un comentario explica dónde se registra la dirección de regreso de Google y que `SHOP_PUBLIC_URL` es la del sitio público.
  - Verifica: 1) `pnpm secretlint` (o el escaneo de secretos del hook) sin hallazgos; 2) el cierre.
  - Depende de: 1.1.

- [ ] 12.3 [documentación] `openspec/ROADMAP.md` al día.
  - Archivos: modifica `openspec/ROADMAP.md`.
  - Hace: anota que las cuentas vuelven por decisión del dueño del 2026-12-08 y se aplican después de `web-order-flow`:
    - con número y contraseña, y Google;
    - con historial, lista de deseos y carrito guardado.

    Quita «favoritos» y «Cuentas con Google» de «Fuera de alcance»: TikTok sigue fuera. Pone el bloque en el orden de trabajo y actualiza la fecha.
  - Verifica: 1) `openspec validate --specs` sin errores; 2) el cierre.
  - Depende de: 11.3.

- [ ] 12.4 [documentación] Comprobación completa.
  - Hace: corre `pnpm check:full` desde la raíz con la base levantada, y después `SITE_URL=https://tienda.example.bo pnpm --dir apps/shop build` y `pnpm --dir apps/shop check:proxy`.
  - Verifica: 1) `pnpm check:full` termina sin errores; 2) `pnpm --dir apps/shop check:proxy` termina sin errores; 3) `git status` limpio.
  - Depende de: 10.11, 12.1, 12.2 y 12.3.

## Workflow follow-up

- Archivar el change con `/opsx:archive customer-accounts` cuando todo lo anterior esté hecho, después de archivar `web-order-flow`: los MODIFIED de `web-checkout`, `shop-cart` y `shop-checkout` necesitan esos specs en `openspec/specs/`.
