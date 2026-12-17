# Tasks

## Cómo se ejecutan

- **Dónde.** En los grupos 1, 2 y 3, las rutas van desde `services/api/`; en el 4, desde `apps/admin/`; en el 5, desde `apps/shop/`; en el resto, desde la raíz. Las que empiezan con `/` van siempre desde la raíz del repositorio. D1 a D14 son secciones de `design.md`.
- **Escenarios.** Se citan por su nombre en inglés y su spec: SA (`staff-auth`), AS (`admin-session`), CA (`customer-accounts`), DR (`data-retention`) y SAP (`shop-account-pages`). Cada prueba lleva el suyo en el nombre. Los escenarios que ninguna tarea cita ya tienen prueba: siguen en verde, sin cambiarlos.
- **Una sola prueba al final.** Quien hace una tarea escribe el código y sus pruebas, pero no las corre ni hace commits. «Comprueba» dice qué prueba demuestra la tarea; todas se corren juntas en 7.1.
- **Orden.** La API va en orden: 1, 2 y 3, porque comparten `docs/database.dbml` (1.2 y 3.2). El panel (4), la tienda (5) y el despliegue con documentos (6) no comparten archivos con la API ni entre sí y pueden ir a la vez. Dentro de cada grupo, en orden. El 7 va al final y lo hace quien coordina.
- **Los grupos 1 y 2 compilan juntos al cerrar 2.3.** Antes, un import roto por una tarea posterior del mismo bloque no es un choque y no se arregla fuera de la lista de archivos.
- **Lint.** Máximo 25 líneas por función, también en pruebas. `domain` no importa frameworks y `application` solo `@nestjs/common`.
- **Pantallas.** Antes de tocar HTML, CSS o JavaScript de cliente: skill `modern-web-guidance` y `.ux/standard/`. Los textos van tal cual están en D9 y D14.
- **Si una tarea choca con el código o con `design.md`,** quien la hace se detiene e informa.

## 1. API: la sesión en la base

- [ ] 1.1 [identity: domain] Entidad y puerto (D3, D5).
  - Crea en `src/identity/domain/`: `entities/staff-session.entity.ts` con su `.spec.ts` y `staff-sessions.repository.port.ts`. La entidad exporta `STAFF_SESSION_IDLE_MS` (90 días), `RENEW_AFTER_MS` (1 hora) y `renewalDue(lastUsedAt, now)`. Modifica `users.repository.port.ts` (`replacePassword`).
  - Comprueba: `staff-session.entity.spec.ts` con el plazo justo antes y justo en los 90 días, y la renovación a los 59 y a los 60 minutos.

- [ ] 1.2 [shared: infrastructure; identity: infrastructure] Migración y entidad (D4).
  - Crea `src/shared/infrastructure/database/migrations/1795600000001-CreateStaffSessions.ts`, `src/identity/infrastructure/persistence/staff-session.orm-entity.ts` y `test/identity/staff-sessions-migration.e2e-spec.ts`.
  - Modifica `/docs/database.dbml` (entra `staff_sessions`, salen las dos tablas de renovación) y suma `staff_sessions` a la lista de `test/docs/dbml.e2e-spec.ts`.
  - Comprueba: la e2e nueva (sube, baja con `undoUntil` y vuelve a subir; borrar a la persona borra sus sesiones) y `test/docs/dbml.e2e-spec.ts`.

- [ ] 1.3 [identity: infrastructure, testing] Repositorio de sesiones (D3, D6).
  - Crea `typeorm-staff-sessions.repository.ts` en `src/identity/infrastructure/persistence/`; en `src/identity/testing/`, `in-memory-staff-sessions.repository.ts` y `staff-sessions-repository.contract.ts`; y `test/identity/typeorm-staff-sessions.repository.e2e-spec.ts`.
  - `open` inserta primero y después borra las vencidas, en una transacción. Si no insertó nada, devuelve `false`.
  - El contrato cubre: abrir y encontrar; `open` con otra huella de contraseña da `false` y no guarda; renovar nunca atrasa la hora; cerrar una deja las demás; `closeAllOf` no toca las de otra persona; abrir borra las vencidas.
  - Comprueba: el contrato contra el falso y contra Postgres.

- [ ] 1.4 [identity: infrastructure, testing] Cambiar la contraseña cierra las sesiones (D6).
  - Modifica `typeorm-users.repository.ts` (`replacePassword` con las dos sentencias de D6, en ese orden y sin `persist`), `in-memory-users.repository.ts` y `users-repository.contract.ts` (la contraseña cambia y los roles quedan igual).
  - Comprueba: el contrato, y en `typeorm-staff-sessions.repository.e2e-spec.ts` la prueba de concurrencia SA «Sign-in at the same time»: 20 rondas de `open` y `replacePassword` a la vez terminan sin errores y sin ninguna sesión.

- [ ] 1.5 [identity: application, testing] Claves y casos de uso (D5).
  - Crea `ports/staff-session-keys.port.ts`, `use-cases/sign-out-staff.use-case.ts`, `use-cases/sign-out-staff-everywhere.use-case.ts`, sus `.spec.ts` y `testing/fake-staff-session-keys.ts`.
  - Modifica `authenticate-staff.use-case.ts` (dependencias y `expiresInSeconds` según D5), `authenticate-staff.result.ts` (sin `refreshToken`), `reset-password.use-case.ts` y sus pruebas. Si `open` da `false`, lanza `InvalidCredentialsError`.
  - Borra `ports/access-token-issuer.port.ts`, `testing/fake-access-token-issuer.ts` y `STAFF_SESSION_MAX_SECONDS`.
  - Comprueba: los `.spec.ts` de los cuatro casos de uso.

- [ ] 1.6 [identity: application] Devolver los roles no reabre sesiones (D5).
  - Modifica `assign-roles.use-case.ts` (si `previousRoles` está vacío y hay cambio, `closeAllOf` antes de `applyChange`), `assign-roles.use-case.spec.ts` y `src/identity/infrastructure/cli/assign-roles.flow.spec.ts`, que construye el caso de uso a mano: recibe el falso en memoria.
  - Comprueba: `assign-roles.use-case.spec.ts` con: sin roles a uno, cierra; un rol por otro, no cierra; si cerrar falla, los roles no cambian.

## 2. API: entrar, usar y salir

- [ ] 2.1 [identity: infrastructure] Leer la sesión de cada petición (D2, D3, D5).
  - Crea `http/staff-session-auth.provider.ts` y `external/staff-session-keys.ts`, con sus `.spec.ts`, según los tres puntos de D2.
  - Modifica `external/authentication.options.ts` (sin `accessToken` ni `refreshToken`; quedan `password` y `allowInMemoryStorage`) e `identity.module.ts` con las dos listas de D5, «Salen» y «Entran».
  - Borra `http/staff-jwt-auth.provider.ts`, `external/authentication-access-token-issuer.ts`, `persistence/refresh-token.orm-entity.ts`, `persistence/revoked-refresh-family.orm-entity.ts`, `persistence/typeorm-refresh-token.store.ts` y `test/identity/typeorm-refresh-token.store.e2e-spec.ts`.
  - Comprueba: `staff-session-auth.provider.spec.ts` con SA «Renewal fails» y «Altered key» (no renueva), persona sin roles, sesión vencida según el reloj inyectado, clave con otro prefijo, y dos peticiones seguidas en la misma hora, que escriben una sola vez.

- [ ] 2.2 [identity: infrastructure] Rutas de salida (D7).
  - Modifica `http/auth.controller.ts` (constructor con los tres casos de uso) y `http/login.dto.ts` (sin `refreshToken`).
  - Crea `test/identity/staff-session.e2e-spec.ts` con reloj controlado: SA «Used for months», «Unused for 90 days», «API restarted» (cierra y abre otra aplicación contra la misma base), «Key used after signing out», «Another device stays signed in», «Lost phone», «Other people unaffected», «Password changed», «Roles removed and given back» y «One role changed for another».
  - Comprueba: esa e2e.

- [ ] 2.3 [shared: infrastructure; identity: pruebas] Variables y pruebas existentes (D10).
  - Modifica `src/shared/infrastructure/config/env.schema.ts`, `src/authentication/authentication-root.module.ts`, `.env.example` y las pruebas que nombran `AUTH_JWT_*`: `env.schema.spec.ts`, `media-config.spec.ts`, `conversation-worker.spec.ts`, `test/config.e2e-spec.ts` y `test/support/test-db.ts`. Los casos «exige la clave» y «no arranca si falta» se borran.
  - Reemplaza en `test/identity/`:
    - `auth-login`: el tope de 8 horas pasa a `expiresInSeconds` igual a 7.776.000; la clave empieza con `staff_` y no hay `refreshToken`.
    - `roles-guard`: «con credenciales vencidas» deja de firmar un JWT; entra por `POST /auth/login`, atrasa `last_used_at` 91 días por SQL y espera 401. Suma un JWT cualquiera, que da 401.
    - `authentication-adapters`: salen los bloques del emisor de tokens y de renovación; quedan el de la contraseña, el de credenciales erróneas (ahora: no guarda ninguna sesión) y el de rutas públicas.
    - `no-secret-leak`: SA «Stored session», la clave no está en la base ni en los registros.
  - Comprueba: esas pruebas, `test/accounts/route-separation.e2e-spec.ts` sin cambios, y que `grep -rnE "AUTH_JWT|refresh_tokens|refreshToken" src test` solo encuentra migraciones, `staff-sessions-migration.e2e-spec.ts` y la comprobación de `auth-login` de que no hay `refreshToken`.

## 3. API: la sesión de la clienta

- [ ] 3.1 [accounts: infrastructure] Plazo y último uso (D11, D12).
  - Modifica en `src/accounts/infrastructure/`: `external/customer-authentication.options.ts` con su `.spec.ts` (exporta la constante de 365 días) y `persistence/typeorm-customer-session.store.ts` (`createSession` en el orden de D11 y `touchSession` con la sentencia de D12).
  - Modifica `test/accounts/customer-account.e2e-spec.ts`: el caso de los 30 días pasa a CA «Expired session» (justo a los 365 días), y se suma CA «Used for years» con el reloj de la prueba.
  - Modifica `test/accounts/last-sign-in.e2e-spec.ts`: DR «Using an open session», y dos usos seguidos en la misma hora, que no cambian la hora guardada.
  - Modifica `test/accounts/customer-auth-stores.e2e-spec.ts`: abrir una sesión borra las que llevan más de 365 días sin uso; usar la sesión de una cuenta que ya no existe no falla; y la prueba de concurrencia CA «Session used during a password reset»: 20 rondas de `touchSession` a la vez que `consume`, y 20 a la vez que `takeOverForGoogle`, sin ningún error y sin sesiones al final.
  - Comprueba: esas pruebas y la suite del paquete que ya corre en la última.

- [ ] 3.2 [shared: infrastructure] Migración de las sesiones abiertas (D11).
  - Crea `src/shared/infrastructure/database/migrations/1795600000002-ExtendCustomerSessions.ts` (plazo e índice) y `test/accounts/extend-customer-sessions-migration.e2e-spec.ts`. Modifica en `/docs/database.dbml` las notas de `expires_at` y `last_sign_in_at`, y agrega el índice.
  - Comprueba: la e2e nueva con CA «Sessions open on deploy day» y «Sessions already expired on deploy day», bajar con `undoUntil` y volver a subir; y `test/docs/dbml.e2e-spec.ts`.

- [ ] 3.3 [accounts: application, infrastructure] Salir de todos los dispositivos (D14).
  - Crea `src/accounts/application/use-cases/sign-out-customer-everywhere.use-case.ts` con su `.spec.ts`. Modifica `http/customer-auth.controller.ts` y el módulo de cuentas.
  - Modifica `test/accounts/customer-auth.e2e-spec.ts`: CA «Customer lost her phone», «Account that signs in with Google» y «Another account», y 401 sin sesión. Suma la ruta a `test/accounts/route-separation.e2e-spec.ts`.
  - Comprueba: esas pruebas.

- [ ] 3.4 [accounts: pruebas] El borrado cuenta desde el último uso.
  - Agrega en `test/accounts/last-sign-in.e2e-spec.ts` DR «Signed in long ago but still in use»: por SQL, `last_sign_in_at` de hace 400 días y `last_active_at` de la sesión de hace 2 horas; `GET /customer/me` con esa cookie; una pasada real (`app.get(RunRetentionUseCase).execute({ mode: 'APPLY', trigger: 'CLI' })`, como en `test/privacy/retention-concurrency.e2e-spec.ts`) no borra la cuenta. Una segunda cuenta igual, sin la visita, sí se borra. Sin cambios en el código de `privacy`.
  - Comprueba: esa prueba.

## 4. Panel

- [ ] 4.1 Cookie y lectura de la sesión (D8).
  - Modifica `src/lib/session.ts`: `Session` es `{ token, user, renewedAt }`; `readSession(raw)` ya no mira fechas y lee una cookie sin `renewedAt` como 0; `COOKIE_MAX_AGE_SECONDS` de 400 días; `saveSession(cookies, session)` reúne las opciones que hoy están en `src/pages/api/login.ts`, incluida la excepción `ADMIN_INSECURE_COOKIES`; `clearSession(cookies)`.
  - Modifica `src/lib/api-server.ts`: `callApi` acepta `timeoutMs`.
  - Crea `src/lib/current-session.ts` con los tres resultados de D8.
  - Modifica las pruebas `session.test.ts` (sale el caso vencido; entra la cookie del formato viejo, que se lee sin error) y `nav.test.ts` (sin `expiresAt`).
  - Comprueba: esas dos y `current-session.test.ts` con 200, 401, 404, 500, corte de red y más de 3 segundos.

- [ ] 4.2 Comprobar en cada pantalla (D8).
  - Modifica `src/middleware.ts` (comprobación, cookie una vez al día, `no-store` en las pantallas, `/api/logout` entre las rutas públicas), `src/pages/api/login.ts` y `src/middleware.test.ts`.
  - Comprueba: `middleware.test.ts` con AS «Session ended from another device», «Roles changed» (reescribe la cookie), «API restarting» y «Working for hours» (cookie escrita hace 9 horas: pasa y no se reescribe; hace 25 horas: se reescribe); `/login` con cookie muerta muestra la entrada y con cookie viva lleva al inicio; toda pantalla lleva `private, no-store`, también las redirecciones; `/api/*` y los archivos no llaman a `/auth/me` ni tocan la cookie.

- [ ] 4.3 Salir (D9).
  - Modifica `src/pages/api/logout.ts`, `src/pages/api/routes.test.ts`, `src/pages/login.astro` (muestra el aviso) y `LogoutButton.tsx`. Crea `src/components/comunes/SignOutDialog.tsx` y `src/lib/login-notices.ts`, con sus pruebas.
  - Agrega «Dispositivo» al glosario de `/.ux/standard/users.md` (celular o computadora con una sesión abierta; no usar «equipo», que es el personal) y la versión 0.6.0 en `/.ux/standard/CHANGELOG.md`.
  - Comprueba: `routes.test.ts` con los seis casos de la tabla de D9, entre ellos AS «Leaving this device without the API», y sin cookie; `SignOutDialog.test.tsx` con AS «Touched by mistake» (Volver y Escape), «Shared account» (el aviso), «Everywhere fails», «Everywhere with an ended session», el panel que no responde, botones apagados mientras envía y foco en «Volver»; `login-notices.test.ts` con un código desconocido.

- [ ] 4.4 Pruebas en navegador.
  - Crea `e2e/sesion.spec.ts` y súmala a los proyectos `escritorio` y `iphone` de `playwright.config.ts`.
  - Agrega en `STAFF` de `e2e/support/start-api.mjs` dos personas con rol Atención, una por proyecto (`sesion-escritorio@flows.local` y `sesion-iphone@flows.local`), y en `e2e/support/session.ts` la función `loginAs(email)`. No van en `AUTH`.
  - Son tres entradas por persona, sin reintentos (el límite es 5 por correo cada 15 minutos):
    1. Entra en un contexto. La cookie `clic_admin_session` vence en unos 400 días (es lo que prueba AS «Browser closed and opened again»: guardar y abrir otro contexto también conservaría una cookie sin duración). En otro contexto con esa cookie, abre `/pedidos` sin escribir la contraseña. El diálogo se abre a 360 × 740 (`page.setViewportSize`) sin desplazamiento horizontal.
    2. Entra en un segundo contexto y elige «Salir de todos mis dispositivos»: AS «Everywhere succeeds», con el aviso. En el primero, una pantalla que ya estaba abierta pide datos y va a la entrada: AS «Tab open when the session ends».
    3. Entra otra vez, abre «Pedidos» y elige «Salir de este dispositivo»: AS «Leaving this device». Toca «Atrás»: AS «Back after signing out».
  - Comprueba: la prueba nueva, y `auth.setup.ts` sin cambios.

## 5. Tienda

- [ ] 5.1 Cookie que se renueva (D13).
  - Modifica `src/lib/account-cookies.ts` (las cuatro piezas de D13 y los 400 días en `shopCookiesFrom`) y `src/middleware.ts`. Actualiza `account-cookies.test.ts` y `finish-sign-in.test.ts`. Suma los casos a `src/middleware.test.ts`.
  - Modifica `scripts/check-proxy.mjs`. La línea que exige `max-age=2592000` pasa a `max-age=34560000`; la constante `SESSION`, que imita a la API, queda igual. La API de mentira responde 401 a `GET /customer/me` si la cookie `cuenta` vale `vencida`, y `PUT /customer/me/password` con una cookie nueva.
  - Agrega a ese script tres casos sobre la tienda construida, porque la prueba del middleware usa un frasco de cookies falso y no puede ver quién gana: `/cuenta/datos` con 200 trae una sola cookie `cuenta`, de 400 días; con 401, una sola, borrada (SAP «Cookie removed by the same visit»); al cambiar la contraseña, una sola, la nueva (SAP «Cookie replaced by the same visit»).
  - Comprueba: `account-cookies.test.ts` con las rutas que renuevan y las que no (`/cuenta`, `/cuenta/`, `/cuenta/pedidos`, `/carrito`, `/pedido/<id>`, `/p/<slug>`; no `/`, `/catalogo`, `/cuentas`, `/pedido/<id>/vivo`); `middleware.test.ts` con SAP «Cookie renewed by a visit» y «Catalog with a session», y que sin cookie ninguna página la crea; SAP «Cookie attributes behind the proxy» en el script. SAP «Catalog without a cookie» ya tiene prueba y no cambia.

- [ ] 5.2 Cerrar sesión en todos mis dispositivos (D14).
  - Modifica `src/lib/account-api.ts` (`signOutEverywhere`), `src/lib/account-notices.ts` (los tres códigos de D14), `src/pages/cuenta/salir.astro`, `src/pages/cuenta/datos.astro` y `src/test/api-stub.ts`.
  - `salir.astro` usa `clearSignedInCookies` y lee `todos` dentro de un `try/catch`. Corrige su comentario: la sesión ya no vence sola a los 30 días.
  - `datos.astro` muestra la tarjeta al final, también a una cuenta de Google, y solo el aviso `salir-todos-error`, arriba y en las dos ramas (con cuenta y sin poder abrirla).
  - Comprueba en `src/pages/account-home.test.ts`: los `POST` sin cuerpo que ya prueba siguen igual; los tres casos de la tabla de D14, y sin cookie (no llama a la API); SAP «API down while signing out everywhere» y «Session already ended while signing out everywhere».
  - SAP «Cross-site sign-out everywhere» se prueba en `scripts/check-proxy.mjs`, que ya exige 403 en `/cuenta/salir`: suma un envío con `todos=si`. El contenedor de pruebas no corre la protección de origen de Astro. `account-origin.test.ts` sigue en verde con el formulario nuevo.

- [ ] 5.3 Privacidad.
  - Modifica `src/pages/privacidad.astro` y `src/pages/privacy.test.ts`: la sección «Tu sesión en este navegador» con los textos de D14, antes de «Los pedidos que recuerda tu navegador»; y «Si no usas tu cuenta en N días» en lugar de «Si no entras a tu cuenta en N días». El «un año» va escrito: no sale de la ruta de plazos.
  - Comprueba: SAP «Reading about the session» y las pruebas que ya existen de esa página.

- [ ] 5.4 Prueba en navegador.
  - Crea `e2e/long-session.spec.ts` y suma `long-session` a `MOBILE` en `playwright.config.ts`; si no, ningún proyecto la corre.
  - Modifica `e2e/support/orders.ts`: `createAccount` devuelve `{ email, password }` (quien ya la usa no cambia) y se agrega `signIn(page, { email, password })`.
  - Cubre, con una cuenta y una entrada más: crea la cuenta y completa el perfil, que «Mis datos» exige; la cookie `cuenta` vence en unos 400 días; entra en un segundo contexto; SAP «Signed out of two phones»; y «Mis datos» a 360 px sin desplazamiento horizontal y con botones de 44 px o más.
  - Comprueba: la prueba nueva.

## 6. Despliegue, scripts y documentos

- [ ] 6.1 Quitar las variables (D10).
  - Modifica `docker-compose.prod.yml`, `docker-compose.coolify.yml`, `deploy/.env.example`, `deploy/install.sh`, `e2e/load/docker-compose.yml` y `README.md`.
  - Comprueba, los tres con salida 0:
    - `docker compose -p t1 --env-file .local/ensayo/local.env -f docker-compose.prod.yml config -q`
    - `SHOP_DOMAIN=tienda.test ADMIN_DOMAIN=panel.test INITIAL_MANAGER_EMAIL=gerente@example.com docker compose -p t2 -f docker-compose.coolify.yml config -q`
    - `docker compose -p t3 -f e2e/load/docker-compose.yml config -q`

- [ ] 6.2 Documentos.
  - Modifica `docs/operacion.md` en las cinco secciones que nombra D10. La 11 lleva los pasos y la tabla de «Vuelta atrás» de `design.md`, y deja de decir que la única salida es restaurar la copia. La 14 suma «Si se pierde un celular».
  - Modifica `services/api/ARCHITECTURE.md`: sección 19 (la sesión de clienta y las dos menciones de `last_sign_in_at`, con la regla «cuenta antes que sesiones»), sección 21 y una sección nueva, «Patrón: sesión del personal».
  - En `deploy/.env.example` corrige el comentario de `RETENTION_IDLE_ACCOUNT_DAYS`: son días sin uso, y no cambian cuánto dura la sesión.
  - Anota en `openspec/ROADMAP.md`, dentro de «Lo que sigue», la sesión larga y que el dueño quiere avisos por navegador: se proponen con la parte 3, salir los apaga en ese dispositivo y no llevan nombre ni teléfono.
  - Comprueba: cada comando de `docs/operacion.md` que cambió corre en el stack local durante 7.2.

- [ ] 6.3 La carga de fotos sale al terminar (D10).
  - Modifica `scripts/lib/seed-photos.mjs` (`logout(ctx)`: por el panel, `POST /api/logout`; directo, `POST /auth/logout`), `scripts/seed-photos.mjs` (la llama al terminar, también si falló; si salir falla, solo avisa) y `scripts/lib/seed-photos.test.mjs`.
  - Comprueba: esa prueba, por el panel y directo contra la API.

## 7. Cierre (quien coordina)

- [ ] 7.1 Correr todo una vez, todo en 0. Arreglar lo que falle.
  - `pnpm check:full`; la tienda construida con `SITE_URL=https://tienda.example.bo` y `pnpm --dir apps/shop check:proxy`.
  - `grep -rnE "AUTH_JWT|JWTKEY" --exclude-dir={node_modules,dist,.git,openspec,.local} --exclude=.env .` solo encuentra la nota de vuelta atrás de `docs/operacion.md`.

- [ ] 7.2 Probar en el stack local, sin borrar datos.
  - Antes: copia de la base. Guardar las tres imágenes de ahora con la etiqueta `antes-sesion-larga`. Dejar abierta una sesión de clienta. Reconstruir API, panel y tienda.
  - Comprueba en la tienda: esa clienta sigue dentro y su cookie pasa a 400 días; «Cerrar sesión en todos mis dispositivos» cierra dos navegadores.
  - Comprueba en el panel: la sesión vieja pide entrar una sola vez; después de 20 minutos se abre otra pantalla sin pedir contraseña; reiniciar la API no saca a nadie; «Salir de todos mis dispositivos» cierra dos navegadores; los pedidos, productos y fotos son los mismos que antes.
  - Ensaya la vuelta atrás con los pasos de `design.md`: dos `migration:revert`, las imágenes guardadas, entrar al panel viejo y abrir la tienda. Después vuelve a la versión nueva y comprueba que los pedidos siguen.

- [ ] 7.3 Revisión de pantallas: `ux-check` sobre lo cambiado, con 0 hallazgos, e informe en `.ux/reports/long-sessions.md`.

## Workflow follow-up

- Guardar en la rama local `dev`. Sin subir ni abrir PR hasta que el dueño lo pida.
- La corrida de 7.1 cierra también la tarea 8.4 de `live-order`, si ese change sigue abierto: es la misma corrida sobre el mismo código.
- Archivar cuando el dueño lo pida o antes de publicar.
- Al publicar: avisar al equipo que entrará una vez más. Las clientas no tienen que hacer nada.
