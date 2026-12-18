# Revisión consolidada: long-sessions, ronda 1

- **Qué se revisó:** `openspec/changes/long-sessions/` (`proposal.md`, `design.md`, `tasks.md` y las 5 specs), contrastado con el código.
- **Commit:** `4c88edc` (rama `dev`). **Fecha:** 2026-12-17.
- **Revisores:** 12 en Sonnet, todos terminaron. Consolidó uno solo, que comprobó en el plan y en el código cada mayor aceptado.

## Resumen

El diseño sirve: `ApiKeyProvider` existe y permite lo que dice D2 (`api-key.provider.js:42,58-83`), y D6 hace lo que promete. No hay bloqueantes.
Hay que corregir el plan antes de construir. Los dos riesgos reales son un bloqueo mutuo en la base (LS-01) y una sesión que revive al devolver los roles (LS-02). La vuelta atrás tampoco tiene comandos (LS-03).
El resto son huecos de ejecución: cómo extender el proveedor, cómo armar el módulo, pruebas en archivos o proyectos donde no pueden correr, y comprobaciones que fallan por diseño en 7.1.
Para el dueño quedan 2 decisiones. Ninguna toca lo que él fijó.

**Conteo sin duplicados:** 0 bloqueantes, 15 mayores, 26 menores. 2 decisiones para el dueño y 5 descartados (87 hallazgos en bruto).

## Revisores

| # | Foco | Terminó | No leyó, según él mismo |
|---|---|---|---|
| 01 | API del personal | sí | specs `customer-accounts` y `shop-account-pages` |
| 02 | API de clientas | sí | specs `admin-session`, `staff-auth` y `shop-account-pages` |
| 03 | Panel | sí | las 4 specs ajenas al panel; `e2e/load/k6/lib.js` |
| 04 | Tienda | sí | specs `staff-auth`, `admin-session` y `data-retention`; algunas pruebas de páginas |
| 05 | Seguridad | sí | nada del plan |
| 06 | Fallas y publicación | sí | de `docker-compose.prod.yml`, solo la línea 99 |
| 07 | Construir en orden | sí | el paquete `@nestjs/authentication`. Dio D2 por «no comprobado»; lo comprobé yo |
| 08 | Escenarios y pruebas | sí | nada del plan |
| 09 | Lectura ingenua | sí | código (a propósito) |
| 10 | Estructura de specs | sí | las specs vigentes, solo en parte; código, solo `client-api.ts` |
| 11 | Alcance | sí | no encontró `ApiKeyProvider`, que sí existe |
| 12 | Experiencia | sí | de `privacidad.astro`, solo la línea 94; de `components.md`, solo la línea 3 |

## Hallazgos mayores

### LS-01. El último uso de la cuenta se bloquea contra cambiar la contraseña y tomar la cuenta con Google
- **Dónde:** `design.md:180-191` (D12), tarea 3.1.
- **Qué falla:** `touchSession` bloquea primero la sesión y después la cuenta. `consume` y `takeOverForGoogle` lo hacen al revés. Si coinciden, Postgres aborta una de las dos (`40P01`). Si aborta el cambio de contraseña, la clienta recibe un 500.
- **Prueba:** `typeorm-password-resets.repository.ts:66-70` y `typeorm-customer-accounts.repository.ts:117-118,236-238` actualizan la cuenta y después borran sesiones. Solo `delete()` (`:183-185`) va en el orden de D12. La frase de `design.md:191` es falsa.
- **Arreglo elegido:** que la parte de la cuenta no espere: `UPDATE customer_accounts SET last_sign_in_at = $2 WHERE id IN (SELECT a.id FROM customer_accounts a JOIN touched t ON a.id::text = t.user_id WHERE a.last_sign_in_at < $2 FOR UPDATE OF a SKIP LOCKED)`. La sentencia no está probada.
  - Se cambia en un solo sitio y cubre caminos futuros. Saltar una anotación atrasa el último uso como mucho una hora, contra un plazo de 365 días.
  - Se descarta reordenar los otros caminos (06): toca dos repositorios, y cualquier camino nuevo puede volver a invertir el orden.
  - Hay que cambiar la frase de D12 y sumar a 3.1 una prueba de `consume` y `touchSession` a la vez, repetida, sin error.
- **De:** 02, 06.

### LS-02. Quitar todos los roles no cierra las sesiones, y al devolverlos la clave vieja vuelve a servir
- **Dónde:** `design.md:58`; `staff-auth/spec.md` no tiene ningún requisito para este caso; las tareas no tocan `assign-roles`.
- **Qué falla:** `findKey` rechaza a quien no tiene roles, pero la fila sigue. Si se le devuelven los roles, el equipo que se llevó entra otra vez, durante 90 días sin uso.
- **Prueba:** `assign-roles.use-case.ts:39-45` aplica el cambio sin tocar sesiones; `staff-jwt-auth.provider.ts:22` solo rechaza.
- **Arreglo:** en `AssignRolesUseCase`, si los roles nuevos quedan vacíos, llamar a `closeAllOf(userId)` después de `applyChange`. No hace falta la misma transacción: mientras tanto, `findKey` ya rechaza. Sumarlo a 1.5 y agregar a `staff-auth` «Requirement: Removing every role ends the sessions» con el escenario «Roles removed and given back».
- **De:** 05.

### LS-03. La vuelta atrás no dice con qué comandos ni en qué orden
- **Dónde:** `design.md:235`, tarea 7.2.
- **Qué falla:** «deshacer las dos migraciones» no está en ningún flujo, porque `install.sh` y Coolify solo corren `migration:run`. La versión vieja sin `refresh_tokens` falla al entrar. `docs/operacion.md:159,168` dice que la única salida es restaurar la copia, y eso pierde los pedidos posteriores.
- **Prueba:** `deploy/lib.sh:139`, `docker-compose.coolify.yml:83`, `services/api/package.json:30` (`migration:revert` existe).
- **Arreglo:** escribir los pasos en «Vuelta atrás» y en 6.2:
  1. Con la imagen nueva: `compose run --rm api node node_modules/typeorm/cli.js migration:revert -d dist/shared/infrastructure/database/data-source.js` dos veces (primero 0002, luego 0001).
  2. `git checkout <anterior>` y `sudo deploy/install.sh`.
  3. En Coolify, el mismo comando en la terminal del contenedor antes de volver a desplegar el commit anterior.
  4. Sumar a 7.2 un ensayo de la vuelta sobre la copia local, con una entrada al panel viejo.
- **De:** 06.

### LS-04. D2 no dice cómo renovar después de comprobar el secreto ni qué reloj decide el vencimiento
- **Dónde:** `design.md:56-69`, tarea 2.1.
- **Qué falla:** `findKey` solo recibe el id y no puede saber si el secreto es bueno. El vencimiento se decide con `this.now()`, que por defecto es `Date.now`, así que las e2e con reloj controlado de 2.2 fallarían.
- **Prueba:** `api-key.provider.js:42` (`now = Date.now`), `:71-80` (compara y vence dentro de `authenticate`), `:81` (la sesión solo lleva `keyId` y `expiresAt`).
- **Arreglo:** en D2 y 2.1:
  - `StaffSessionAuth` llama a `super({ prefix: 'staff', now: () => clock.now().getTime() })`.
  - `findKey` devuelve `expiresAt = lastUsedAt + 90 días`.
  - Se sobrescribe `authenticate`: llama a `super.authenticate()` y, si devuelve resultado y `needsRenewal`, hace `renew(keyId, now)` en un `try/catch` que registra un aviso. El último uso se obtiene de la fila leída o de `expiresAt − 90 días`.
- **De:** 01.

### LS-05. Nadie dice cómo se arma `identity.module.ts`, el controlador ni quién calcula `expiresInSeconds`
- **Dónde:** tareas 1.5, 2.1 y 2.2; `design.md:87-103,118`.
- **Qué falla:** 2.1 solo dice «importa `ClockModule`». El módulo hoy registra todo lo que se retira y nada de lo nuevo. `expiresInSeconds` lo daba el emisor que se borra.
- **Prueba:** `identity.module.ts:4,13,16-19,31-53`; `authenticate-staff.use-case.ts` toma `expiresInSeconds` del emisor (según 07, sin abrir por mí).
- **Arreglo:**
  - **En 2.1, la lista cerrada del módulo.** Sale: `ACCESS_TOKEN_ISSUER`, las dos entidades de renovación, `TypeOrmRefreshTokenStore`, `AUTH_STORAGE_REGISTRATION` y `StaffJwtAuth`. Entra: `StaffSessionOrmEntity`, `STAFF_SESSIONS_REPOSITORY`, `STAFF_SESSION_KEYS`, `StaffSessionAuth`, `StaffSessionKeys` y los dos casos de uso de salir.
  - **En 1.5:** `AuthenticateStaffUseCase` inyecta `CLOCK`, `STAFF_SESSIONS_REPOSITORY` y `STAFF_SESSION_KEYS`, y `expiresInSeconds = STAFF_SESSION_IDLE_MS / 1000`.
  - **En 2.2:** el constructor de `AuthController` y que `@CurrentSession()` sale de `@nestjs/authentication`.
- **De:** 01, 07.

### LS-06. Entre tareas de la API el código no compila, y el plan no lo dice
- **Dónde:** `tasks.md:7-11`, tareas 1.1, 1.2, 1.5, 2.1 y 2.3.
- **Qué falla:** 1.5 borra piezas que siguen importando `authentication.options.ts:2` e `identity.module.ts:4,13` hasta 2.1. 2.1 cambia opciones que usa `authentication-root.module.ts:18-23` hasta 2.3. Un subagente puede tomar el import roto como «choque con el código» y detenerse, o arreglar archivos fuera de su lista.
- **Arreglo elegido:** no reordenar. Una frase en «Cómo se ejecutan»: «Los grupos 1 y 2 compilan juntos al cerrar 2.3; un import roto por una tarea posterior del mismo bloque no es un choque, y no se arregla fuera de la lista». Va con la regla de una sola prueba al final.
- **De:** 01, 07.

### LS-07. La prueba de 3.4 va en un archivo que no levanta la API
- **Dónde:** `tasks.md:72-74`.
- **Qué falla:** pide usar la cuenta «por la API con una sesión abierta» dentro de `sql-retention.repository.e2e-spec.ts`, que solo arma un `DataSource` y el contrato, sin Nest ni HTTP.
- **Prueba:** `test/privacy/sql-retention.repository.e2e-spec.ts:1-23`; `test/accounts/last-sign-in.e2e-spec.ts:15` sí usa `startApp`.
- **Arreglo elegido:** poner DR «Signed in long ago but still in use» en `last-sign-in.e2e-spec.ts`:
  1. Sembrar por SQL `last_sign_in_at` de hace 400 días y `last_active_at` de hace 2 horas.
  2. `GET /customer/me` con esa cookie.
  3. Correr la pasada con `SqlRetentionRepository` y comprobar que la cuenta sigue.

  Así no hace falta reemplazar `CLOCK`, y «Sin cambios en el código de privacy» sigue siendo cierto. Cambiar el texto de 3.4.
- **De:** 02, 08.

### LS-08. `check:proxy` falla con la cookie de 400 días, y la regla de «gana la página» no tiene prueba posible
- **Dónde:** tareas 5.1 y 7.1; `design.md:201`.
- **Qué falla:** el script espera `max-age=2592000` y no está en ninguna tarea. La prueba del middleware usa un frasco de cookies falso sin `delete` ni mapa por nombre, así que no puede probar que la página gana.
- **Prueba:** `apps/shop/scripts/check-proxy.mjs:64,255`; `apps/shop/src/middleware.test.ts:11`.
- **Arreglo:**
  - Sumar `scripts/check-proxy.mjs` a 5.1: la línea 255 pasa a `max-age=34560000` y la 64 se queda, porque simula a la API.
  - En el mismo script, dos casos sobre la tienda construida: `/cuenta/datos` con la API en 401 da un solo `Set-Cookie` de `cuenta`, borrado; con 200 da un solo `Set-Cookie`, de 400 días.
  - 5.1 cita «cambio de contraseña» bajo «Cookie removed…»: agregar a la spec «Cookie replaced by the same visit».
- **De:** 02, 04, 08.

### LS-09. «Cerrar sesión en todos mis equipos» en la tienda: lectura del formulario, el 401 y los avisos sin definir
- **Dónde:** `design.md:205-214`, tarea 5.2, `shop-account-pages/spec.md:33-46`.
- **Qué falla:**
  - `salir.astro` no mira la respuesta. Un `formData()` sin cuidado lanza error en los POST sin cuerpo que ya usan las pruebas, y «Cerrar sesión» pasaría a 500.
  - La fila del 401 no tiene escenario. `datos.astro` no lee `?aviso=`.
  - El éxito no confirma nada a quien perdió un teléfono.
- **Prueba:** `apps/shop/src/pages/cuenta/salir.astro:13-22`; `apps/shop/src/pages/account-home.test.ts:52,65` (POST sin formulario).
- **Arreglo:** en 5.2:
  - Leer `todos` así: `try { (await Astro.request.formData()).get('todos') } catch {}`. Sin `todos=si`, el camino de hoy no cambia.
  - Respuestas:
    - 204: borra las tres cookies y va a `/cuenta/entrar?aviso=salir-todos-ok`, «Cerraste la sesión en todos tus equipos.». La portada no puede variar.
    - 401: borra `cuenta` y va a `/cuenta/entrar?volver=/cuenta/datos&aviso=sesion-ya-cerrada`, «Tu sesión ya estaba cerrada. Entra y vuelve a pedirlo para cerrar los demás.».
    - Otro: `/cuenta/datos?aviso=salir-todos-error`, que `datos.astro` muestra con `role="alert"` también en la rama sin cuenta.
  - Ajustar el destino en la spec y agregar el escenario «Session already ended while signing out everywhere».
- **De:** 04, 12.

### LS-10. «Salir de todos» en el panel: el 401, los seis casos y los textos no cuadran
- **Dónde:** `design.md:148-157`, `admin-session/spec.md:57-66`, tarea 4.3.
- **Qué falla:**
  - `client-api.ts` manda a `/login` ante cualquier 401 antes de que el diálogo decida, y la persona no sabe que debe repetir el pedido.
  - La tabla da 5 celdas, no 6.
  - Hay dos mensajes de error distintos (spec y D9) sin decir cuándo va cada uno.
- **Prueba:** `apps/admin/src/lib/client-api.ts:56-58`; `LogoutButton.tsx:8` usa ese cliente.
- **Arreglo:** escribir la tabla de D9 con seis filas: este/204, este/401, este/falla, todos/204, todos/401, todos/falla.
  - **Todos + 401:** `/api/logout` borra la cookie y responde 200 con `{ aviso: 'sesion-ya-cerrada' }`. Así no pasa por la redirección de `client-api`. El diálogo va a `/login?aviso=…`.
  - **Todos + 204:** va a `/login?aviso=salio-de-todos`, «Cerraste la sesión en todos tus equipos.».
  - **Mensajes de error:** el de la spec va cuando la API falla (502); «Revisa tu conexión» va solo cuando el propio panel no responde.
  - **Pantalla de entrada:** `login.astro` muestra esos avisos.
  - **Spec:** agregar «Everywhere with an ended session».
- **De:** 03, 09, 10, 12.

### LS-11. Una respuesta de pantalla atrasada puede volver a poner o borrar la cookie
- **Dónde:** `design.md:129-141` (D8) y `:201` (D13).
- **Qué falla:** D8 evita esto en `/api/*` (`design.md:141`), pero las pantallas reescriben la cookie en cada 200. Una pantalla lenta en otra pestaña puede pisar la cookie de una salida o de una entrada recién hecha.
- **Arreglo elegido:**
  - **Panel:** guardar `renewedAt` dentro de la cookie, que ya es JSON. El middleware la reescribe solo si pasó más de un día o si cambiaron el nombre o los roles. La ventana baja mucho sin estado nuevo.
  - **Tienda:** aceptar el riesgo por escrito en «Risks». `cuenta` lleva el valor opaco de la API, y una cookie auxiliar habría que borrarla en los más de diez sitios que hoy borran `cuenta`. El daño es un 401 que la página ya maneja.
- **De:** 06.

### LS-12. La tarea 4.1 deja sin tocar pruebas que se rompen y no fija qué devuelve `current-session.ts`
- **Dónde:** `tasks.md:79-80`.
- **Qué falla:** se quita `expiresAt` de `Session`, pero `nav.test.ts` lo usa en un literal tipado y deja de compilar. `session.test.ts` prueba un rechazo por vencimiento que deja de existir. Tampoco se dice qué forma tiene el resultado.
- **Prueba:** `apps/admin/src/lib/nav.test.ts:48-52`, `session.test.ts:4-8,16-17`, `session.ts:13-37`. `env.d.ts:5` solo nombra el tipo y no cambia.
- **Arreglo:**
  - Sumar a 4.1 `session.test.ts` (quitar el caso vencido y agregar la cookie del formato viejo) y `nav.test.ts` (quitar `expiresAt`).
  - Fijar el tipo: `{ state: 'activa'; session } | { state: 'cerrada' } | { state: 'sin comprobar'; session: Session | null }`.
  - `readSession` deja de recibir `now`.
- **De:** 03, 07, 08.

### LS-13. La prueba de navegador del panel (4.4) no se puede correr como está
- **Dónde:** `tasks.md:90-94`.
- **Qué falla:**
  - Las escenas suman 6 entradas por persona contra un máximo de 4, y la quinta recibe 429.
  - «Cabe a 360 px» se pide en proyectos de 393 px y de escritorio.
  - «Browser closed» pasa aunque la cookie no tenga duración, porque `storageState` guarda también las cookies de sesión. Es el único control del punto que fijó el dueño.
  - No se dice dónde viven las dos personas nuevas.
- **Prueba:** `login-throttler.guard.ts:10-19` (cuenta por correo); `apps/admin/playwright.config.ts:33-51` (solo `movil-360` mide 360 px).
- **Arreglo:** en 4.4:
  - **Orden de entradas:** A entra y sirve para «Browser closed». A y una segunda entrada hacen «Everywhere succeeds» y «Tab open» a la vez. Una tercera hace «Leaving». Son 3 entradas, sin reintentos.
  - **Tamaño:** el diálogo se prueba con `page.setViewportSize({ width: 360, height: 740 })`.
  - **Duración:** comprobar que `expires` de `clic_admin_session` ronda los 400 días.
  - **Personas:** van en `STAFF` de `start-api.mjs`, no en `AUTH`. `session.ts` suma `loginAs`.
- **De:** 03, 07, 08.

### LS-14. La prueba de navegador de la tienda (5.4) no corre en ningún proyecto
- **Dónde:** `tasks.md:112-115`.
- **Qué falla:** los proyectos eligen archivos por expresión regular y `long-session` no está en ninguna. `createAccount` no devuelve el correo y no existe `signIn`, así que el segundo teléfono no puede entrar.
- **Prueba:** `apps/shop/playwright.config.ts:10-12`; `apps/shop/e2e/support/orders.ts:60-67`.
- **Arreglo:** 5.4 modifica `playwright.config.ts` (suma `long-session` a `MOBILE`, que mide 360 px) y `e2e/support/orders.ts`: `createAccount` devuelve `{ email, password }` y se agrega `signIn`.
- **De:** 04.

### LS-15. Comprobaciones de 2.3 y 6.1 que fallan por diseño, y archivos mal listados
- **Dónde:** `tasks.md:51-53,121,124`.
- **Qué falla:**
  - El grep de 6.1 encuentra `docs/operacion.md:76` (sección 5, que 6.2 no nombra) y la nota de vuelta atrás que exige `AUTH_JWT_KEY`.
  - El grep de 2.3 encuentra `refresh_tokens` en la prueba de migración de 1.2.
  - `customer-oidc.resolver.spec.ts` no menciona JWT (`:31` es un token de Google falso).
  - `auth-login.e2e-spec.ts:31` (tope de 8 horas) y `roles-guard.e2e-spec.ts:68` (firma un JWT a mano) fallan sin que se diga con qué reemplazarlos.
  - `authentication-adapters.e2e-spec.ts:89` usa `STAFF_SESSION_MAX_SECONDS`.
- **Arreglo:**
  - Mover el grep de 6.1 a 7.1. Exceptuar la nota de vuelta atrás o escribir «la clave JWT» sin el nombre de la variable.
  - Sumar a 6.2 la sección 5.
  - El grep de 2.3 admite las migraciones y `staff-sessions-migration.e2e-spec.ts`.
  - Quitar `customer-oidc.resolver.spec.ts` de 2.3.
  - Escribir los reemplazos: el tope de 8 horas pasa a 90 días; la prueba de roles entra por `POST /auth/login` y usa el `accessToken`.
- **De:** 01, 07, 08, 10.

## Hallazgos menores

| Id | Dónde | Qué falla y arreglo | De |
|---|---|---|---|
| LS-16 | `admin-session/spec.md:31-33` | «Tab open» ya funciona por `client-api.ts:56`. Nombrarlo en D8. Era mayor: bajó porque el mecanismo existe | 09 |
| LS-17 | `admin-session/spec.md:16-18` | «Working for hours» no tiene prueba. Sumarlo a 4.2 con una cookie de hace 9 horas. Bajó porque ya lo cubren SA «Used for months» y quitar `expiresAt` | 08, 10 |
| LS-18 | `staff-auth/spec.md:6`, `customer-accounts/spec.md:11` | «Margen de hasta 1 hora» no dice hacia dónde. Escribir «entre 0 y 1 hora antes del plazo, nunca después». Bajó porque los dos escenarios ya cumplen con el diseño | 10 |
| LS-19 | `data-retention/spec.md:24`, `staff-auth/spec.md:5` | El nombre del requisito ya dice «last use», así que bajó a menor. Separar el renuevo por uso como ADDED o dejarlo. Renombrar «lasts until someone ends it» a «…or goes 90 days unused» | 10 |
| LS-20 | `design.md:210`, tarea 5.1 | Nombrar las tres cookies: `cuenta`, `carrito` y `ultimo_pedido` (`salir.astro:19`). `cuenta_google` no se borra | 09, 10 |
| LS-21 | `proposal.md:32`, `design.md:46,118` | Decir que la clave es el `accessToken` y que `expiresInSeconds` es el plazo sin uso, no una fecha de vencimiento | 09 |
| LS-22 | `design.md` | Definir en una línea «huella» (SHA-256), «Mis datos» (`/cuenta/datos`) y «pasada». El resto lo resuelve el repositorio | 09 |
| LS-23 | `admin-session/spec.md:43`, tareas 5.2 y 5.3 | Escribir los textos del cuerpo del diálogo, la línea de la tarjeta y la sección de `/privacidad`. Bajó porque la spec ya fija qué deben decir y 7.3 los revisa | 12 |
| LS-24 | tareas 4.3 y 5.4, `design.md:157` | En el panel, «equipo» también nombra al personal: usar «celular o computadora». 5.4 pide 44 px; en el panel el estándar es 48 (`components.md:3`); en la tienda, no comprobado. Foco de vuelta a «Salir» y error con `role="alert"` | 12 |
| LS-25 | `design.md:133` | Usar la copia solo ante corte, más de 3 s o 5xx; cualquier otro 4xx va a `/login`. Opcional: una franja «Sin conexión con el servidor» | 05, 12 |
| LS-26 | middleware del panel | Las pantallas no llevan `no-store` y «Atrás» puede mostrarlas tras salir. Ya pasa hoy; es barato sumarlo en 4.2 | 05 |
| LS-27 | `design.md:155` | «Nadie más la tiene» es falso si la cookie se copió. Con la API caída, la entrada avisa: «No pudimos cerrar la sesión en el servidor. Si perdiste este equipo, entra y usa “Salir de todos”» | 05, 06 |
| LS-28 | `proposal.md:64` | `seed-photos.mjs`, `k6/lib.js` y `catalog.ts` dejan sesiones de Gerente de 90 días. Llamar a `POST /auth/logout` al terminar | 05 |
| LS-29 | tarea 1.4 | `replacePassword` con `persist` reescribe también los roles (`typeorm-users.repository.ts:62-66`). Que haga solo `UPDATE users SET password_hash` | 05 |
| LS-30 | `shop-account-pages/spec.md:49` | `/privacidad` debe decir que «todos mis equipos» no borra el carrito ni los pedidos recordados de otros navegadores | 05 |
| LS-31 | `design.md:69`, tareas 2.1 y 3.1 | «Escriben una sola vez» no vale para peticiones simultáneas. Prometer solo «nunca atrasa la hora» | 06 |
| LS-32 | `design.md:171` | El borrado por `last_active_at` no tiene índice; agregarlo en 0002. Anotar que se aparta del contrato del paquete y el riesgo de un reloj que salta. Los índices actuales no los comprobé | 02, 06 |
| LS-33 | `design.md:42` | La sesión dura 365 días fijos; la cuenta se borra según `RETENTION_IDLE_ACCOUNT_DAYS`. Decirlo, y que `/privacidad` no lo iguale | 02 |
| LS-34 | `customer-accounts/spec.md:29-31`, `design.md:232` | La cookie vieja del navegador vence a los 30 días desde que se entró. Agregar «si vuelve antes de que venza su cookie» | 02 |
| LS-35 | D2 | Decir con qué `order` se registra `StaffSessionAuth`. El choque de órdenes no lo comprobé | 01 |
| LS-36 | tarea 4.1 | `saveSession` reúne las cinco opciones de `login.ts:22-29`, incluida la excepción de `ADMIN_INSECURE_COOKIES` | 03 |
| LS-37 | D13, tarea 5.1 | Fijar nombre y firma de las funciones, la regla de la barra final y `secure`. Dejar fuera `/pedido/<id>/vivo`. Mantener la lista de D13. El motivo real es «solo con `Cache-Control` privado». 04-M5 bajó porque el código lo resuelve con una regla | 04, 07, 11 |
| LS-38 | tarea 6.1 | `docker compose config` necesita variables. Escribir el comando con `--env-file deploy/.env.example` | 06 |
| LS-39 | tareas 4.3, 5.1 y 5.2 | Nombrar «Leaving this device without the API» y «API down while signing out everywhere». En 5.1, citar «Catalog without a cookie» | 08 |
| LS-40 | tareas 2.1, 3.1 y 1.x; `design.md:188` | Nombrar las «tres piezas» de renovación y aclarar «la última». El grupo 2 no toca el dbml. Explicar el cast `::text`. Que `/auth/me` devuelva nombre y roles no lo comprobé | 09 |
| LS-41 | `admin-session/spec.md:10` | «Renovar en cada pantalla» choca con D8: renueva solo si la API confirma (y, con LS-11, una vez al día) | 10 |

## Decisiones para el dueño

Lo que él fijó (dura hasta cerrarla, en las dos apps) no se toca.

1. **¿El equipo comparte cuentas o celulares del panel?** (`design.md:15` lo supone sin confirmar; `ROADMAP.md:28` deja «una cuenta por persona» para la parte 6.) Si comparten, «Salir de todos» saca a todos los que usan ese login, y un equipo prestado queda abierto hasta que alguien salga. La casilla «Este equipo no es mío» (12) lo cubriría.
   - **Costo:** un plazo por sesión en `staff_sessions`, una casilla en las dos entradas, una cookie sin duración y pruebas.
   - **Además, en la tienda:** el paquete tiene un solo plazo sin uso, así que ahí la casilla solo acortaría la cookie.
   - **Comportamiento conocido, sin comprobar:** los navegadores que «abren donde lo dejaste» recuperan las cookies de sesión.
   - **Propuesta:** confirmar «una cuenta y un celular por persona», no poner la casilla ahora y revisarla en la parte 6.
2. **¿«Salir» del panel pregunta antes?** (11 y 12 proponen salir de una vez.)
   - **Costo del diálogo:** un componente, una tabla de seis casos y tres requisitos.
   - **Sin el diálogo:** un toque por error obliga a escribir la contraseña, y no hay dónde poner «Salir de todos». El panel no tiene «Mis datos» hasta la parte 6, así que quien pierde el celular dependería de `reset-password`.
   - **Propuesta:** mantener el diálogo, con «Volver» enfocado.

## Descartados

- **09-M1:** «columnas nuevas» y «hora de la migración» vienen de la spec vigente (`openspec/specs/data-retention/spec.md:99,107,110`). Un MODIFIED debe repetirlas.
- **11-M2 (quitar D6):** cuesta una cláusula SQL y una prueba, y protege el único camino para un celular perdido (`design.md:220`).
- **11-M3 (JWT largo con fecha de corte por persona):** un vencimiento fijo corta la sesión aunque se use, y eso contradice lo que fijó el dueño. Además, «Salir de este equipo» no revocaría la clave.
- **11-m2 (menos pruebas de navegador, dejar variables en Compose):** las pruebas de navegador son el único control de la duración de la cookie. `deploy/.env` ya conserva la variable para volver atrás (`design.md:235`).
- **11-m4 (gancho para los avisos):** se adelanta al change de avisos, que lo decide.

## Trazabilidad

M = mayor y m = menor del informe, en su orden de aparición.

| Informe | Destino |
|---|---|
| 01 | M1→LS-04, M2→LS-04, M3→LS-05, M4→LS-06, m1→LS-35, m2→LS-15, m3→LS-15 |
| 02 | M1→LS-01, M2→LS-07, M3→LS-08, m1→LS-32, m2→LS-33, m3→LS-34 |
| 03 | M1→LS-13, M2→LS-13, M3→LS-10, M4→LS-12, m1→LS-36, m2→LS-13, m3→LS-13 |
| 04 | M1→LS-08, M2→LS-08, M3→LS-09, M4→LS-14, M5→LS-37, m1→LS-37, m2→LS-09 |
| 05 | M1→LS-02, M2→LS-26, m1→LS-25, m2→LS-27, m3→LS-28, m4→LS-29, m5→LS-30 |
| 06 | M1→LS-03, M2→LS-01, M3→LS-11, m1→LS-31, m2→LS-27, m3→LS-32, m4→LS-38 |
| 07 | M1→LS-06, M2→LS-05, M3→LS-12, M4→LS-15, M5→LS-15, M6→LS-13, m1→LS-37, m2→LS-05 |
| 08 | M1→LS-17, M2→LS-13, M3→LS-13, M4→LS-07, M5→LS-08, M6→LS-12, m1→LS-15, m2→LS-39 |
| 09 | M1→descartado, M2→LS-16, M3→LS-20, M4→LS-10, M5→LS-22, M6→LS-21, m1→LS-40, m2→LS-40 |
| 10 | M1→LS-18, M2→LS-10, M3→LS-19, M4→LS-15, m1→LS-19, m2→LS-41, m3→LS-20, m4→LS-17 |
| 11 | M1→dueño 1, M2→descartado, M3→descartado, m1→dueño 2, m2→descartado, m3→LS-37, m4→descartado |
| 12 | M1→dueño 1, M2→LS-23, M3→LS-09 y LS-10, M4→LS-24, M5→LS-24, M6→LS-25, m1→dueño 2 |

Suma: 52 mayores y 35 menores en bruto, 87 en total. 07-M6: la parte del orden se descarta porque todo corre en 7.1 (`tasks.md:7`); la parte de las personas va a LS-13.
