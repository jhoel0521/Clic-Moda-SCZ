# Tasks

## Cómo se ejecutan

- **Dónde.** En los grupos 1 y 2, las rutas van desde `services/api/`; en el 3, desde `apps/admin/`; en el resto, desde la raíz. Las que empiezan con `/` van siempre desde la raíz del repositorio. D1 a D10 son secciones de `design.md`.
- **Escenarios.** Se citan por su nombre en inglés y su spec: SA (`staff-auth`) y AS (`admin-session`). Cada prueba lleva el suyo en el nombre.
- **Una sola prueba al final.** Quien hace una tarea escribe el código y sus pruebas, pero no las corre ni hace commits. «Comprueba» dice qué prueba demuestra la tarea; todas se corren juntas en 5.1.
- **Orden.** API (1 y 2), panel (3) y despliegue con documentos (4) no comparten archivos y pueden ir a la vez. Dentro de cada grupo, en orden. El 5 va al final y lo hace quien coordina.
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

## 3. Panel

- [ ] 3.1 Cookie y lectura de la sesión (D8).
  - Modifica `src/lib/session.ts` (`Session` sin `expiresAt`, `COOKIE_MAX_AGE_SECONDS` de 400 días, `saveSession` y `clearSession`) y `src/lib/api-server.ts` (límite de tiempo opcional). Crea `src/lib/current-session.ts`: de la cookie y la respuesta de `/auth/me` sale `activa`, `cerrada` o `sin comprobar`. Con sus pruebas.
  - Comprueba: `current-session.test.ts` con 200, 401, 500, corte de red y más de 3 segundos; y una cookie del formato viejo, que se lee sin error.

- [ ] 3.2 Comprobar en cada pantalla (D8).
  - Modifica `src/middleware.ts`, `src/pages/api/login.ts` y `src/middleware.test.ts`.
  - Comprueba: `middleware.test.ts` con AS «Session ended from another device», «Roles changed» y «API restarting»; `/login` con cookie muerta muestra la entrada y con cookie viva lleva al inicio; `/api/*` y los archivos no llaman a `/auth/me` ni tocan la cookie.

- [ ] 3.3 Salir (D9).
  - Modifica `src/pages/api/logout.ts` y `src/pages/api/routes.test.ts`. Crea `src/components/comunes/SignOutDialog.tsx` con su prueba y modifica `LogoutButton.tsx`.
  - Comprueba: `routes.test.ts` con los seis casos de la tabla de D9; `SignOutDialog.test.tsx` con AS «Touched by mistake», «Everywhere fails», botones apagados mientras envía y foco en «Volver».

- [ ] 3.4 Pruebas en navegador.
  - Crea `e2e/sesion.spec.ts` y súmala a los proyectos `escritorio` y `iphone` de `playwright.config.ts`. Agrega en `e2e/support/start-api.mjs` y `session.ts` dos personas propias de esta prueba, una por proyecto.
  - Cubre: AS «Browser closed and opened again» (otro contexto con la cookie guardada), «Leaving this device», «Everywhere succeeds» con dos contextos, «Tab open when the session ends», y que el diálogo cabe a 360 px sin desplazamiento horizontal.
  - Usa como máximo 4 entradas por persona y corrida (límite de 5 por correo cada 15 minutos) y nunca las sesiones compartidas de `auth.setup.ts`.
  - Comprueba: la prueba nueva, y `auth.setup.ts` sin cambios.

## 4. Despliegue y documentos

- [ ] 4.1 Quitar las variables (D10).
  - Modifica `docker-compose.prod.yml`, `docker-compose.coolify.yml`, `deploy/.env.example`, `deploy/install.sh`, `e2e/load/docker-compose.yml` y `README.md`.
  - Comprueba: `docker compose config` de los tres archivos no falla, y `grep -rn "AUTH_JWT\|JWTKEY"` fuera de `openspec/` no encuentra nada.

- [ ] 4.2 Documentos.
  - Modifica `docs/operacion.md` (pasos 13 y 14, «Si se pierde un celular», variables de Coolify y vuelta atrás) y `services/api/ARCHITECTURE.md` (sección 19 y una nueva, «Patrón: sesión del personal»).
  - Anota en `openspec/ROADMAP.md`, dentro de «Lo que sigue», la sesión larga y que el dueño quiere avisos por navegador: se proponen con la parte 3, salir los apaga en ese equipo y no llevan nombre ni teléfono.
  - Comprueba: cada comando de `docs/operacion.md` que cambió corre en el stack local durante 5.2.

## 5. Cierre (quien coordina)

- [ ] 5.1 Correr todo una vez: `pnpm check:full`, la tienda construida con `SITE_URL` y `check:proxy`, todo en 0. Arreglar lo que falle.

- [ ] 5.2 Probar en el stack local, sin borrar datos.
  - Antes: copia de la base. Reconstruir API y panel.
  - Comprueba: la sesión vieja pide entrar una sola vez; después de 20 minutos se abre otra pantalla sin pedir contraseña; reiniciar la API no saca a nadie; «Salir de todos mis equipos» cierra dos navegadores; los pedidos, productos y fotos son los mismos que antes.

- [ ] 5.3 Revisión de pantallas: `ux-check` sobre lo cambiado, con 0 hallazgos, e informe en `.ux/reports/staff-long-session.md`.

## Workflow follow-up

- Guardar en la rama local `dev`. Sin subir ni abrir PR hasta que el dueño lo pida.
- La corrida de 5.1 cierra también la tarea 8.4 de `live-order`, si ese change sigue abierto: es la misma corrida sobre el mismo código.
- Archivar cuando el dueño lo pida o antes de publicar.
- Al publicar: avisar al equipo que entrará una vez más.
