# Tasks

## Cómo se ejecutan

- **Dónde.** En los grupos 1, 2 y 3, las rutas van desde `services/api/`; en el 4, desde `apps/admin/`; en el 5, desde `apps/shop/`; en el resto, desde la raíz. Las que empiezan con `/` van siempre desde la raíz del repositorio. D1 a D14 son secciones de `design.md`.
- **Escenarios.** Se citan por su nombre en inglés y su spec: SA (`staff-auth`), AS (`admin-session`), CA (`customer-accounts`), DR (`data-retention`) y SAP (`shop-account-pages`). Cada prueba lleva el suyo en el nombre.
- **Una sola prueba al final.** Quien hace una tarea escribe el código y sus pruebas, pero no las corre ni hace commits. «Comprueba» dice qué prueba demuestra la tarea; todas se corren juntas en 7.1.
- **Orden.** La API va en orden: 1, 2 y 3, porque comparten `docs/database.dbml`. El panel (4), la tienda (5) y el despliegue con documentos (6) no comparten archivos con la API ni entre sí y pueden ir a la vez. Dentro de cada grupo, en orden. El 7 va al final y lo hace quien coordina.
- **Lint.** Máximo 25 líneas por función, también en pruebas. `domain` no importa frameworks y `application` solo `@nestjs/common`.
- **Pantallas.** Antes de tocar HTML, CSS o JavaScript de cliente: skill `modern-web-guidance` y `.ux/standard/`.
- **Si una tarea choca con el código o con `design.md`,** quien la hace se detiene e informa.

## 1. API: la sesión en la base

- [ ] 1.1 [identity: domain] Entidad y puerto (D3, D5).
  - Crea en `src/identity/domain/`: `entities/staff-session.entity.ts` con su `.spec.ts` y `staff-sessions.repository.port.ts`. Exporta `STAFF_SESSION_IDLE_MS` (90 días) y `RENEW_AFTER_MS` (1 hora). Modifica `users.repository.port.ts` (`replacePassword`).
  - Comprueba: `staff-session.entity.spec.ts` con el plazo justo antes y justo en los 90 días, y la renovación a los 59 y a los 60 minutos.

- [ ] 1.2 [shared: infrastructure; identity: infrastructure] Migración y entidad (D4).
  - Crea `src/shared/infrastructure/database/migrations/1795600000001-CreateStaffSessions.ts`, `src/identity/infrastructure/persistence/staff-session.orm-entity.ts` y `test/identity/staff-sessions-migration.e2e-spec.ts`. Modifica `/docs/database.dbml`.
  - Comprueba: la e2e nueva (sube, baja con `undoUntil` y vuelve a subir; borrar a la persona borra sus sesiones) y `test/docs/dbml.e2e-spec.ts`.

- [ ] 1.3 [identity: infrastructure, testing] Repositorio de sesiones (D3, D6).
  - Crea `typeorm-staff-sessions.repository.ts` en `src/identity/infrastructure/persistence/`; en `src/identity/testing/`, `in-memory-staff-sessions.repository.ts` y `staff-sessions-repository.contract.ts`; y `test/identity/typeorm-staff-sessions.repository.e2e-spec.ts`.
  - El contrato cubre: abrir y encontrar; `open` con otra huella de contraseña da `false` y no guarda; renovar nunca atrasa la hora; cerrar una deja las demás; `closeAllOf` no toca las de otra persona; abrir borra las vencidas.
  - Comprueba: el contrato contra el falso y contra Postgres.

- [ ] 1.4 [identity: infrastructure, testing] Cambiar la contraseña cierra las sesiones (D6).
  - Modifica `typeorm-users.repository.ts` (`replacePassword`: primero `persist`, después borra las sesiones, en una transacción), `in-memory-users.repository.ts` y `users-repository.contract.ts`.
  - Comprueba: el contrato, y en `typeorm-staff-sessions.repository.e2e-spec.ts` la prueba de concurrencia SA «Sign-in at the same time»: 20 rondas de `open` y `replacePassword` a la vez terminan sin ninguna sesión.

- [ ] 1.5 [identity: application, testing] Claves y casos de uso (D5).
  - Crea `ports/staff-session-keys.port.ts`, `use-cases/sign-out-staff.use-case.ts`, `use-cases/sign-out-staff-everywhere.use-case.ts`, sus `.spec.ts` y `testing/fake-staff-session-keys.ts`.
  - Modifica `authenticate-staff.use-case.ts`, `authenticate-staff.result.ts` (sin `refreshToken`), `reset-password.use-case.ts` y sus pruebas. Si `open` da `false`, lanza `InvalidCredentialsError`.
  - Borra `ports/access-token-issuer.port.ts`, `testing/fake-access-token-issuer.ts` y `STAFF_SESSION_MAX_SECONDS`.
  - Comprueba: los `.spec.ts` de los cuatro casos de uso.

## 2. API: entrar, usar y salir

- [ ] 2.1 [identity: infrastructure] Leer la sesión de cada petición (D2, D3).
  - Crea `http/staff-session-auth.provider.ts` y `external/staff-session-keys.ts`, con sus `.spec.ts`. Modifica `external/authentication.options.ts` (sin `accessToken` ni `refreshToken`) e `identity.module.ts` (importa `ClockModule`).
  - Borra `http/staff-jwt-auth.provider.ts`, `external/authentication-access-token-issuer.ts`, las tres piezas de tokens de renovación de `persistence/` y `test/identity/typeorm-refresh-token.store.e2e-spec.ts`.
  - Comprueba: `staff-session-auth.provider.spec.ts` con SA «Renewal fails» y «Altered key» (no renueva), persona sin roles, sesión vencida, clave con otro prefijo y que dos peticiones en la misma hora escriben una sola vez.

- [ ] 2.2 [identity: infrastructure] Rutas de salida (D7).
  - Modifica `http/auth.controller.ts` y `http/login.dto.ts`.
  - Crea `test/identity/staff-session.e2e-spec.ts` con reloj controlado: SA «Used for months», «Unused for 90 days», «API restarted» (cierra y abre otra aplicación contra la misma base), «Key used after signing out», «Another device stays signed in», «Lost phone», «Other people unaffected» y «Password changed».
  - Comprueba: esa e2e.

- [ ] 2.3 [shared: infrastructure; identity: pruebas] Variables y pruebas existentes (D10).
  - Modifica `src/shared/infrastructure/config/env.schema.ts`, `src/authentication/authentication-root.module.ts`, `.env.example` y las pruebas que nombran `AUTH_JWT_*`: `env.schema.spec.ts`, `media-config.spec.ts`, `conversation-worker.spec.ts`, `customer-oidc.resolver.spec.ts`, `test/config.e2e-spec.ts` y `test/support/test-db.ts`.
  - Reescribe los casos de JWT y de renovación en `auth-login`, `authentication-adapters`, `roles-guard` y `no-secret-leak` (SA «Stored session»: la clave no está en la base ni en los registros).
  - Comprueba: esas pruebas, `test/accounts/route-separation.e2e-spec.ts` sin cambios, y que `grep -rnE "AUTH_JWT|refresh_tokens|refreshToken" src test` solo encuentra las migraciones.

## 3. API: la sesión de la clienta

- [ ] 3.1 [accounts: infrastructure] Plazo y último uso (D11, D12).
  - Modifica en `src/accounts/infrastructure/`: `external/customer-authentication.options.ts` con su `.spec.ts` (exporta la constante de 365 días) y `persistence/typeorm-customer-session.store.ts`.
  - Modifica `test/accounts/customer-account.e2e-spec.ts`: el caso de los 30 días pasa a CA «Expired session» (365 días y 61 minutos), y se suma CA «Used for years» con el reloj de la prueba. Modifica `test/accounts/last-sign-in.e2e-spec.ts`: DR «Using an open session» y dos usos en la misma hora, que escriben una sola vez.
  - Modifica `test/accounts/customer-auth-stores.e2e-spec.ts`: abrir una sesión borra las que llevan más de 365 días sin uso, y usar una sesión de una cuenta que ya no existe no falla.
  - Comprueba: esas pruebas y la suite del paquete que ya corre en la última.

- [ ] 3.2 [shared: infrastructure] Migración de las sesiones abiertas (D11).
  - Crea `src/shared/infrastructure/database/migrations/1795600000002-ExtendCustomerSessions.ts` y `test/accounts/extend-customer-sessions-migration.e2e-spec.ts`. Modifica en `/docs/database.dbml` las notas de `expires_at` y `last_sign_in_at`.
  - Comprueba: la e2e nueva con CA «Sessions open on deploy day» y «Sessions already expired on deploy day», bajar con `undoUntil` y volver a subir; y `test/docs/dbml.e2e-spec.ts`.

- [ ] 3.3 [accounts: application, infrastructure] Salir de todos los equipos (D14).
  - Crea `src/accounts/application/use-cases/sign-out-customer-everywhere.use-case.ts` con su `.spec.ts`. Modifica `http/customer-auth.controller.ts` y el módulo de cuentas.
  - Modifica `test/accounts/customer-auth.e2e-spec.ts`: CA «Customer lost her phone», «Account that signs in with Google» y «Another account», y 401 sin sesión. Suma la ruta a `test/accounts/route-separation.e2e-spec.ts`.
  - Comprueba: esas pruebas.

- [ ] 3.4 [privacy: pruebas] El borrado cuenta desde el último uso.
  - Agrega en `test/privacy/sql-retention.repository.e2e-spec.ts` DR «Signed in long ago but still in use»: la cuenta se usa por la API con una sesión abierta y la pasada no la borra. Sin cambios en el código de `privacy`.
  - Comprueba: esa prueba.

## 4. Panel

- [ ] 4.1 Cookie y lectura de la sesión (D8).
  - Modifica `src/lib/session.ts` (`Session` sin `expiresAt`, `COOKIE_MAX_AGE_SECONDS` de 400 días, `saveSession` y `clearSession`) y `src/lib/api-server.ts` (límite de tiempo opcional). Crea `src/lib/current-session.ts`: de la cookie y la respuesta de `/auth/me` sale `activa`, `cerrada` o `sin comprobar`. Con sus pruebas.
  - Comprueba: `current-session.test.ts` con 200, 401, 500, corte de red y más de 3 segundos; y una cookie del formato viejo, que se lee sin error.

- [ ] 4.2 Comprobar en cada pantalla (D8).
  - Modifica `src/middleware.ts`, `src/pages/api/login.ts` y `src/middleware.test.ts`.
  - Comprueba: `middleware.test.ts` con AS «Session ended from another device», «Roles changed» y «API restarting»; `/login` con cookie muerta muestra la entrada y con cookie viva lleva al inicio; `/api/*` y los archivos no llaman a `/auth/me` ni tocan la cookie.

- [ ] 4.3 Salir (D9).
  - Modifica `src/pages/api/logout.ts` y `src/pages/api/routes.test.ts`. Crea `src/components/comunes/SignOutDialog.tsx` con su prueba y modifica `LogoutButton.tsx`.
  - Comprueba: `routes.test.ts` con los seis casos de la tabla de D9; `SignOutDialog.test.tsx` con AS «Touched by mistake», «Everywhere fails», botones apagados mientras envía y foco en «Volver».

- [ ] 4.4 Pruebas en navegador.
  - Crea `e2e/sesion.spec.ts` y súmala a los proyectos `escritorio` y `iphone` de `playwright.config.ts`. Agrega en `e2e/support/start-api.mjs` y `session.ts` dos personas propias de esta prueba, una por proyecto.
  - Cubre: AS «Browser closed and opened again» (otro contexto con la cookie guardada), «Leaving this device», «Everywhere succeeds» con dos contextos, «Tab open when the session ends», y que el diálogo cabe a 360 px sin desplazamiento horizontal.
  - Usa como máximo 4 entradas por persona y corrida (límite de 5 por correo cada 15 minutos) y nunca las sesiones compartidas de `auth.setup.ts`.
  - Comprueba: la prueba nueva, y `auth.setup.ts` sin cambios.

## 5. Tienda

- [ ] 5.1 Cookie que se renueva (D13).
  - Modifica `src/lib/account-cookies.ts` (400 días para `cuenta`; una función que diga si una ruta la renueva; otra que borre las tres cookies al salir) y `src/middleware.ts`. Actualiza `account-cookies.test.ts` y `finish-sign-in.test.ts`. Suma los casos a `src/middleware.test.ts`.
  - Comprueba: SAP «Cookie attributes behind the proxy», «Cookie renewed by a visit», «Cookie removed by the same visit» (salir, 401 y cambio de contraseña) y «Catalog with a session»; sin cookie, ninguna página la crea.

- [ ] 5.2 Cerrar sesión en todos mis equipos (D14).
  - Modifica `src/lib/account-api.ts` (`signOutEverywhere`), `src/lib/account-notices.ts` (`salir-todos-error`), `src/pages/cuenta/salir.astro`, `src/pages/cuenta/datos.astro` y `src/test/api-stub.ts`.
  - En «Mis datos», una tarjeta al final: título «¿Perdiste un teléfono?», una línea que explica qué hace y el botón secundario «Cerrar sesión en todos mis equipos». El aviso de error va arriba, también cuando la cuenta no se pudo abrir.
  - Corrige el comentario de `salir.astro` que dice que la sesión vence a los 30 días.
  - Comprueba: los tres casos de la tabla de D14, SAP «Cross-site sign-out everywhere» y que una cuenta de Google también ve la tarjeta.

- [ ] 5.3 Privacidad.
  - Modifica `src/pages/privacidad.astro` y `src/pages/privacy.test.ts`: una sección «Tu sesión en este navegador» y «Si no usas tu cuenta en N días» en lugar de «Si no entras a tu cuenta en N días».
  - Comprueba: SAP «Reading about the session» y las pruebas que ya existen de esa página.

- [ ] 5.4 Prueba en navegador.
  - Crea `e2e/long-session.spec.ts` con los ayudantes que ya usa `live-order-account.spec.ts`.
  - Cubre: SAP «Signed out of two phones» con dos contextos, la cookie de 400 días y «Mis datos» a 360 px sin desplazamiento horizontal y con botones de 44 px.
  - Comprueba: la prueba nueva.

## 6. Despliegue y documentos

- [ ] 6.1 Quitar las variables (D10).
  - Modifica `docker-compose.prod.yml`, `docker-compose.coolify.yml`, `deploy/.env.example`, `deploy/install.sh`, `e2e/load/docker-compose.yml` y `README.md`.
  - Comprueba: `docker compose config` de los tres archivos no falla, y `grep -rn "AUTH_JWT\|JWTKEY"` fuera de `openspec/` no encuentra nada.

- [ ] 6.2 Documentos.
  - Modifica `docs/operacion.md` (pasos 13 y 14, «Si se pierde un celular», variables de Coolify y vuelta atrás) y `services/api/ARCHITECTURE.md` (sección 19, las dos menciones de `last_sign_in_at` y una sección nueva, «Patrón: sesión del personal»). En `deploy/.env.example` corrige el comentario de `RETENTION_IDLE_ACCOUNT_DAYS`: son días sin uso.
  - Anota en `openspec/ROADMAP.md`, dentro de «Lo que sigue», la sesión larga y que el dueño quiere avisos por navegador: se proponen con la parte 3, salir los apaga en ese equipo y no llevan nombre ni teléfono.
  - Comprueba: cada comando de `docs/operacion.md` que cambió corre en el stack local durante 7.2.

## 7. Cierre (quien coordina)

- [ ] 7.1 Correr todo una vez: `pnpm check:full`, la tienda construida con `SITE_URL` y `check:proxy`, todo en 0. Arreglar lo que falle.

- [ ] 7.2 Probar en el stack local, sin borrar datos.
  - Antes: copia de la base. Dejar abierta una sesión de clienta. Reconstruir API, panel y tienda.
  - Comprueba en la tienda: esa clienta sigue dentro y su cookie pasa a 400 días; «Cerrar sesión en todos mis equipos» cierra dos navegadores.
  - Comprueba en el panel: la sesión vieja pide entrar una sola vez; después de 20 minutos se abre otra pantalla sin pedir contraseña; reiniciar la API no saca a nadie; «Salir de todos mis equipos» cierra dos navegadores; los pedidos, productos y fotos son los mismos que antes.

- [ ] 7.3 Revisión de pantallas: `ux-check` sobre lo cambiado, con 0 hallazgos, e informe en `.ux/reports/long-sessions.md`.

## Workflow follow-up

- Guardar en la rama local `dev`. Sin subir ni abrir PR hasta que el dueño lo pida.
- La corrida de 7.1 cierra también la tarea 8.4 de `live-order`, si ese change sigue abierto: es la misma corrida sobre el mismo código.
- Archivar cuando el dueño lo pida o antes de publicar.
- Al publicar: avisar al equipo que entrará una vez más. Las clientas no tienen que hacer nada.
