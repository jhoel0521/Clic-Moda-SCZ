# Tasks

## Cómo se ejecutan estas tareas

- **Antes de empezar.** Este change se aplica con `web-order-flow` ya aplicado y archivado. Usa las piezas de la tabla «Heredado de `web-order-flow`» (Anexo A de `design.md`) con el nombre y el archivo que da esa tabla. Si alguna no existe así, se para con el árbol limpio y se informa.
- **Dónde.** Las rutas se escriben completas desde la raíz del repositorio.
  - Las decisiones citadas son secciones de `design.md`: D1 a D20 y los Anexos A, B y C.
  - Los escenarios se citan con el prefijo de su spec y su título exacto. Los prefijos y sus archivos, en `openspec/changes/customer-accounts/specs/`:

    | Prefijo | Spec |
    |---|---|
    | CA | `customer-accounts/spec.md` |
    | PR | `customer-password-recovery/spec.md` |
    | OH | `customer-order-history/spec.md` |
    | WL | `customer-wishlist/spec.md` |
    | SV | `customer-saved-cart/spec.md` |
    | SAP | `shop-account-pages/spec.md` |
    | ACA | `admin-customer-accounts/spec.md` |
    | SA | `staff-auth/spec.md` |
    | WC | `web-checkout/spec.md` |
    | SC | `shop-cart/spec.md` |
    | SK | `shop-checkout/spec.md` |
    | SCP | `shop-catalog-pages/spec.md` |
- **Capas.** Cada tarea de `services/api` lleva su capa: `[domain]`, `[application]`, `[infrastructure]` o `[shared]`.
  - Las que solo crean ayudas de prueba llevan `[testing]`; las de documentación, `[documentación]`.
  - Una tarea lleva dos capas cuando un puerto y su implementación tienen que entrar en el mismo commit para que compile.
  - Las de la tienda llevan `[shop]` y las del panel `[admin]`.
  - `domain` no importa frameworks y `application` solo `@nestjs/common` (lo revisa el lint).
  - `accounts` no importa nada interno de `identity` (salvo `@Roles`), de `customers` ni de `orders`, con una excepción: `services/api/src/accounts/infrastructure/orders/orders-phone-links.adapter.ts` importa `LinkWebOrdersByPhoneUseCase`, que exporta `OrdersModule` (D5). `orders` no importa nada de `accounts`. Los dos usan `services/api/src/shared/infrastructure/auth/customer-session.ts`.
- **Qué corre el hook.** `.husky/pre-commit` corre `pnpm verify:projects`, `pnpm exec lint-staged` (secretlint sobre los archivos en staging), `pnpm lint:all`, `pnpm test:all` (solo pruebas unitarias) y `pnpm build:all`. No corre las e2e de la API ni Playwright: la tarea que las nombra en «Verifica» las corre a mano, con la base levantada (`pnpm docker:up`).
- **El cierre de cada tarea**, en este orden, desde la raíz:
  1. `pnpm --dir <proyecto> format`.
  2. En `services/api`, `pnpm --dir services/api exec tsc --noEmit -p tsconfig.json` sin errores (compila también las pruebas).
  3. Un commit en español que incluye la casilla marcada `[x]`. El prefijo sale de la etiqueta: `[testing]` da `test(<contexto>)`, `[documentación]` da `docs:`, `[shop]` da `feat(shop):`, `[admin]` da `feat(admin):` y el resto `feat(<contexto>):`, donde el contexto es la carpeta de `services/api/src/` que la tarea toca primero (4.1 usa `refactor(identity):`). Sin `Co-Authored-By`, sin enlaces de sesión y nunca con `--no-verify`.

  En «Verifica», «el cierre» nombra estos pasos.
- **Comandos.** Corren en `sh` (Git Bash en Windows), desde la raíz.
  - Una e2e de la API: `pnpm --dir services/api test:e2e <archivo>`, sin `--`.
  - Una prueba unitaria: `pnpm --dir <proyecto> test <archivo>`.
  - Las e2e de la API van en serie, nunca dos a la vez (una sola base `clic_moda_test`).
- **Pruebas de la API.**
  - `useTestDatabase` deja `ORDER_SETTLE_WAIT_MS=0` y la prueba avanza con `drainAll`.
  - `startApp({ env })` sustituye la configuración; `startApp({ overrides: [{ token: CLOCK, useValue: clock }] })` pone un `FakeClock`.
  - Todas las peticiones de supertest salen de la misma IP: una e2e que registra o hace entrar más de 30 veces arranca con `CUSTOMER_AUTH_LIMIT: '1000'` y `CUSTOMER_LOGIN_LIMIT: '1000'`, salvo la de los límites.
  - Para mandar la cookie de clienta, las e2e usan `signUpCustomer(app, input)` de `services/api/test/support/accounts.ts` (tarea 7.1), que devuelve la cuenta y la cabecera `cookie`.
- **Pruebas de la tienda.** Las pruebas de páginas usan el contenedor con `locals: testLocals(…)`, leen las cookies con `setCookies(response)` y responden a la API con `stubApi` (ampliado en 10.2). Lo que depende del servidor construido (cookies con sus atributos detrás del proxy, `volver` externo, el middleware) va en `check:proxy` (11.12).
- **Funciones de 25 líneas.** El lint impone 25 líneas por función, sin líneas en blanco ni comentarios, también en pruebas. Un `describe` largo se parte en funciones `xxxCases(make)`.
- **Contratos.** En cada contrato contra Postgres van primero los casos que siembran y leen. Ningún valor sembrado en un contrato compartido puede ser uno que el esquema rechaza (uuid válidos, correos válidos, teléfonos E.164, SKU y `slug` válidos).
- **UI.** Antes de escribir HTML, CSS o JavaScript de cliente, la tarea usa la skill `modern-web-guidance`; sigue `.ux/config.yaml` y `.ux/standard/` y usa solo los tokens de `.ux/standard/tokens.json`. Las tareas de páginas no corren `ux-check`: lo corren una vez, sobre todos los archivos visuales del change, 11.13 en la tienda y 12.2 en el panel.
- **Si el texto de una tarea choca con el código o con `design.md`**, se para con el árbol limpio y se informa; no se decide por cuenta propia.

### Orden de los grupos

Las tareas van en el orden de su número. Solo pueden ir a la vez, en otro árbol (`git worktree add`, con `pnpm install:all`), tareas que no corren e2e de la API, no dependen una de otra y no tocan los mismos archivos: la cadena 10.1 a 10.4 de la tienda puede ir en paralelo con los grupos 2 a 9, y 12.1 con cualquier tarea de la API. El resto, en serie. Al juntar los árboles se conservan las casillas marcadas de los dos.

## 1. Esquema y configuración

- [x] 1.1 [shared] Variables de cuentas.
  - Archivos: modifica `services/api/src/shared/infrastructure/config/env.schema.ts`, `services/api/src/shared/infrastructure/config/env.schema.spec.ts`, `services/api/test/config.e2e-spec.ts` y `services/api/.env.example`.
  - Hace (D15): las seis variables de la tabla con su valor por defecto, su rango y un comentario de una línea cada una. Un valor vacío de `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` o `GOOGLE_ISSUER` se convierte en `undefined` antes de validar (`z.preprocess`). El `superRefine` existente suma tres reglas: las dos credenciales juntas (el error nombra las dos); con `NODE_ENV=production`, `SHOP_PUBLIC_URL` presente; y con `NODE_ENV=production`, `GOOGLE_ISSUER` ausente o `https://accounts.google.com`. `SHOP_PUBLIC_URL` toma `http://localhost:10012` solo fuera de producción. En `.env.example`, las variables sin valor en las de Google y un comentario con la dirección de regreso de D15.
  - Pruebas: CA «Defaults», CA «Only one Google credential», CA «Empty issuer», CA «Production without the shop URL» y CA «Production with another issuer»; cada límite en `0`, en el máximo más 1 y en `diez` impide arrancar; `SHOP_PUBLIC_URL` `tienda` y `GOOGLE_ISSUER` `x` impiden arrancar.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/config/env.schema.spec.ts`; 2) `pnpm --dir services/api test:e2e test/config.e2e-spec.ts`; 3) el cierre.
  - Depende de: ninguna.

- [x] 1.2 [infrastructure] Migración de cuentas.
  - Archivos: crea `services/api/src/shared/infrastructure/database/migrations/1795100000001-CreateCustomerAccounts.ts` y `services/api/test/accounts/accounts-migration.e2e-spec.ts`; modifica `docs/database.dbml` y `services/api/test/docs/dbml.e2e-spec.ts` (`TABLES` suma las seis tablas).
  - Hace (D1), con estos nombres:
    - `customer_accounts`: `id uuid PK`, `email varchar(254) NOT NULL` (`UQ_customer_accounts_email`), `email_verified_at timestamptz NULL`, `name varchar(80) NULL`, `phone varchar(16) NULL`, `phone_validated_at timestamptz NULL`, `phone_validated_by uuid NULL`, `password_hash text NULL`, `google_subject varchar(255) NULL` (`UQ_customer_accounts_google_subject`), `created_at` y `updated_at timestamptz NOT NULL`; `UQ_customer_accounts_validated_phone` único sobre `phone` `WHERE phone_validated_at IS NOT NULL`; `CK_customer_accounts_phone_validation`: `phone_validated_at` y `phone_validated_by` los dos nulos, o los dos con valor y `phone` con valor; `IDX_customer_accounts_phone` sobre `phone` y `IDX_customer_accounts_created` sobre `created_at`.
    - `customer_sessions` y `customer_oidc_logins`: una columna por campo de `SessionRecord` y de `OidcTransaction` (`services/api/node_modules/@nestjs/authentication/dist/interfaces/`), incluidos los `link_*`; lo opcional es nulo; sin clave foránea; índice por `user_id` en sesiones y por `expires_at` en las dos.
    - `customer_password_resets`: `id`, `token_hash char(64)` único, `account_id` (`ON DELETE CASCADE`), `created_by uuid NOT NULL` sin clave foránea, `expires_at`, `used_at NULL`, `created_at`.
    - `customer_wishlist_items`: `(account_id, product_id)` como clave, las dos en cascada, y `created_at`. `customer_carts`: `account_id` como clave, en cascada, `lines jsonb NOT NULL`, `updated_at`.
    - `orders.account_id uuid NULL`, `FK_orders_account` `ON DELETE SET NULL` e `IDX_orders_account_created` sobre `(account_id, created_at DESC)`.
    - `down` borra todo en orden inverso.
  - Pruebas: la e2e del dbml compara las seis tablas y `orders`. La e2e de la migración corre `down` y después `up` sobre la base de prueba, y comprueba que las tablas desaparecen y vuelven, y que el `CHECK` rechaza una validación sin número.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/docs/dbml.e2e-spec.ts test/accounts/accounts-migration.e2e-spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [x] 1.3 [shared] Throttlers de cuentas.
  - Archivos: modifica `services/api/src/shared/infrastructure/http/throttling.module.ts` y `services/api/src/shared/infrastructure/http/throttling.spec.ts`.
  - Hace (D12): constantes `CUSTOMER_AUTH_THROTTLER_NAME` (`customer-auth`), `CUSTOMER_LOGIN_THROTTLER_NAME` (`customer-login`) y `WEB_ORDER_ACCOUNT_THROTTLER_NAME` (`web-order-account`), y los tres throttlers en `throttlerOptions(config)` con sus variables. Ningún guard los usa todavía.
  - Pruebas: `throttlerOptions` devuelve ocho throttlers; los tres nuevos con los valores por defecto y con valores de la configuración.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/http/throttling.spec.ts`; 2) el cierre.
  - Depende de: 1.1.

## 2. Dominio y persistencia de `accounts`

- [x] 2.1 [domain] Objetos de valor y errores de cuentas.
  - Archivos: crea `services/api/src/accounts/domain/value-objects/account-email.vo.ts`, `account-name.vo.ts`, `account-phone.vo.ts`, `plain-password.vo.ts`, `services/api/src/accounts/domain/value-objects/value-objects.spec.ts` y `services/api/src/accounts/domain/errors/account.errors.ts`.
  - Hace (D2, D3, D9): cada objeto lanza `FieldValidationError` con su campo. `AccountEmail` exporta también `normalizeEmail(raw)`. Los errores, con la clase base y el código de la tabla de D9: `EmailTakenError`, `InvalidCredentialsError`, `AccountNotFoundError`, `AccountWithoutPhoneError`, `PhoneAlreadyValidatedError(email)` (el correo va en el mensaje), `ResetLinkInvalidError` y `ProductNotPublishedError`.
  - Pruebas:
    - `AccountEmail`: ` Ana@Correo.BO ` da `ana@correo.bo` (la normalización de CA «Email written with capitals and spaces»); `ana-correo`, `a b@c.d` y 255 caracteres fallan en `email`.
    - `AccountName`: «  Ana  » da «Ana»; vacío, solo espacios y 81 caracteres fallan.
    - `AccountPhone`: `+59171234567` vale y `71234567` falla en `phone`.
    - `PlainPassword`: 7 y 129 caracteres fallan; 8 y 128 valen; no se recorta.
    - Cada error tiene la clase base y el código de D9.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/domain/`; 2) el cierre.
  - Depende de: ninguna.

- [x] 2.2 [domain] `CustomerAccount`, `CustomerAccountsRepository`, su fake y su contrato.
  - Archivos: crea `services/api/src/accounts/domain/entities/customer-account.entity.ts`, `customer-account.entity.spec.ts`, `services/api/src/accounts/domain/customer-accounts.repository.port.ts`, `services/api/src/accounts/testing/in-memory-customer-accounts.ts`, `services/api/src/accounts/testing/customer-accounts.contract.ts` y `services/api/src/accounts/testing/in-memory-customer-accounts.spec.ts`.
  - Hace (D1 a D5, D16): la entidad (`profileComplete`, `hasPassword`, `hasGoogle`, `emailVerified`) y el puerto con su token y estos métodos:
    - `create({ email, passwordHash, now })` (correo ocupado: `EmailTakenError`) y `createFromGoogle({ email, name, subject, now })` (correo o identificador ocupado: `EmailTakenError`);
    - `findById`, `findByEmail`, `findByGoogleSubject`;
    - `attachGoogle(id, subject)` y `takeOverForGoogle(id, subject, now)`, que en una transacción suma el Google, marca el correo, quita contraseña, WhatsApp y validación, borra las sesiones de la cuenta en `customer_sessions` y sus enlaces sin usar;
    - `updateProfile(id, { name?, phone? }, now)`: si el número cambia, quita la validación y borra los enlaces sin usar;
    - `setPasswordHash(id, hash)`;
    - `validatePhone(id, { by, now })`: devuelve la cuenta; otra cuenta con el número validado lanza `PhoneAlreadyValidatedError` con su correo;
    - `search(q, limit)` (correo normalizado o número exacto) y `countCreatedSince(from)`;
    - `delete(id)`: devuelve si borró.

    El fake aplica las mismas reglas y lleva sesiones y enlaces de mentira para que el contrato los cuente. `make()` devuelve `{ repo, seedSession(id), seedReset(id), sessionCount(id), unusedResetCount(id) }`.
  - Pruebas: la entidad (`profileComplete` falso sin nombre o sin número). El contrato, en `seedCases`, `googleCases`, `profileCases` y `staffCases`:
    - primero, «crea y lee por id y por correo», y las dos lecturas traen el hash sembrado;
    - correo ocupado; `findByGoogleSubject`; `attachGoogle` conserva hash y número;
    - `takeOverForGoogle` (CA «Someone registered her email first» del lado del repositorio): sin hash, sin número, correo verificado, 0 sesiones y 0 enlaces sin usar;
    - cambiar el número quita la validación y los enlaces; CA «Same WhatsApp in two accounts»;
    - `validatePhone` con el número validado en otra cuenta lanza el error con su correo; validar dos veces la misma cuenta no lanza;
    - `search` por correo con mayúsculas y por número con dos cuentas; `countCreatedSince`; `delete` dos veces da `true` y `false`.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/`; 2) el cierre.
  - Depende de: 2.1.

- [x] 2.3 [infrastructure] `TypeOrmCustomerAccountsRepository`.
  - Archivos: crea `services/api/src/accounts/infrastructure/persistence/customer-account.orm-entity.ts`, `typeorm-customer-accounts.repository.ts` y `services/api/test/accounts/typeorm-customer-accounts.repository.e2e-spec.ts`.
  - Hace (D1 a D5): el repositorio. La violación de `UQ_customer_accounts_email` o de `UQ_customer_accounts_google_subject` se traduce a `EmailTakenError`, y la de `UQ_customer_accounts_validated_phone` a `PhoneAlreadyValidatedError` con el correo de la otra cuenta (una lectura después del error). `takeOverForGoogle`, `updateProfile` con número nuevo y `delete` van en una transacción; `delete` borra antes las filas de `customer_sessions` de la cuenta.
  - Pruebas: el contrato de 2.2 contra Postgres, con `make` que vacía las tablas de cuentas; además CA «Two sign-ups at once» (dos `create` simultáneos con `Promise.all`: uno resuelve y el otro lanza `EmailTakenError`) y dos `validatePhone` simultáneos del mismo número en dos cuentas (uno resuelve y el otro lanza `PhoneAlreadyValidatedError`).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/typeorm-customer-accounts.repository.e2e-spec.ts`; 2) el cierre.
  - Depende de: 1.2 y 2.2.

- [x] 2.4 [domain] [infrastructure] Carrito guardado: entidad, puerto y repositorio.
  - Archivos: crea `services/api/src/accounts/domain/entities/saved-cart.entity.ts`, `saved-cart.entity.spec.ts`, `services/api/src/accounts/domain/saved-carts.repository.port.ts`, `services/api/src/accounts/testing/in-memory-saved-carts.ts`, `services/api/src/accounts/testing/saved-carts.contract.ts`, `services/api/src/accounts/testing/in-memory-saved-carts.spec.ts`, `services/api/src/accounts/infrastructure/persistence/customer-cart.orm-entity.ts`, `typeorm-saved-carts.repository.ts` y `services/api/test/accounts/typeorm-saved-carts.repository.e2e-spec.ts`.
  - Hace (D14): la entidad con `CartLine`, que junta los errores en un `FieldValidationError` con `lines[i].slug`, `lines[i].sku`, `lines[i].units` y `lines`; el puerto con `get` y `put`; el repositorio con `INSERT … ON CONFLICT (account_id) DO UPDATE` y `lines` en `jsonb`.
  - Pruebas:
    - Entidad: SV «Zero units», SV «Repeated SKU», SV «Too many lines»; 50 líneas valen; `units` 51 falla; vacío vale.
    - Contrato, contra el fake y contra Postgres (siembra la cuenta con el repositorio de 2.3): primero «guarda y lee»; después SV «Empty at first», SV «Replace the cart» y SV «Empty the cart».
  - Verifica: 1) `pnpm --dir services/api test src/accounts/`; 2) `pnpm --dir services/api test:e2e test/accounts/typeorm-saved-carts.repository.e2e-spec.ts`; 3) el cierre.
  - Depende de: 2.3.

- [x] 2.5 [domain] [infrastructure] Lista de deseos: puerto y repositorio.
  - Archivos: crea `services/api/src/accounts/domain/wishlist.repository.port.ts`, `services/api/src/accounts/testing/in-memory-wishlist.ts`, `services/api/src/accounts/testing/wishlist.contract.ts`, `services/api/src/accounts/testing/in-memory-wishlist.spec.ts`, `services/api/src/accounts/infrastructure/persistence/wishlist-item.orm-entity.ts`, `typeorm-wishlist.repository.ts` y `services/api/test/accounts/typeorm-wishlist.repository.e2e-spec.ts`.
  - Hace (D13): `add(accountId, productId, now)` da `'ADDED' | 'ALREADY'` con `INSERT … ON CONFLICT DO NOTHING`, sin bloqueo; también `remove`, `has`, `count` y `list`. `make()` devuelve `{ repo, seedAccount(), seedProduct() }` con ids uuid. En Postgres, `seedAccount` usa el repositorio de 2.3 y `seedProduct` llama a `insertVariant(db, info)` de `services/api/test/inventory/inventory-sql.ts` con un `slug` único y lee el id con `SELECT id FROM products WHERE slug = $1`.
  - Pruebas, contra el fake y contra Postgres: primero «guarda y lista»; después guardar dos veces da `ALREADY`; `remove` de uno que no está no falla; `list` del último guardado al primero; `has`; `count`.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/`; 2) `pnpm --dir services/api test:e2e test/accounts/typeorm-wishlist.repository.e2e-spec.ts`; 3) el cierre.
  - Depende de: 2.3.

- [x] 2.6 [domain] [infrastructure] Enlaces de contraseña: puerto y repositorio.
  - Archivos: crea `services/api/src/accounts/domain/password-resets.repository.port.ts`, `services/api/src/accounts/testing/in-memory-password-resets.ts`, `services/api/src/accounts/testing/password-resets.contract.ts`, `services/api/src/accounts/testing/in-memory-password-resets.spec.ts`, `services/api/src/accounts/infrastructure/persistence/password-reset.orm-entity.ts`, `typeorm-password-resets.repository.ts` y `services/api/test/accounts/typeorm-password-resets.repository.e2e-spec.ts`.
  - Hace (D10): `issue({ accountId, tokenHash, createdBy, expiresAt, now })`, que en una transacción borra los sin usar de la cuenta y los vencidos hace más de 30 días e inserta; y `consume({ tokenHash, passwordHash, now })`, que devuelve `accountId | null` y en una transacción marca el enlace usado con `UPDATE … WHERE used_at IS NULL AND expires_at > now RETURNING`, pone el hash y borra las sesiones de la cuenta. `make()` devuelve `{ repo, seedAccount({ withGoogle }), seedSession(accountId), passwordHashOf, googleSubjectOf, sessionCount }`.
  - Pruebas, contra el fake y contra Postgres:
    - primero, «emite y consume»: devuelve la cuenta, pone el hash, deja 0 sesiones y conserva el Google;
    - un hash desconocido da `null` sin cambios; consumir dos veces da `null` la segunda; uno vencido da `null`;
    - PR «A new link voids the previous one».
    - Solo contra Postgres: PR «Two uses at once» (dos `consume` simultáneos: uno devuelve la cuenta, el otro `null`, y el hash final es el del ganador) y PR «What the table holds».
  - Verifica: 1) `pnpm --dir services/api test src/accounts/`; 2) `pnpm --dir services/api test:e2e test/accounts/typeorm-password-resets.repository.e2e-spec.ts`; 3) el cierre.
  - Depende de: 2.3.

## 3. Puertos de servicio de `accounts`

- [x] 3.1 [application] [infrastructure] Contraseñas y tokens.
  - Archivos: crea `services/api/src/accounts/application/ports/customer-password-hasher.port.ts`, `services/api/src/accounts/application/ports/reset-tokens.port.ts`, `services/api/src/accounts/infrastructure/external/package-customer-password-hasher.ts`, `services/api/src/accounts/infrastructure/external/random-reset-tokens.ts`, `services/api/src/accounts/testing/fake-password-hasher.ts`, `services/api/src/accounts/testing/fake-reset-tokens.ts`, `services/api/src/accounts/testing/password-hasher.contract.ts`, `services/api/src/accounts/testing/reset-tokens.contract.ts` y `services/api/src/accounts/testing/service-ports.spec.ts`.
  - Hace (D2, D10): `hash(plain)` y `verify(plain, hash | null)`; el adaptador envuelve `PasswordHasher` del paquete con `logN` de `AUTH_SCRYPT_LOG_N` y pasa `undefined` cuando no hay hash. `generate()` da `{ token, hash }` y `hash(token)` da el SHA-256 en hexadecimal; el adaptador usa `randomBytes(32)` en base64url.
  - Pruebas: los dos contratos contra el fake y contra el adaptador (con `logN` bajo): verificar la correcta da `true`, una errada `false` y `null` `false`; dos hashes de la misma contraseña son distintos; `hash(generate().token)` es igual al `hash` generado; dos tokens seguidos son distintos. Solo contra el adaptador: el token tiene 43 caracteres base64url y el hash 64 hexadecimales.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/testing/service-ports.spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [x] 3.2 [infrastructure] Almacenes `sessions` y `oidcStates` de clientas.
  - Archivos: crea `services/api/src/accounts/infrastructure/persistence/customer-session.orm-entity.ts`, `customer-oidc-login.orm-entity.ts`, `typeorm-customer-session.store.ts`, `typeorm-customer-oidc-state.store.ts` y `services/api/test/accounts/customer-auth-stores.e2e-spec.ts`.
  - Hace (D1): implementan `SessionStore` y `OidcStateStore` según los comentarios de cada método en `services/api/node_modules/@nestjs/authentication/dist/interfaces/`.
    - Los campos opcionales vuelven ausentes, nunca `null`.
    - `createSession` borra antes las sesiones vencidas; `deleteSession` devuelve si borró.
    - `consumeOidcState` es un `DELETE … RETURNING` atómico.
    - `saveOidcState` borra los vencidos y conserva como máximo `MAX_PENDING_GOOGLE_LOGINS` (500, exportada del archivo del almacén), global y no por proveedor.
  - Pruebas: `authenticationStoreContract(create, { contracts: ['sessions', 'oidcStates'], concurrent: true, maxPending: MAX_PENDING_GOOGLE_LOGINS })` de `@nestjs/authentication/testing` devuelve casos `{ name, run }`; la e2e los recorre con `for (const c of cases) it(c.name, () => c.run())`. `create` vacía las dos tablas.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/customer-auth-stores.e2e-spec.ts`; 2) el cierre.
  - Depende de: 1.2.

- [x] 3.3 [application] `CustomerSessionsPort`, su fake y su contrato.
  - Archivos: crea `services/api/src/accounts/application/ports/customer-sessions.port.ts`, `services/api/src/accounts/testing/fake-customer-sessions.ts`, `services/api/src/accounts/testing/customer-sessions.contract.ts` y `services/api/src/accounts/testing/fake-customer-sessions.spec.ts`.
  - Hace (D7): `open(accountId)`, `rotateCurrent()` (devuelve el id de la sesión nueva o `null`), `closeCurrent()`, `closeOthers(accountId, exceptSessionId)` y `closeAll(accountId)`. El fake lleva la sesión actual del «navegador». `make()` devuelve el puerto y `liveSessions(accountId)`.
  - Pruebas: el contrato corre solo contra el fake (Anexo C). Primero «abre y cuenta»; después `rotateCurrent` da un id nuevo y la sesión vieja ya no está; `closeOthers` con ese id deja solo esa; `closeAll` deja 0; `rotateCurrent` sin sesión da `null`.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/testing/fake-customer-sessions.spec.ts`; 2) el cierre.
  - Depende de: ninguna.

## 4. Configuración raíz y sesión de clienta

- [x] 4.1 [infrastructure] Módulo raíz del paquete.
  - Archivos: crea `services/api/src/authentication/authentication-root.module.ts`; modifica `services/api/src/identity/identity.module.ts` (quita `AuthenticationModule.forRootAsync`), `services/api/src/identity/infrastructure/external/authentication.options.ts` (renombra la función a `buildStaffAuthenticationOptions`) y `services/api/src/app.module.ts`.
  - Hace (D6): el módulo raíz arma `forRootAsync` con `imports: [ClockModule]`, `inject: [ConfigService, CLOCK]` y las opciones del personal. Las de clientas se suman en 4.3. `identity` sigue registrando `refreshTokens`.
  - Pruebas: las e2e del personal siguen pasando sin cambios.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/identity/`; 2) el cierre.
  - Depende de: ninguna.

- [x] 4.2 [shared] Marca y proveedor base de la sesión de clienta.
  - Archivos: crea `services/api/src/shared/infrastructure/auth/customer-session.ts` y `services/api/src/shared/infrastructure/auth/customer-session.spec.ts`.
  - Hace (D8): `CustomerPrincipal`, `CUSTOMER_ROUTE`, `CustomerSessionProvider` (abstracta, con `@Inject(Reflector)` por propiedad) y `CustomerRoute`.
  - Pruebas, con una subclase de prueba y un `ExecutionContext` armado a mano:
    - sin la marca en el método ni en la clase, `authenticate` devuelve `null` y no llama a `super`;
    - con la marca en la clase, sí llama;
    - `CustomerRoute({ optional: true })` deja en los metadatos `optional: true`, `public: false` y `providers` con `CustomerSessionProvider`.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/auth/customer-session.spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [x] 4.3 [infrastructure] `AccountsModule` con sesión de clienta.
  - Archivos: crea `services/api/src/accounts/accounts.module.ts`, `services/api/src/accounts/infrastructure/external/customer-authentication.options.ts`, `customer-authentication.options.spec.ts` y `services/api/src/accounts/infrastructure/http/customer-session-auth.provider.ts`; modifica `services/api/src/authentication/authentication-root.module.ts` (junta las opciones) y `services/api/src/app.module.ts`.
  - Hace (D6, D7, D8):
    - `buildCustomerAuthenticationOptions(settings, clock)` devuelve solo el bloque `session`; el bloque `oidc` llega en 7.4 con su resolvedor.
    - El módulo enlaza los repositorios de 2.3 a 2.6 y los puertos de 3.1, registra los almacenes de 3.2 con `registerSource({ sessions, oidcStates })` y provee `CustomerSessionAuth` (`order: 1`).
  - Pruebas:
    - Las opciones: `cookieName` `clic_customer_sid`, `secure: false`, `sameSite` `lax`, `path` `/`, `absoluteTtl` e `idleTtl` `'30d'`, y `session.now()` devuelve la hora del reloj recibido (un `FakeClock` adelantado cambia el valor).
    - La app arranca con `allowInMemoryStorage: false` (las e2e de `identity` siguen pasando).
  - Verifica: 1) `pnpm --dir services/api test src/accounts/infrastructure/external/`; 2) `pnpm --dir services/api test:e2e test/identity/auth-login.e2e-spec.ts test/health.e2e-spec.ts`; 3) el cierre.
  - Depende de: 2.4, 2.5, 2.6, 3.1, 3.2, 4.1 y 4.2.

- [x] 4.4 [infrastructure] `PackageCustomerSessions`.
  - Archivos: crea `services/api/src/accounts/infrastructure/external/package-customer-sessions.ts` y `services/api/test/accounts/package-customer-sessions.e2e-spec.ts`; modifica `services/api/src/accounts/accounts.module.ts`.
  - Hace (D7): el adaptador del puerto de 3.3 sobre `SignInService` (`signIn`, `rotateSession` y `signOut`) y `SessionService.revokeAll` con `except`.
  - Pruebas (e2e con `startApp`, llamando al adaptador desde la prueba): `open(accountId)` deja 1 sesión vigente en `customer_sessions`; con dos abiertas, `closeOthers(accountId, id)` deja solo esa y `closeAll(accountId)` deja 0; fuera de un handler, `rotateCurrent()` da `null` y `closeCurrent()` no lanza. La cookie, la rotación y el cierre dentro de una petición se prueban en 7.1 y 7.2.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/package-customer-sessions.e2e-spec.ts`; 2) el cierre.
  - Depende de: 3.3 y 4.3.

## 5. Casos de uso de `accounts`

- [x] 5.1 [application] Registrarse y entrar.
  - Archivos: crea `services/api/src/accounts/application/dtos/account.dtos.ts`, `services/api/src/accounts/application/use-cases/sign-up-customer.use-case.ts`, `sign-in-customer.use-case.ts` y `services/api/src/accounts/application/use-cases/sign-in.use-cases.spec.ts`.
  - Hace (D2, D9): los dos casos de uso, que devuelven `AccountResult` (las claves de la cuenta de clienta de D9). El registro valida correo y contraseña juntos, y traduce `EmailTakenError` a `FieldValidationError` en `email` con el mensaje de D2. Ninguno abre la sesión: eso lo hace el controlador.
  - Pruebas (con fakes):
    - registro: CA «New account» (sin la contraseña en el resultado), CA «Email written with capitals and spaces», CA «Email already has an account» y CA «Not an email and short password»;
    - entrada: CA «Right password», CA «Unknown email and wrong password look the same» (el hasher se llama también sin cuenta, con `null`) y CA «Google account without a password».
  - Verifica: 1) `pnpm --dir services/api test src/accounts/application/use-cases/sign-in.use-cases.spec.ts`; 2) el cierre.
  - Depende de: 2.2 y 3.1.

- [x] 5.2 [application] Perfil, contraseña y salir.
  - Archivos: crea `services/api/src/accounts/application/use-cases/get-account.use-case.ts`, `update-profile.use-case.ts`, `change-password.use-case.ts`, `sign-out-customer.use-case.ts` y `services/api/src/accounts/application/use-cases/account.use-cases.spec.ts`.
  - Hace (D3, D7): los cuatro casos de uso. `ChangePasswordUseCase` verifica la actual, guarda el hash, llama a `rotateCurrent` y después a `closeOthers` con el id que devolvió.
  - Pruebas (con fakes): CA «Complete the profile», CA «Invalid profile data», CA «Change a validated WhatsApp» (del lado del caso de uso: el número queda sin validar), CA «Change with the current password», CA «Wrong current password», CA «Account without a password»; salir llama a `closeCurrent`.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/application/use-cases/account.use-cases.spec.ts`; 2) el cierre.
  - Depende de: 3.3 y 5.1.

- [x] 5.3 [application] Entrar con Google.
  - Archivos: crea `services/api/src/accounts/application/use-cases/sign-in-with-google.use-case.ts` y `services/api/src/accounts/application/use-cases/google.use-cases.spec.ts`.
  - Hace (D4): `SignInWithGoogleUseCase({ subject, email, name })` devuelve la cuenta o `null` en el orden de D4. Si `createFromGoogle` lanza `EmailTakenError`, relee por identificador y por correo una vez.
  - Pruebas (con fakes): CA «First sign-in with Google» (nombre recortado a 80; vacío da `null`), CA «Returning with Google», CA «Google for a verified email», CA «Someone registered her email first», otro identificador para el mismo correo da `null`, y la carrera de dos primeras entradas (un fake que lanza `EmailTakenError` la primera vez).
  - Verifica: 1) `pnpm --dir services/api test src/accounts/application/use-cases/google.use-cases.spec.ts`; 2) el cierre.
  - Depende de: 2.2.

- [x] 5.4 [application] Enlace de contraseña.
  - Archivos: crea `services/api/src/accounts/application/ports/accounts-settings.ts`, `services/api/src/accounts/application/use-cases/create-reset-link.use-case.ts`, `use-reset-link.use-case.ts` y `services/api/src/accounts/application/use-cases/reset.use-cases.spec.ts`.
  - Hace (D10): `ACCOUNTS_SETTINGS` (token) con `AccountsSettings { shopPublicUrl: string }`; los dos casos de uso reciben `CLOCK` (de `shared`), `ACCOUNTS_SETTINGS` y los puertos por sus tokens. `CreateResetLinkUseCase({ accountId, createdBy })`; `UseResetLinkUseCase({ token, password })`.
  - Pruebas (con fakes y `FakeClock`): PR «Link created» (dirección, vencimiento, correo, nombre y teléfono), PR «Account without WhatsApp for the link», PR «Unknown account», PR «Link used», PR «Google account gets a password», PR «Link already used» y PR «Short password keeps the link».
  - Verifica: 1) `pnpm --dir services/api test src/accounts/application/use-cases/reset.use-cases.spec.ts`; 2) el cierre.
  - Depende de: 2.6 y 3.1.

- [x] 5.5 [application] Carrito guardado.
  - Archivos: crea `services/api/src/accounts/application/use-cases/get-saved-cart.use-case.ts`, `replace-saved-cart.use-case.ts` y `services/api/src/accounts/application/use-cases/saved-cart.use-cases.spec.ts`.
  - Hace (D14): leer y reemplazar.
  - Pruebas: SV «Empty at first», SV «Replace the cart», SV «Empty the cart» y SV «Zero units» (no se guarda).
  - Verifica: 1) `pnpm --dir services/api test src/accounts/application/use-cases/saved-cart.use-cases.spec.ts`; 2) el cierre.
  - Depende de: 2.4.

- [x] 5.6 [application] `WishlistProductsPort`, su fake y su contrato.
  - Archivos: crea `services/api/src/accounts/application/ports/wishlist-products.port.ts`, `services/api/src/accounts/testing/fake-wishlist-products.ts`, `services/api/src/accounts/testing/wishlist-products.contract.ts` y `services/api/src/accounts/testing/fake-wishlist-products.spec.ts`.
  - Hace (D13): `publishedIdBySlug(slug)` y `cards(ids)`. `make()` devuelve `{ port, seedProduct({ slug, published }), setPublished(id, value) }`; `seedProduct` da el id.
  - Pruebas: primero «siembra y resuelve un publicado»; después un despublicado y un `slug` que no existe dan `null`; `cards` no trae los despublicados y trae `slug` en cada tarjeta; lista vacía da mapa vacío.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/testing/fake-wishlist-products.spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [x] 5.7 [application] Casos de uso de la lista de deseos.
  - Archivos: crea `services/api/src/accounts/application/use-cases/save-to-wishlist.use-case.ts`, `remove-from-wishlist.use-case.ts`, `is-saved.use-case.ts`, `list-wishlist.use-case.ts` y `services/api/src/accounts/application/use-cases/wishlist.use-cases.spec.ts`.
  - Hace (D13): los cuatro casos de uso, con el tope de 100 publicados.
  - Pruebas (con fakes): WL «Save a product», WL «Save twice», WL «Unpublished product», WL «Full list», WL «Full list with an unpublished product», WL «Remove twice», WL «Saved product», WL «Not saved or unknown», WL «Newest first» y WL «Product unpublished after saving»; `cards` se llama una vez por lista.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/application/use-cases/wishlist.use-cases.spec.ts`; 2) el cierre.
  - Depende de: 2.5 y 5.6.

- [x] 5.8 [application] Casos de uso del equipo.
  - Archivos: crea `services/api/src/accounts/application/ports/phone-orders.port.ts`, `services/api/src/accounts/testing/fake-phone-orders.ts`, `services/api/src/accounts/application/use-cases/search-accounts.use-case.ts`, `validate-whatsapp.use-case.ts`, `delete-account.use-case.ts` y `services/api/src/accounts/application/use-cases/staff.use-cases.spec.ts`.
  - Hace (D5, D16, D20): `PhoneOrdersPort.linkWebOrders(accountId, phone)` da cuántos enlazó. `SearchAccountsUseCase({ q })` normaliza `q` como correo si tiene `@` y lo deja tal cual si no; devuelve hasta 20 cuentas y `newAccounts: { today, last7Days }`, con el inicio del día en `America/La_Paz` desde `CLOCK`. `ValidateWhatsAppUseCase({ accountId, by })` valida y después enlaza; devuelve la cuenta y `linkedOrders`. `DeleteAccountUseCase({ accountId })`.
  - Pruebas (con fakes y `FakeClock`): CA «Search by email», CA «Search by WhatsApp with two accounts», CA «Account volume», CA «Validate a WhatsApp», CA «Number validated in another account» (el puerto de pedidos no se llama), CA «Account without WhatsApp», CA «Delete an account» (del lado del caso de uso) y una cuenta que no existe da `AccountNotFoundError` al validar y al borrar.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/application/use-cases/staff.use-cases.spec.ts`; 2) el cierre.
  - Depende de: 2.2.

## 6. Lecturas públicas de `catalog` para la lista

- [x] 6.1 [testing] Fake y contrato de `PublicCatalogReader`.
  - Archivos: crea `services/api/src/catalog/testing/in-memory-public-catalog.reader.ts`, `services/api/src/catalog/testing/public-catalog-reader.contract.ts`, `services/api/src/catalog/testing/in-memory-public-catalog.reader.spec.ts` y `services/api/test/catalog/sql-public-catalog.reader.e2e-spec.ts`.
  - Hace (Anexo C): el fake implementa `list`, `findBySlug`, `filters` y `slugs` con productos sembrados. El contrato tiene `make()` que devuelve `{ reader, seed({ slug, active, categoryActive, variants }) }`; en Postgres, `seed` usa `insertVariant` de `services/api/test/inventory/inventory-sql.ts` y activa o desactiva con SQL.
  - Pruebas: primero «siembra y encuentra por `slug`»; después un producto inactivo, uno de categoría inactiva y uno sin variantes activas no salen en `findBySlug` ni en `list`; `slugs` trae solo los publicados.
  - Verifica: 1) `pnpm --dir services/api test src/catalog/testing/`; 2) `pnpm --dir services/api test:e2e test/catalog/sql-public-catalog.reader.e2e-spec.ts`; 3) el cierre.
  - Depende de: ninguna.

- [x] 6.2 [domain] [infrastructure] `PublishedProduct.id` y `listByIds`.
  - Archivos: modifica `services/api/src/catalog/domain/public-catalog.reader.port.ts`, `services/api/src/catalog/infrastructure/persistence/published.sql.ts`, `services/api/src/catalog/infrastructure/persistence/sql-public-catalog.reader.ts`, `services/api/src/catalog/testing/in-memory-public-catalog.reader.ts`, `services/api/src/catalog/testing/public-catalog-reader.contract.ts` y `services/api/src/catalog/application/use-cases/public-catalog.use-cases.spec.ts` (`StubReader` suma `listByIds`).
  - Hace (D13): `PublishedProduct` suma `id`; `listByIds(ids)` devuelve los publicados de esos ids con la regla de `findBySlug`, en una consulta con `= ANY`.
  - Pruebas: casos nuevos del contrato: `findBySlug` trae el `id` sembrado; `listByIds` trae los publicados y omite un inactivo y un id que no existe; lista vacía da vacío.
  - Verifica: 1) `pnpm --dir services/api test src/catalog/`; 2) `pnpm --dir services/api test:e2e test/catalog/sql-public-catalog.reader.e2e-spec.ts test/catalog/public-catalog.e2e-spec.ts`; 3) el cierre.
  - Depende de: 6.1.

- [x] 6.3 [application] Casos de uso de `catalog` para la lista.
  - Archivos: crea `services/api/src/catalog/application/use-cases/find-published-product-id.use-case.ts`, `list-public-cards.use-case.ts` y `services/api/src/catalog/application/use-cases/wishlist-reads.use-cases.spec.ts`; modifica `services/api/src/catalog/catalog.module.ts` (los provee y exporta).
  - Hace (D13): `FindPublishedProductIdUseCase(slug)` devuelve `{ productId } | null` con `findBySlug`. `ListPublicCardsUseCase({ productIds })` devuelve `Map<id, PublicProductCardResult>` con `listByIds`, `resolvePhotos` y `toCard` de `services/api/src/catalog/application/support/to-public.ts`.
  - Pruebas: con el fake de 6.1, la tarjeta de `ListPublicCardsUseCase` es igual a la de `ListPublicCatalogUseCase` para el mismo producto; un id despublicado no está en el mapa.
  - Verifica: 1) `pnpm --dir services/api test src/catalog/`; 2) el cierre.
  - Depende de: 6.2.

- [x] 6.4 [infrastructure] `CatalogWishlistProducts`.
  - Archivos: crea `services/api/src/accounts/infrastructure/catalog/catalog-wishlist-products.adapter.ts` y `services/api/test/accounts/catalog-wishlist-products.e2e-spec.ts`; modifica `services/api/src/accounts/accounts.module.ts` (importa `CatalogModule`).
  - Hace (D13): el adaptador sobre los casos de uso de 6.3.
  - Pruebas: el contrato de 5.6 contra el adaptador, con productos sembrados como en 6.1. Además, WL «Card shape»: las claves de cada tarjeta son las de una tarjeta de `GET /public/catalog/products`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/catalog-wishlist-products.e2e-spec.ts`; 2) el cierre.
  - Depende de: 4.3, 5.6 y 6.3.

## 7. Rutas de clienta en `accounts`

- [x] 7.1 [infrastructure] Registrarse, entrar y salir.
  - Archivos: crea `services/api/src/accounts/infrastructure/http/customer-auth.controller.ts`, `customer-auth.schemas.ts`, `customer-auth-throttler.guard.ts`, `customer-login-throttler.guard.ts`, `services/api/test/support/accounts.ts` (`signUpCustomer`, `customerCookie`) y `services/api/test/accounts/customer-auth.e2e-spec.ts`; modifica `services/api/src/accounts/accounts.module.ts`.
  - Hace (D9, D12): `POST /customer/auth/signup` (201), `login` (200) y `logout` (204).
    - `signup` y `login` abren la sesión con `CustomerSessionsPort.open` y responden `Cache-Control: no-store`.
    - `CustomerAuthThrottlerGuard` cuenta `customer-auth` con la clave `customer-auth:<ip>`. `CustomerLoginThrottlerGuard` cuenta `customer-login` con `customer-login:<correo normalizado>` solo si el cuerpo trae un correo con forma válida; si no, no cuenta. Los dos sobrescriben `getTracker` y filtran por `throttler.name`, como `LoginThrottlerGuard`.
  - Pruebas:
    - CA «New account» (la respuesta trae `Set-Cookie` `clic_customer_sid` `HttpOnly`), CA «Email already has an account» y CA «Two sign-ups at once» (`Promise.all`: un 201 y un 422).
    - CA «Right password», CA «Unknown email and wrong password look the same» y CA «Sign out» (después de `logout`, `customer_sessions` ya no tiene la fila de esa cookie; que la cookie copiada deja de valer se prueba en 7.2).
    - CA «Eleventh attempt for one email», CA «Other emails are not affected», CA «Thirty-first attempt from one IP» y CA «Text that is not an email».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/customer-auth.e2e-spec.ts`; 2) el cierre.
  - Depende de: 1.3, 4.4, 5.1 y 5.2.

- [x] 7.2 [infrastructure] Perfil y contraseña.
  - Archivos: crea `services/api/src/accounts/infrastructure/http/customer-account.controller.ts`, `customer-account.schemas.ts` y `services/api/test/accounts/customer-account.e2e-spec.ts`; modifica `services/api/src/accounts/accounts.module.ts`.
  - Hace (D3, D7, D9): `GET` (200), `PATCH` (200) y `PUT password` (200) en `customer/me`, con `@CustomerRoute()` y `Cache-Control: no-store`. `PUT password` lleva `CustomerLoginThrottlerGuard` con la clave `customer-login:account:<id>`.
  - Pruebas: CA «Complete the profile», CA «Invalid profile data», CA «Same WhatsApp in two accounts», CA «Change with the current password» (dos sesiones; después del cambio, la cookie vieja de este navegador y la del otro dan 401 y la nueva no), CA «Wrong current password», CA «Account without a password», CA «Sign out» (la cookie copiada antes de salir da 401), CA «Expired session» (`FakeClock` adelantado 30 días y un minuto) y CA «Unknown cookie».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/customer-account.e2e-spec.ts`; 2) el cierre.
  - Depende de: 7.1.

- [x] 7.3 [testing] Emisor OIDC de prueba.
  - Archivos: crea `services/api/test/support/oidc-issuer.ts` y `services/api/test/support/oidc-issuer.e2e-spec.ts`.
  - Hace (D4): `startOidcIssuer()` en `127.0.0.1`, puerto libre. Responde `/.well-known/openid-configuration` (con `issuer` igual a su URL), `/jwks`, `/authorize` y `/token`.
    - `/authorize` redirige al `redirect_uri` con `code` y `state`, o con `error=access_denied` si la prueba lo pide.
    - `/token` firma un ID token RS256 con `iss`, `aud`, `sub`, `email`, `email_verified`, `name`, `nonce`, `iat` y `exp`.
    - `nextLogin({ sub, email, emailVerified, name })` y `cancelNext()` preparan la siguiente entrada; `close()` cierra el servidor.
  - Pruebas: la autoprueba pide el discovery, sigue `/authorize` con PKCE y canjea el código en `/token`; el ID token se verifica con la clave del JWKS y trae el correo preparado.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/support/oidc-issuer.e2e-spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [x] 7.4 [infrastructure] Google: opciones, resolvedor y rutas.
  - Archivos: crea `services/api/src/accounts/infrastructure/external/customer-oidc.resolver.ts`, `customer-oidc.resolver.spec.ts`, `services/api/src/accounts/infrastructure/http/customer-oidc.controller.ts`, `public-account-options.controller.ts` y `services/api/test/accounts/customer-google-off.e2e-spec.ts`; modifica `services/api/src/accounts/infrastructure/external/customer-authentication.options.ts`, `customer-authentication.options.spec.ts` y `services/api/src/accounts/accounts.module.ts`.
  - Hace (D4, D7, D9): el bloque `oidc` y el resolvedor entran juntos, porque el paquete no arranca con uno sin el otro.
    - `GET /customer/auth/:provider/login` responde `{ url }` y `GET /customer/auth/:provider/callback` responde `{ account }` después de `finish`; las dos con `@Public()` y `CustomerAuthThrottlerGuard`.
    - `GET /public/account-options` responde `{ google }`.
  - Pruebas:
    - las opciones: con las dos credenciales, `providers('google')` trae el emisor de `GOOGLE_ISSUER` o `https://accounts.google.com` si falta (CA «Empty issuer») y los ámbitos `openid email profile`; sin ellas, y con otro nombre, da `undefined`; `callbackUrl` es `<SHOP_PUBLIC_URL>/cuenta/:provider/regreso`; `oidc.now()` devuelve la hora del reloj;
    - el resolvedor, con un fake de 5.3: CA «Google email not verified» (devuelve `null` sin llamar al caso de uso); con el correo verificado devuelve `{ id }`;
    - CA «Google not configured» en la e2e corta.
  - Verifica: 1) `pnpm --dir services/api test src/accounts/infrastructure/external/`; 2) `pnpm --dir services/api test:e2e test/accounts/customer-google-off.e2e-spec.ts`; 3) el cierre.
  - Depende de: 5.3 y 7.1.

- [x] 7.5 [infrastructure] Google de punta a punta con el emisor de prueba.
  - Archivos: crea `services/api/test/accounts/customer-google.e2e-spec.ts`.
  - Pruebas, con `startApp({ env: { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_ISSUER: <emisor> } })`. La prueba sigue la `url` hasta el emisor y vuelve al callback con la cookie `oidc_tx`:
    - CA «First sign-in with Google», CA «Returning with Google», CA «Google for a verified email», CA «Someone registered her email first» (la cookie de la sesión anterior da 401) y CA «Google email not verified» (403);
    - CA «Customer cancels at Google», CA «Forged state», CA «Repeated return» y CA «Expired Google login» (`FakeClock` adelantado 11 minutos), todos 400;
    - CA «What is stored from Google» (consulta a `customer_accounts`).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/customer-google.e2e-spec.ts`; 2) el cierre.
  - Depende de: 7.3 y 7.4.

- [x] 7.6 [infrastructure] Enlace de contraseña: rutas.
  - Archivos: crea `services/api/src/accounts/infrastructure/http/customer-accounts-staff.controller.ts` y `services/api/test/accounts/customer-reset.e2e-spec.ts`; modifica `services/api/src/accounts/infrastructure/http/customer-auth.controller.ts` (`POST reset`) y `services/api/src/accounts/accounts.module.ts`.
  - Hace (D9, D10): `POST /customer-accounts/:id/reset-links` (201, `Cache-Control: no-store`) con `@Roles('GERENTE', 'ATENCION')` y `:id` validado como uuid (400 si no); `POST /customer/auth/reset` (204) con `@Public()` y `CustomerAuthThrottlerGuard`.
  - Pruebas: PR «Link created», PR «A new link voids the previous one», PR «Dispatch cannot create links», PR «Account without WhatsApp for the link», PR «Unknown account», PR «Link used» (entra con la nueva y la cookie vieja da 401), PR «Google account gets a password», PR «Link already used», PR «Short password keeps the link» y PR «Two uses at once» (`Promise.all`: un 204 y un 404).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/customer-reset.e2e-spec.ts`; 2) el cierre.
  - Depende de: 5.4 y 7.1.

- [x] 7.7 [infrastructure] Carrito guardado y lista de deseos: rutas.
  - Archivos: crea `services/api/src/accounts/infrastructure/http/customer-cart.controller.ts`, `customer-wishlist.controller.ts`, `customer-cart.schemas.ts` y `services/api/test/accounts/customer-cart-wishlist.e2e-spec.ts`; modifica `services/api/src/accounts/accounts.module.ts`.
  - Hace (D9, D13, D14): las rutas con `@CustomerRoute()`: `GET` (200) y `PUT` (200) `/customer/cart`; `GET /customer/wishlist` (200), `GET` (200), `PUT` (200) y `DELETE` (204) `/customer/wishlist/:slug`. El esquema del carrito descarta las claves extra.
  - Pruebas: SV «Replace the cart», SV «Too many lines», SV «Extra key», SV «Without a session», SV «Another account's cart», WL «Save a product», WL «Unpublished product», WL «Full list» (con 100 productos sembrados), WL «Remove twice», WL «Saved product», WL «Not saved or unknown» y WL «Product unpublished after saving».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/customer-cart-wishlist.e2e-spec.ts`; 2) el cierre.
  - Depende de: 5.5, 5.7, 6.4 y 7.1.

## 8. Pedidos de la cuenta (`orders`)

- [x] 8.1 [domain] [infrastructure] `OrderAccountLinksPort` y `SqlOrderAccountLinks`.
  - Archivos: crea `services/api/src/orders/domain/order-account-links.port.ts`, `services/api/src/orders/testing/fake-order-account-links.ts`, `services/api/src/orders/testing/order-account-links.contract.ts`, `services/api/src/orders/testing/fake-order-account-links.spec.ts`, `services/api/src/orders/infrastructure/persistence/sql-order-account-links.ts` y `services/api/test/orders/sql-order-account-links.e2e-spec.ts`; modifica `services/api/src/orders/orders.module.ts`.
  - Hace (D11): `link(orderId, accountId)` devuelve `boolean` con una escritura condicional; `linkByPhone(accountId, phone)` devuelve cuántos enlazó. `make()` devuelve `{ links, seedOrder({ source, accountId, phone }), seedAccount(), accountOf(orderId) }`. En Postgres, `seedAccount` inserta primero la fila en `customer_accounts` (por `FK_orders_account`) y `seedOrder` usa `insertCustomer(db)` e `insertOrderVariant(db)` de `services/api/test/orders/orders-sql.ts`.
  - Pruebas: primero «siembra y enlaza un pedido `WEB` sin cuenta»; después OH «Claim an order already mine» (`true`); de otra cuenta, `false` sin cambios; `STAFF`, `false`; un id que no existe, `false`; `linkByPhone` enlaza dos pedidos `WEB` sin cuenta de ese número y OH «Orders of another account stay». Contra Postgres, además, OH «Two claims at once».
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/`; 2) `pnpm --dir services/api test:e2e test/orders/sql-order-account-links.e2e-spec.ts`; 3) el cierre.
  - Depende de: 1.2.

- [x] 8.2 [domain] `AccountOrdersReader`, su fake y su contrato.
  - Archivos: crea `services/api/src/orders/domain/account-orders.reader.port.ts`, `services/api/src/orders/testing/in-memory-account-orders.reader.ts`, `services/api/src/orders/testing/account-orders.reader.contract.ts` y `services/api/src/orders/testing/account-orders.reader.spec.ts`.
  - Hace (D11): `page(accountId, page, pageSize)` devuelve `{ total, rows }` con los campos de D11. `make()` devuelve `{ reader, seedAccount(), seed({ accountId, status, createdAt, lines, reservation? }) }`; `seed` da `{ id, number }`.
  - Pruebas: primero «siembra y lee un pedido» con todos los campos, incluidos `lineNo`, `sku` y `expiresAt`; después OH «Two orders» (orden), OH «Second page», un pedido sin cuenta no sale y uno de otra cuenta no sale.
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/account-orders.reader.spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [x] 8.3 [infrastructure] `SqlAccountOrdersReader`.
  - Archivos: crea `services/api/src/orders/infrastructure/persistence/sql-account-orders.reader.ts` y `services/api/test/orders/sql-account-orders.reader.e2e-spec.ts`; modifica `services/api/src/orders/orders.module.ts`.
  - Hace (D11): dos consultas fijas: la página por `(account_id, created_at DESC, id)` con `count(*) OVER ()`, y las líneas y reservas de esos pedidos con `= ANY`.
  - Pruebas: el contrato de 8.2 contra Postgres (`seedAccount` inserta en `customer_accounts`); además, la página de 20 pedidos hace las mismas consultas que la de 2 (cuenta las consultas con el registro de TypeORM, como `services/api/test/orders/orders-list-queries.e2e-spec.ts`).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/sql-account-orders.reader.e2e-spec.ts`; 2) el cierre.
  - Depende de: 1.2 y 8.2.

- [x] 8.4 [application] Listar, reclamar y enlazar por número.
  - Archivos: crea `services/api/src/orders/application/use-cases/list-account-orders.use-case.ts`, `claim-order.use-case.ts`, `link-web-orders-by-phone.use-case.ts` y `services/api/src/orders/application/use-cases/account-orders.use-cases.spec.ts`; modifica `services/api/src/orders/application/support/public-order.ts` (`publicOrderFrom`) y `services/api/src/orders/application/support/public-order.spec.ts`.
  - Hace (D11): los tres casos de uso y `publicOrderFrom(row, descriptions)`, que `toPublicOrder` pasa a usar.
  - Pruebas (con fakes): OH «Two orders» con las claves de `PublicOrderResult`; las descripciones se piden una vez por página; OH «Page out of range» (`page=0` da `FieldValidationError` en `page`); OH «Claim the order just placed», OH «Order of another account» y OH «Claim a staff or unknown order» (`OrderNotFoundError`); OH «Orders of the validated number» (del lado del caso de uso: devuelve 2). La prueba de claves de `public-order.spec.ts` sigue pasando.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/`; 2) el cierre.
  - Depende de: 8.1 y 8.2.

- [x] 8.5 [domain] [infrastructure] Tope de pares por cuenta al crear.
  - Archivos: modifica `services/api/src/orders/domain/orders.repository.port.ts` (`CreateGuard.account`), `services/api/src/orders/domain/errors/order.errors.ts` (`AccountPairLimitExceededError`), `services/api/src/orders/testing/in-memory-orders.repository.ts`, `services/api/src/orders/testing/orders-repository.contract.ts`, `services/api/src/orders/infrastructure/persistence/typeorm-orders.repository.ts`, `services/api/src/orders/infrastructure/persistence/order.rows.ts` (`account_id` en `ORDER_COLUMNS` y `OrderRow`), `services/api/src/orders/application/use-cases/place-order.use-case.ts` (pasa `account: null`) y `services/api/test/orders/typeorm-orders.e2e-spec.ts`.
  - Hace (D11): `CreateGuard` suma `account: { id; pairLimit } | null`; `create` revisa el tope después de buscar la clave y antes de insertar, e inserta `account_id`.
  - Pruebas: casos nuevos del contrato, contra el fake y contra Postgres: con `account` y 2 pares apartados de esa cuenta, un pedido de 1 par lanza `AccountPairLimitExceededError` sin crear nada (WC «Third pair of one account» del lado del repositorio); la misma clave devuelve el pedido original sin lanzar (WC «Retry while the account is full»); un pedido `PAID` de la cuenta no cuenta; el pedido creado guarda su cuenta.
  - Verifica: 1) `pnpm --dir services/api test src/orders/`; 2) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 3) el cierre.
  - Depende de: 1.2.

- [x] 8.6 [application] El pedido web lleva su cuenta.
  - Archivos: modifica `services/api/src/orders/application/dtos/order.dtos.ts` (`PlaceOrderCommand.accountId`), `services/api/src/orders/application/dtos/web-order.dtos.ts`, `services/api/src/orders/application/use-cases/place-web-order.use-case.ts`, `place-web-order.use-case.spec.ts`, `place-order.use-case.ts` y `place-order.use-case.spec.ts`.
  - Hace (D11): `accountId` del comando web pasa al comando de crear; `PlaceOrderUseCase` llena `account` con `maxPairsPerCustomer` solo para `WEB` con cuenta. `requestHashOf` no cambia.
  - Pruebas (con fakes): con cuenta, el repositorio recibe `account` con el id y el tope; sin cuenta, `null`; con origen `STAFF`, `null`; dos comandos iguales salvo `accountId` dan la misma huella.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/`; 2) el cierre.
  - Depende de: 8.5.

- [x] 8.7 [infrastructure] `POST /public/orders` con sesión opcional y límite por cuenta.
  - Archivos: modifica `services/api/src/orders/infrastructure/http/public-orders.controller.ts` (`POST` deja `@Public()` y lleva `@CustomerRoute({ optional: true })`), `services/api/src/orders/infrastructure/http/web-order-throttler.guard.ts`, `web-order-throttler.guard.spec.ts` y `services/api/test/orders/public-orders-limit.e2e-spec.ts`; crea `services/api/test/orders/web-order-account.e2e-spec.ts`.
  - Hace (D8, D11, D12): el controlador pasa `accountId` desde `@CurrentUser()` cuando es un `CustomerPrincipal`, y traduce `AccountPairLimitExceededError` a 409; el guard cuenta `web-order-account` con sesión y, sin sesión, como antes.
  - Pruebas:
    - spec del guard: con `CustomerPrincipal`, clave `web-order-account:<id>` y sin aviso de «sin IP»; sin él, los casos de antes;
    - en `public-orders-limit.e2e-spec.ts`: WC «Seventh order in the window», WC «Different IPs», WC «Separate quotas» y WC «Order without the customer IP» siguen pasando; suma WC «Signed-in order on an exhausted IP» y WC «Signed-in order without the customer IP»;
    - en la e2e nueva: WC «Seventh order of one account», WC «Another account on the same IP», WC «Order with a session», WC «Order without a session», WC «Replay by another account», WC «Staff token on a web order», WC «Unknown cookie on a web order», WC «Same response shape», WC «Third pair of one account» y WC «Retry while the account is full».
  - Verifica: 1) `pnpm --dir services/api test src/orders/infrastructure/http/web-order-throttler.guard.spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/web-order-account.e2e-spec.ts test/orders/public-orders-limit.e2e-spec.ts test/orders/public-orders-api.e2e-spec.ts test/orders/public-orders-extra.e2e-spec.ts test/orders/public-orders-concurrency.e2e-spec.ts`; 3) el cierre.
  - Depende de: 1.3, 4.3, 7.1 y 8.6.

- [x] 8.8 [infrastructure] Rutas de pedidos de la cuenta.
  - Archivos: crea `services/api/src/orders/infrastructure/http/customer-orders.controller.ts`, `customer-orders.schemas.ts` y `services/api/test/orders/customer-orders.e2e-spec.ts`; modifica `services/api/src/orders/orders.module.ts` (también exporta `LinkWebOrdersByPhoneUseCase`).
  - Hace (D9, D11): `GET /customer/orders?page=` (200) y `POST /customer/orders/claim` (200), con `@CustomerRoute()` y `Cache-Control: no-store`.
  - Pruebas: OH «Claim the order just placed», OH «Claim an order already mine», OH «Order of another account», OH «Claim a staff or unknown order», OH «Two orders», OH «Second page», OH «Page out of range», OH «Without a session» y OH «Same number, not validated».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/customer-orders.e2e-spec.ts`; 2) el cierre.
  - Depende de: 7.1, 8.3, 8.4 y 8.7.

## 9. Rutas del equipo y comprobaciones de la API

- [x] 9.1 [infrastructure] Buscar, validar y borrar cuentas.
  - Archivos: crea `services/api/src/accounts/infrastructure/orders/orders-phone-links.adapter.ts` y `services/api/test/accounts/customer-accounts-staff.e2e-spec.ts`; modifica `services/api/src/accounts/infrastructure/http/customer-accounts-staff.controller.ts` y `services/api/src/accounts/accounts.module.ts` (importa `OrdersModule`).
  - Hace (D5, D9, D16): `GET /customer-accounts?q=` (200), `POST /customer-accounts/:id/whatsapp-validation` (200, `{ account, linkedOrders }`) con `@Roles('GERENTE', 'ATENCION')`, y `DELETE /customer-accounts/:id` (204) con `@Roles('GERENTE')`; `:id` validado como uuid; `q` de 3 a 254 caracteres (422 si no). El adaptador llama a `LinkWebOrdersByPhoneUseCase`.
  - Pruebas: CA «Search by email», CA «Search by WhatsApp with two accounts», CA «Account volume», CA «Validate a WhatsApp», CA «Number validated in another account», CA «Account without WhatsApp», CA «Dispatch cannot validate», CA «Delete an account», CA «Attention cannot delete», OH «Orders of the validated number» y OH «Orders of another account stay».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/customer-accounts-staff.e2e-spec.ts`; 2) el cierre.
  - Depende de: 5.8, 7.6 y 8.8.

- [x] 9.2 [infrastructure] Separación del personal sobre la tabla de rutas.
  - Archivos: crea `services/api/test/accounts/route-separation.e2e-spec.ts` y `services/api/test/support/routes.ts` (`listRoutes(app)` con `DiscoveryService`, `MetadataScanner` y los metadatos `path` y `method` de Nest, más `CUSTOMER_ROUTE`, la marca de `@Public()` y la de `@Roles`).
  - Hace (D8): clasifica cada ruta en del personal, de clienta o pública. Cada `:param` se reemplaza por un uuid válido y el cuerpo es `{}`.
  - Pruebas: SA «Customer session on staff routes» (cada ruta del personal con solo la cookie de una clienta da 401 `missing_credentials`; el guard global responde antes del controlador), SA «Staff token on customer routes» y SA «Both credentials together». Falla además si la lista de rutas del personal o la de clienta queda vacía, si una ruta lleva a la vez `@Public()` y `CUSTOMER_ROUTE`, o si una ruta de `customer-accounts` no lleva `@Roles`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/route-separation.e2e-spec.ts`; 2) el cierre.
  - Depende de: 7.2, 7.4, 7.7 y 9.1.

- [x] 9.3 [infrastructure] Flujo completo de la API.
  - Archivos: crea `services/api/test/accounts/customer-journey.e2e-spec.ts`.
  - Pruebas: con stock ingresado, una persona hace un pedido sin sesión con `+59171234567` y crea su cuenta; reclama ese pedido; completa el perfil con ese número; hace otro pedido con sesión; Atención valida el número; `GET /customer/orders` trae los dos, del más nuevo al más viejo, sin teléfono ni nombres. Después cambia su número (CA «Change a validated WhatsApp»: los dos pedidos siguen), cierra sesión y la lista responde 401.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/customer-journey.e2e-spec.ts`; 2) el cierre.
  - Depende de: 9.2.

## 10. Tienda: piezas puras

- [x] 10.1 [shop] `volver`, cookies, avisos, juntar carritos y teléfono local.
  - Archivos: crea `apps/shop/src/lib/return-to.ts`, `return-to.test.ts`, `account-cookies.ts`, `account-cookies.test.ts`, `account-notices.ts`, `cart-merge.ts` y `cart-merge.test.ts`; modifica `apps/shop/src/lib/phone.ts` (`localBoPhone`) y `apps/shop/src/lib/phone.test.ts`.
  - Hace (D17, D19): `safeReturn`, `SHOP_COOKIE_OF`, `shopCookiesFrom`, `apiCookieHeader`, `NOTICE_TEXT`, `mergeCarts` y `localBoPhone`.
  - Pruebas:
    - `volver`: `/p/x` vale; `//x`, `/\x`, `/p\x`, `/%09/x` decodificado (`/\t/x`), `https://x`, vacío y `javascript:x` dan `/cuenta` (SAP «Foreign destination» y SAP «Hidden characters in the destination» del lado de la función).
    - Cookies: `clic_customer_sid=abc; Max-Age=2592000` da `cuenta` con `maxAge` 2592000, `httpOnly`, `sameSite` `lax`, `path` `/` y `secure` según la opción; `Max-Age=0` borra; `oidc_tx` da `cuenta_google`; una desconocida se ignora; `apiCookieHeader` arma `clic_customer_sid=abc; oidc_tx=def`.
    - Juntar: SC «Same SKU in both», SC «Over the limit» (`dropped` trae la línea) y SC «Rules unavailable at sign-in» (con `rules` `null` junta hasta 50 líneas); dos carritos vacíos dan vacío.
    - `localBoPhone('+59171234567')` da `7123 4567` y `+5491112345678` queda igual.
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/return-to.test.ts src/lib/account-cookies.test.ts src/lib/cart-merge.test.ts src/lib/phone.test.ts`; 2) el cierre.
  - Depende de: ninguna.

- [x] 10.2 [shop] `stubApi` con las rutas de cuenta.
  - Archivos: modifica `apps/shop/src/test/api-stub.ts`.
  - Hace: `ApiWorld` suma `account` (la cuenta con sesión o `null`), `accountOptions` (`{ google }`), `savedCart`, `wishlist` (slugs guardados y tarjetas), `accountOrders` y `accountReplies` (un mapa `"<MÉTODO> <ruta>"` → `{ status, body, setCookie? }` que gana sobre lo anterior, para forzar 401, 403, 404, 422, 502 o caída con `status: 0`). Responde `/public/account-options` y cada ruta `/customer/*` de D9; con `account` `null`, las que exigen sesión dan 401. Cada petición queda en el registro de peticiones que ya tiene, con su cabecera `cookie` y `x-forwarded-for`.
  - Pruebas: las de páginas existentes siguen pasando.
  - Verifica: 1) `pnpm --dir apps/shop test`; 2) el cierre.
  - Depende de: ninguna.

- [x] 10.3 [shop] Cliente de cuenta de la API.
  - Archivos: crea `apps/shop/src/lib/account-api.ts` y `apps/shop/src/lib/account-api.test.ts`.
  - Hace (D18): `AccountCallContext`, `AccountReply<T>`, `AccountUnavailableError` y estas funciones, cada una `(ctx, …) => Promise<AccountReply<…>>`: `signUp(ctx, { email, password })`, `signIn(ctx, { email, password })`, `signOut(ctx)`, `googleStart(ctx)`, `googleFinish(ctx, query)`, `useResetLink(ctx, { token, password })`, `getMe(ctx)`, `updateProfile(ctx, { name?, phone? })`, `changePassword(ctx, { currentPassword, newPassword })`, `getSavedCart(ctx)`, `putSavedCart(ctx, lines)`, `listWishlist(ctx)`, `isSaved(ctx, slug)`, `saveToWishlist(ctx, slug)`, `removeFromWishlist(ctx, slug)`, `listAccountOrders(ctx, page)`, `claimOrder(ctx, orderId)`; y `accountOptions()` con caché de 15 s.
  - Pruebas (con un `fetch` falso, como `apps/shop/src/lib/orders.test.ts`): manda `cookie` y `X-Forwarded-For` solo cuando los hay (SAP «Unknown IP on sign-in» del lado del cliente); devuelve las cookies de `getSetCookie()`; una API caída o que tarda más de 8 s lanza `AccountUnavailableError`; `accountOptions` no repite la llamada dentro de 15 s.
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/account-api.test.ts`; 2) el cierre.
  - Depende de: 10.1.

- [x] 10.4 [shop] Terminar la entrada y cargar las páginas de cuenta.
  - Archivos: crea `apps/shop/src/lib/finish-sign-in.ts`, `apps/shop/src/lib/finish-sign-in.test.ts`, `apps/shop/src/lib/account-page.ts` y `apps/shop/src/lib/account-page.test.ts`.
  - Hace (D18):
    - `finishSignIn({ cookies, api, ctx, account, volver, rules, secure })` con los cuatro pasos, cada uno en su propio `try`, y devuelve el destino.
    - `loadAccount(Astro, path)` devuelve `{ account, ctx }`, `{ unavailable: true }` o una `Response` para devolver: sin cookie, 303 a `/cuenta/entrar?volver=<path>`; con 401, borra `cuenta` y 303 con `aviso=sesion-vencida`; con el perfil incompleto y un `path` que lo exige (D3), 303 a `/cuenta/perfil?volver=<path>`.
  - Pruebas:
    - `finishSignIn` (con una `api` falsa que registra las llamadas): el orden es carrito y reclamo; SAP «Claim fails» (un 404 del reclamo no corta); sin `ultimo_pedido` no reclama; `volver` externo da `/cuenta`; con `profileComplete` falso da `/cuenta/perfil?volver=<destino>`; la cookie del carrito queda con el resultado de juntar.
    - `loadAccount` (con un contexto falso): los cuatro caminos y una cuenta completa.
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/finish-sign-in.test.ts src/lib/account-page.test.ts`; 2) el cierre.
  - Depende de: 10.3.

## 11. Tienda: páginas

- [x] 11.1 [shop] Cabecera, pie, `robots.txt` y `/privacidad`.
  - Archivos:
    - crea `apps/shop/src/components/AccountNavLink.astro`, `apps/shop/src/pages/privacidad.astro` y `apps/shop/src/pages/privacy.test.ts`;
    - modifica `apps/shop/src/middleware.ts` (`locals.signedIn`), `apps/shop/src/env.d.ts`, `apps/shop/src/test/locals.ts` (`signedIn: false`), `apps/shop/src/components/StoreHeader.astro`, `apps/shop/src/components/StoreFooter.astro`, `apps/shop/src/components/icons.ts` (icono `user`), `apps/shop/src/lib/sitemap.ts`, `apps/shop/src/lib/sitemap.test.ts`, `apps/shop/src/pages/index.test.ts` y `apps/shop/src/pages/footer.test.ts`.
  - Hace (D16, D17): el icono «Cuenta» igual para todos, `Disallow: /cuenta`, el enlace «Privacidad» en el pie y la página con el texto de D16.
  - Pruebas: SAP «Header on a phone» (la cabecera tiene un enlace a `/cuenta` con nombre accesible «Cuenta», y la barra inferior tiene los mismos enlaces que antes de esta tarea), SCP «Private pages excluded», SCP «Sitemap content» (sigue pasando y no trae `/cuenta`), SAP «Footer link» y SAP «Privacy page content».
  - Verifica: 1) `pnpm --dir apps/shop test`; 2) el cierre.
  - Depende de: ninguna.

- [x] 11.2 [shop] Entrar y crear la cuenta.
  - Archivos: crea `apps/shop/src/layouts/AccountLayout.astro` (cabeceras privadas y `noindex`), `apps/shop/src/pages/cuenta/entrar.astro`, `apps/shop/src/pages/cuenta/crear.astro` y `apps/shop/src/pages/account-sign-in.test.ts`.
  - Hace (D18): `GET` pinta, y `POST` llama a la API, guarda la cookie con `shopCookiesFrom`, corre `finishSignIn` y responde 303. Los formularios usan `autocomplete="email"`, `current-password` y `new-password`.
  - Pruebas (con `stubApi`, `testLocals` y `setCookies`):
    - entrar: SAP «Google not active», SAP «Google active», SAP «Wrong email or password», SAP «Buying without an account», SAP «How to recover the password», SAP «One primary action», SAP «Back to the product», SAP «Foreign destination» y SAP «Hidden characters in the destination»;
    - crear: SAP «Account created goes to the profile», SAP «Email already registered», SAP «Privacy notice», SAP «Order made before creating the account» y SK «Older order page»;
    - SAP «Two customers sign up» (la API recibe la IP de cada una) y SAP «Headers of an account page» en las dos páginas.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/account-sign-in.test.ts`; 2) el cierre.
  - Depende de: 10.2, 10.4 y 11.1.

- [x] 11.3 [shop] Completar el perfil.
  - Archivos: crea `apps/shop/src/pages/cuenta/perfil.astro` y `apps/shop/src/pages/account-profile.test.ts`.
  - Hace (D3, D18): nombre y WhatsApp con `toE164Bo`, «Guardar» y «Ahora no» a `safeReturn(volver)`.
  - Pruebas: SAP «Bolivian number without code», SAP «Not now» y un 422 de `phone` junto al campo con el nombre conservado.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/account-profile.test.ts`; 2) el cierre.
  - Depende de: 11.2.

- [x] 11.4 [shop] Entrar con Google.
  - Archivos: crea `apps/shop/src/pages/cuenta/google.astro`, `apps/shop/src/pages/cuenta/google/regreso.astro` y `apps/shop/src/pages/account-google.test.ts`.
  - Hace (D18): los dos pasos, con `cuenta_volver` y `cuenta_google`.
  - Pruebas (con `stubApi`): SAP «Start with Google», SAP «Back from Google», SAP «Cancelled at Google» (400), SAP «Google unavailable» (502) y SAP «Google email not verified on the shop» (403); un `GET` a `/cuenta/google` responde 405.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/account-google.test.ts`; 2) el cierre.
  - Depende de: 11.2.

- [x] 11.5 [shop] Inicio de la cuenta, mis datos y salir.
  - Archivos: crea `apps/shop/src/pages/cuenta/index.astro`, `apps/shop/src/pages/cuenta/datos.astro`, `apps/shop/src/pages/cuenta/salir.astro` y `apps/shop/src/pages/account-home.test.ts`.
  - Hace (D18): las tres páginas con `loadAccount`; `datos` atiende `accion=datos` y `accion=clave`.
  - Pruebas: SAP «Account without a session», SAP «Incomplete profile on an account page» (con `/cuenta/datos`), SAP «Sign out from the account», SC «Shared phone», SAP «Password changed», SAP «Invalid data on My data», SAP «Google account has no password form», SAP «Validated WhatsApp warning», SAP «API down on an account page», SAP «Session rejected» y SAP «Cross-site sign-out» (un `POST` con `Sec-Fetch-Site: cross-site` y otro `Origin` da 403 y `stubApi` no recibe `logout`).
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/account-home.test.ts`; 2) el cierre.
  - Depende de: 11.3.

- [x] 11.6 [shop] Mis pedidos y mi lista.
  - Archivos: crea `apps/shop/src/pages/cuenta/pedidos.astro`, `apps/shop/src/pages/cuenta/deseos.astro` y `apps/shop/src/pages/account-lists.test.ts`.
  - Hace (D18): `/cuenta/pedidos` usa `ORDER_STATUS_TEXT` de `apps/shop/src/lib/order-status.ts` y pagina con `apps/shop/src/components/Pagination.astro`. `/cuenta/deseos` pinta `ProductCard.astro` y debajo de cada tarjeta el formulario «Quitar de mi lista». Su `POST` atiende `guardar` y `quitar` con `slug` y `volver`; sin sesión lleva a `/cuenta/entrar?volver=<volver>`.
  - Pruebas: SAP «Order in the list», SAP «No orders», SAP «Next page of orders», SAP «Remove from the list page», SAP «Remove button outside the card», SAP «Empty list» y SAP «Incomplete profile on an account page» (con `/cuenta/pedidos`).
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/account-lists.test.ts`; 2) el cierre.
  - Depende de: 11.5.

- [x] 11.7 [shop] Contraseña nueva.
  - Archivos: crea `apps/shop/src/pages/cuenta/nueva-clave.astro` y `apps/shop/src/pages/account-reset.test.ts`.
  - Hace (D10, D18): el `GET` no llama a la API; el `POST` usa el enlace y lleva a `/cuenta/entrar?aviso=clave-nueva`.
  - Pruebas: SAP «Link preview» (el `GET` no hace ninguna llamada a `stubApi`), SAP «New password set», SAP «Expired link» y SAP «Referrer policy».
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/account-reset.test.ts`; 2) el cierre.
  - Depende de: 11.2.

- [x] 11.8 [shop] Carrito con sesión.
  - Archivos: modifica `apps/shop/src/pages/carrito.astro` y `apps/shop/src/pages/cart-page.test.ts`; crea `apps/shop/src/pages/cart-session.test.ts`.
  - Hace (D19): con `signedIn`, lee `getSavedCart` y guarda cada cambio en la cuenta antes de la cookie; la tabla de fallas de D19; `?aviso=carrito-fuera` muestra su texto con `maxPairs`.
  - Pruebas: SC «Change with a session», SC «Another browser», SC «Change not saved», SC «Cart page with the API down», el aviso de SC «Over the limit» en la página y un 401 borra `cuenta` y sigue con la cookie. En `cart-page.test.ts`, SC «What the cookie holds» y SC «Tampered cookie» siguen pasando.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/cart-page.test.ts src/pages/cart-session.test.ts`; 2) el cierre.
  - Depende de: 10.3 y 11.5.

- [x] 11.9 [shop] Confirmar con sesión e invitación.
  - Archivos: modifica `apps/shop/src/components/CheckoutForm.astro`, `apps/shop/src/lib/orders.ts` (cuarto argumento `session` de `placeWebOrder`), `apps/shop/src/lib/orders.test.ts`, `apps/shop/src/pages/carrito.astro`, `apps/shop/src/pages/pedido/[id].astro` y `apps/shop/src/pages/checkout.test.ts`; crea `apps/shop/src/components/AccountInvite.astro` y `apps/shop/src/pages/account-invite.test.ts`.
  - Hace (D19): el formulario con los datos de la cuenta; vaciar los dos carritos; el texto del 409 por cuenta; la invitación después de la acción principal, solo sin sesión.
  - Pruebas: SK «Form with the account data», SAP «Buying with an incomplete profile», SK «Order sent with the session», SC «Confirm with a session», SK «Account pair cap reached», SK «Invitation on the order page» y SK «Signed in». En `checkout.test.ts`, SK «Confirm a cart» y SK «What she reads before confirming» siguen pasando.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/checkout.test.ts src/pages/account-invite.test.ts src/lib/orders.test.ts`; 2) el cierre.
  - Depende de: 11.8.

- [x] 11.10 [shop] «Guardar en mi lista» en el detalle.
  - Archivos: crea `apps/shop/src/components/SaveToListForm.astro`; modifica `apps/shop/src/pages/p/[slug].astro` y `apps/shop/src/pages/product-page.test.ts`.
  - Hace (D19): el formulario secundario a `/cuenta/deseos`. Con `signedIn`, pregunta `isSaved` y responde `Cache-Control: private, no-store`; `?aviso=lista-llena` muestra su texto junto al botón.
  - Pruebas: SCP «Save with a session», SCP «Save without a session», SCP «Secondary action», SCP «Product page with a session», SCP «List full on the product page» y SAP «Catalog without a cookie» (sin `signedIn`, `stubApi` no recibe llamadas `/customer/` en el catálogo ni en el detalle).
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/product-page.test.ts`; 2) el cierre.
  - Depende de: 11.6.

- [x] 11.11 [shop] Formularios de cuenta y otros sitios.
  - Archivos: crea `apps/shop/src/pages/account-origin.test.ts`.
  - Hace (D18): comprueba que la protección de origen de Astro cubre cada `POST` de `/cuenta/*` y el de la lista.
  - Pruebas: un envío con `Sec-Fetch-Site: cross-site` y otro `Origin` a `/cuenta/entrar`, `/cuenta/crear`, `/cuenta/perfil`, `/cuenta/google`, `/cuenta/datos`, `/cuenta/deseos`, `/cuenta/nueva-clave` y `/cuenta/salir` da 403 y `stubApi` no recibe nada (completa SAP «Cross-site sign-out» para todas).
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/account-origin.test.ts`; 2) el cierre.
  - Depende de: 11.4, 11.7 y 11.10.

- [x] 11.12 [shop] `check:proxy` con cuentas.
  - Archivos: modifica `apps/shop/scripts/check-proxy.mjs`.
  - Hace (D19): la API de mentira responde también `POST /customer/auth/login` (con `Set-Cookie: clic_customer_sid=abc; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax`), `GET /customer/me` (perfil completo), `GET` y `PUT /customer/cart`, `POST /customer/orders/claim` y `GET /public/account-options`, y guarda la cabecera `x-forwarded-for` de cada petición. Suma tres comprobaciones, con funciones de 25 líneas como máximo:
    1. `POST /cuenta/entrar` con `X-Forwarded-Proto: https` da 303 y una cookie `cuenta` con `HttpOnly`, `SameSite=Lax`, `Secure`, `Path=/` y `Max-Age=2592000`;
    2. `POST /cuenta/entrar?volver=https://otro.sitio` da 303 con `Location: /cuenta`;
    3. `GET /cuenta/datos` con esa cookie y `X-Forwarded-For: 203.0.113.7` hace que la API reciba la cookie `clic_customer_sid=abc` y `203.0.113.7`.
  - Pruebas: SAP «Cookie attributes behind the proxy», SAP «Foreign destination», SAP «Two customers sign up» detrás del proxy y SAP «Without JavaScript» (el `POST` de formulario responde 303 con la sesión).
  - Verifica: 1) `SITE_URL=https://tienda.example.bo pnpm --dir apps/shop build` y `pnpm --dir apps/shop check:proxy` terminan sin errores; 2) el cierre.
  - Depende de: 11.5.

- [x] 11.13 [shop] Revisión de UX de la tienda.
  - Archivos: los de `apps/shop/src/` creados o modificados en los grupos 10 y 11, y ningún otro; el informe en `.ux/reports/customer-accounts-shop.md`.
  - Hace: corre `ux-check` sobre esos archivos y corrige en esta tarea lo que marque como bloqueante (Fitts y Hick). En el navegador del desarrollo, a 360 y 390 px, mide `/cuenta/entrar`, `/cuenta/crear`, `/cuenta/perfil`, `/cuenta/datos`, `/cuenta/pedidos`, `/cuenta/deseos` y `/p/<slug>` con sesión: `document.documentElement.scrollWidth` no pasa del ancho de la ventana y ningún control interactivo mide menos de 44 × 44 px. Si un hallazgo pide cambiar `design.md` o un spec, se para y se informa.
  - Pruebas: SAP «Phone width» y SAP «Header on a phone» medidos así.
  - Verifica: 1) el informe sin bloqueantes; 2) `pnpm --dir apps/shop lint` y `pnpm --dir apps/shop test`; 3) el cierre.
  - Depende de: 11.9, 11.11 y 11.12.

## 12. Panel

- [x] 12.1 [admin] Permisos, menú, proxy, teléfono y mensaje.
  - Archivos:
    - modifica `apps/admin/src/lib/session.ts`, `apps/admin/src/lib/session.test.ts`, `apps/admin/src/layouts/AdminLayout.astro`, `apps/admin/src/lib/icons.ts` (icono `key`), `apps/admin/src/lib/proxy-paths.ts` y `apps/admin/src/lib/proxy-paths.test.ts`;
    - crea `apps/admin/src/lib/phone.ts`, `apps/admin/src/lib/phone.test.ts`, `apps/admin/src/lib/customer-accounts.ts` y `apps/admin/src/lib/customer-accounts.test.ts`.
  - Hace (D20): los dos permisos; `allLinks` con `permission?`; «Cuentas» en el menú; las rutas del proxy; `toE164Bo` copiado de la tienda; en `customer-accounts.ts`, `searchQuery(raw)` (con `@`, el correo recortado; si no, `toE164Bo`), `resetMessage({ name, url, expiresAt })` y `waLink(phone, message)`.
  - Pruebas: `can` de los dos permisos para los tres roles; ACA «Manager and Attention see Accounts» y ACA «Dispatch does not see Accounts» del lado del filtro del menú; ACA «Other account routes are not forwarded» y que el proxy acepta las cuatro formas de D20; `toE164Bo` con los casos de la tienda; ACA «Send by WhatsApp», ACA «Account without a name» y la hora en `America/La_Paz` (`2026-12-08T22:30:00Z` da `18:30`).
  - Verifica: 1) `pnpm --dir apps/admin test src/lib/`; 2) el cierre.
  - Depende de: ninguna.

- [x] 12.2 [admin] Pantalla «Cuentas».
  - Archivos: crea `apps/admin/src/pages/cuentas.astro`, `apps/admin/src/components/AccountsBoard.tsx` y `apps/admin/src/components/AccountsBoard.test.tsx`.
  - Hace (D20): la pantalla y la isla, con `fetch` al proxy del panel. Usa `modern-web-guidance` (portapapeles, `<dialog>` y región viva). Al final corre `ux-check` sobre los archivos del panel de 12.1 y 12.2, informe en `.ux/reports/customer-accounts-admin.md`, y corrige los bloqueantes.
  - Pruebas (componente con `fetch` falso): ACA «Search by WhatsApp», ACA «No account found», ACA «Account volume on the screen», ACA «Validate from the chat», ACA «Number validated elsewhere», ACA «Link for a customer», ACA «Who gets the link», ACA «Manager deletes», ACA «Attention does not see Delete» y ACA «Result announced».
  - Verifica: 1) `pnpm --dir apps/admin test src/components/AccountsBoard.test.tsx`; 2) el informe sin bloqueantes; 3) el cierre.
  - Depende de: 12.1.

- [x] 12.3 [admin] Flujo de Playwright de «Cuentas».
  - Archivos: crea `apps/admin/e2e/cuentas.spec.ts`; modifica `apps/admin/playwright.config.ts` (agrega `cuentas\.spec\.ts` a `testMatch` de `escritorio`, `iphone` y `movil-360`), `apps/admin/e2e/support/start-api.mjs` (agrega `CUSTOMER_AUTH_LIMIT: '1000'` y `CUSTOMER_LOGIN_LIMIT: '1000'` a su `env`) y `apps/admin/e2e/support/session.ts` (ayudas `uniqueCustomer()`, que devuelve `{ email, phone }` nuevos en cada llamada (`cuenta-<Date.now() en base 36>-<4 dígitos al azar>@flows.local` y `uniquePhone()` de `web-order-flow` 10.5), y `createCustomerAccount({ email, phone, name })`, que llama directo a la API de flujos, `http://localhost:10018`, porque el proxy del panel no reenvía `customer/*`: `POST /customer/auth/signup`, guarda la cookie `clic_customer_sid` de la respuesta y la manda en `PATCH /customer/me`).
  - Pruebas, cada una con `uniqueCustomer()`, porque los tres proyectos corren el mismo archivo contra la misma base y el correo y el número validado son únicos: ACA «Link for a customer» (sesión de Atención), ACA «Validate from the chat», ACA «Manager deletes» (sesión del Gerente), ACA «Dispatch does not see Accounts» (sesión de Despacho; abrir `/cuentas` lleva al inicio) y ACA «Accounts at 360 px».
  - Verifica: 1) `pnpm test:flows` con la base levantada; 2) el cierre.
  - Depende de: 9.1 y 12.2.

## 13. Documentación y cierre

- [x] 13.1 [documentación] `ARCHITECTURE.md`: patrón del contexto `accounts`.
  - Archivos: modifica `services/api/ARCHITECTURE.md` y `docs/database.dbml` si alguna nota quedó atrás.
  - Hace: sección nueva «Patrón: cuentas de clienta (contexto `accounts`)». Cubre el módulo raíz del paquete (D6); la marca y el proveedor base en `shared` y la regla de que una ruta de clienta lleva `@CustomerRoute()` (D8); el correo como identificador y el WhatsApp validado a mano (D2, D5); la excepción de importación de `accounts/infrastructure/orders/` (D5); el enlace del equipo (D10); `OrderAccountLinksPort` como excepción a «toda acción pasa por `modify`» (D11); y la tabla de puertos del Anexo C.
  - Verifica: 1) `pnpm --dir services/api lint`; 2) el cierre.
  - Depende de: 9.3.

- [x] 13.2 [documentación] Avance en `openspec/ROADMAP.md`.
  - Archivos: modifica `openspec/ROADMAP.md`.
  - Hace: marca `customer-accounts` como aplicado en «Etapa 1. La línea de venta con personas», con la fecha, igual que `web-order-flow` marca su avance. No cambia nada más.
  - Verifica: 1) `openspec validate --all --strict` sin errores; 2) el cierre.
  - Depende de: 13.1.

- [x] 13.3 [documentación] Comprobación completa.
  - Archivos: ninguno.
  - Hace: corre `pnpm check:full` desde la raíz con la base levantada, `pnpm secrets:scan`, y después `SITE_URL=https://tienda.example.bo pnpm --dir apps/shop build` y `pnpm --dir apps/shop check:proxy`.
  - Verifica: 1) los cuatro comandos terminan sin errores; 2) `git status --short` no muestra nada.
  - Depende de: 11.13, 12.3 y 13.2.

## Workflow follow-up

- Archivar el change con `/opsx:archive customer-accounts` cuando todo lo anterior esté hecho y **después** de archivar `web-order-flow`: los `MODIFIED` de `web-checkout`, `shop-cart`, `shop-checkout` y `shop-catalog-pages` copian requisitos que `web-order-flow` deja en `openspec/specs/`.

## Cómo se cerró

El trabajo se hizo en carriles paralelos y se commiteó por partes, no por tarea. Por eso las líneas del «cierre de la tarea» que hablan de un commit por tarea no se cumplieron al pie de la letra; no se cambiaron. Las casillas se marcaron el 2026-12-15 contra los archivos y pruebas que existen y contra la prueba final de ese día.

- Resultados de esa prueba que tocan a este change: Google se probó solo con el emisor OIDC de prueba, no con Google real. Panel en navegador: 166 pasan (2 se saltan a propósito). Tienda en navegador (movil-360 y escritorio): 57 de 57, incluido el texto al 200 %. `check:proxy`: 7 puntos ok. Las 7 migraciones nuevas corrieron sin errores sobre una copia de la base de desarrollo con datos. No se probó con lectores de pantalla reales.
- En general: verify:projects, secrets:scan, lint:all y build:all sin errores; pruebas unitarias de la tienda, el panel y la API: 603, 514 y 2.626, sin fallos; e2e de la API contra Postgres: 1.558 de 1.558 (1 se salta: el contrato contra DeepSeek, sin clave); `openspec validate --all --strict`: 34 de 34.
- No se comprobó: lectores de pantalla reales, teléfonos reales, WhatsApp real, Google real, DeepSeek real ni un servidor Linux.
- Corrida final del 2026-12-15: `pnpm check:full` terminó con salida 0 (unitarias 603 de la tienda, 514 del panel y 2.626 de la API; e2e de la API 1.558 pasan y 1 se salta por falta de clave de DeepSeek; navegador 166 del panel, con 2 saltos a propósito, y 57 de la tienda). La comprobación de `git status --short` limpio se cumple al commitear el árbol, que va enseguida.
