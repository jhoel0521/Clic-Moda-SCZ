# Design

## Context

Motivo y alcance: `proposal.md`. Lo que hay hoy y condiciona el diseño:

- **La API firma un JWT de 15 minutos** y entrega además un token de renovación, con un techo de 8 horas. Ninguna ruta lo acepta y el panel no lo guarda, así que la sesión muere a los 15 minutos.
- **El panel es un intermediario.** La cookie `clic_admin_session` (`httpOnly`, `SameSite=Lax`) guarda `{ token, user, expiresAt }`. El servidor del panel agrega el token a cada llamada; el navegador nunca lo ve.
- **Los roles se leen en la API en cada petición**, pero el menú y los botones salen de la copia `user` de la cookie. Hoy envejece 15 minutos como máximo.
- **El panel hace llamadas a la vez.** Cada pantalla con chats consulta cada 3 segundos, y una persona puede tener varias pestañas.
- **`@nestjs/authentication` admite una sola configuración de sesiones** (`session`), y la usan las clientas, con su cookie y sus 30 días.
- **La sesión de la clienta ya vive en la base** (`customer_sessions`) y «Cerrar sesión» ya la borra ahí. Le sobra un tope fijo: 30 días desde que entra, la use o no. La tienda copia la cookie al entrar y nunca la renueva.
- **Una cuenta sin uso se borra a los 365 días** (`RETENTION_IDLE_ACCOUNT_DAYS`), contados desde `customer_accounts.last_sign_in_at`, que solo cambia al abrir una sesión.
- **La contraseña del personal** solo se cambia con el comando `reset-password`; no cierra nada.
- **Una cuenta puede usarse en varios dispositivos y por varias personas.** El dueño lo confirmó el 2026-12-17: «Es posible que lleguen a compartir la cuenta. o o lo tenga en mi celular y en mi computadora». Hoy es además lo normal: el sistema solo sabe crear la cuenta del Gerente, y el alta de personal es de la parte 6. No hay límite de sesiones por cuenta. «Salir de todos mis dispositivos» y cambiar la contraseña sacan a todos los que la usan, y el diálogo lo avisa.

Palabras que se usan abajo:

- **Dispositivo:** celular o computadora con una sesión abierta. En el panel, «equipo» es el personal, así que no se usa para esto.
- **Clave:** el texto secreto que identifica una sesión del personal. Viaja en el campo `accessToken`.
- **Huella:** el SHA-256 de esa clave, o el hash de la contraseña cuando se habla de contraseñas.
- **Pasada:** una corrida del borrado por plazo (`privacy`).
- **«Mis datos»:** la página `/cuenta/datos` de la tienda.

## Goals / Non-Goals

**Goals:**

- Una sola sesión por entrada, que vive en la base y se puede cerrar al instante.
- Que ni las llamadas a la vez ni un corte de la API saquen a nadie.
- No cambiar lo que usan los scripts (`accessToken`, cookie del panel).
- Que las clientas con la sesión abierta sigan dentro al publicar.

**Non-Goals:**

- Unir las sesiones del equipo y de las clientas: siguen separadas, con su tabla, su cookie y sus rutas.
- Guardar el modelo del dispositivo, la IP o el lugar de cada sesión.
- Más de una instancia con almacenamiento distinto: la base sigue siendo una sola.

## Decisions

| | Panel (equipo) | Tienda (clientas) |
|---|---|---|
| Dónde vive la sesión | `staff_sessions`, nueva | `customer_sessions`, ya existe |
| Se cierra sin uso a los | 90 días | 365 días |
| Se renueva | con el uso, pasada 1 hora desde la última vez | igual |
| Cookie del navegador | 400 días, renovada como mucho una vez al día | 400 días, renovada en las páginas con sesión |
| Salir de todos los dispositivos | en el diálogo de «Salir» | en «Mis datos» |

El panel abre pedidos, teléfonos y cobros de todas las clientas, así que su plazo es más corto. D1 a D10 son del panel; D11 a D14, de la tienda.

Los dos plazos son constantes del código. El de la tienda vale lo mismo que `RETENTION_IDLE_ACCOUNT_DAYS` por defecto, pero no sale de ahí: si alguien cambia la variable, la sesión sigue en 365 días y la cuenta se borra según la variable. Borrar la cuenta borra sus sesiones.

Como el último uso se guarda con hasta 1 hora de atraso, una sesión puede cerrarse entre 0 y 1 hora antes de cumplir el plazo, nunca después.

### D1. Sesión guardada en la base, no token que se renueva

Entrar crea una fila en `staff_sessions` y devuelve una clave al azar. Cada petición busca la fila; cerrar la sesión es borrarla.

**Alternativas.**

- *Usar el token de renovación que ya existe.* El paquete trata dos usos del mismo token como un robo y cierra la sesión completa. Dos pestañas que renuevan a la vez bastan para sacar a la persona: es la falla que queremos quitar, más difícil de reproducir.
- *Un JWT de 90 días.* Vence a los 90 días aunque se use, y no se puede cerrar antes.
- *Las sesiones del paquete.* Su configuración es única y ya es la de las clientas: cambiarla mezclaría las dos.

### D2. La clave usa `ApiKeyProvider` del paquete

Ya está instalado. Da claves `<prefijo>_<id>_<secreto>` con 256 bits al azar, guarda solo su SHA-256 y compara en tiempo constante, con el mismo trabajo si el id no existe.

`StaffSessionAuth` lo extiende:

- **Constructor.** `super({ prefix: 'staff', now: () => clock.now().getTime() })`. Sin ese `now`, el paquete usa `Date.now` y un reloj de prueba no cambiaría el vencimiento. Se registra con `registry.registerProvider(this)`, es decir, con el orden 0 que hoy ocupa `StaffJwtAuth`; el de las clientas usa 1 y dos iguales no arrancan.
- **`findKey(id)`.** Lee la sesión y a la persona con sus roles actuales. Devuelve `{ hash, user, expiresAt }`, con `expiresAt` igual al último uso más 90 días, o `null` si falta la sesión, la persona o sus roles. El paquete rechaza la clave vencida.
- **`authenticate(context)`.** Llama a `super.authenticate(context)`. Solo si devuelve un resultado, el secreto ya está comprobado: calcula el último uso (`session.expiresAt` menos 90 días) y, si `renewalDue(lastUsedAt, now)`, llama a `renew(keyId, now)` dentro de un `try/catch` que registra un aviso sin la clave.

**Nunca se renueva en `findKey`:** ahí todavía no se sabe si el secreto es bueno, y quien conozca solo el id podría mantener viva una sesión ajena.

Un token viejo (JWT) no lleva el prefijo, así que recibe 401 y la persona vuelve a entrar.

### D3. Dominio y plazo

`StaffSession` (entidad) guarda `id`, `keyHash`, `userId`, `createdAt` y `lastUsedAt`. El mismo archivo exporta:

- `STAFF_SESSION_IDLE_MS`, 90 días, y `RENEW_AFTER_MS`, 1 hora;
- `expiresAt()`: último uso + 90 días;
- `renewalDue(lastUsedAt, now)`: pasó 1 hora o más desde el último uso.

Renovar pasada 1 hora evita una escritura en cada consulta de 3 segundos. La escritura es `UPDATE … SET last_used_at = $2 WHERE id = $1 AND last_used_at < $2`: nunca atrasa la hora. Varias peticiones simultáneas pueden escribir más de una vez; no cambia el resultado. Si falla, la petición sigue. La hora sale de `CLOCK`.

Abrir una sesión borra las que llevan más de 90 días sin uso, de cualquier persona, **después** del `INSERT` (D6). No hace falta un trabajo programado.

### D4. Tabla

`1795600000001-CreateStaffSessions`:

| Columna | Tipo | Nota |
|---|---|---|
| `id` | text, PK | parte pública de la clave |
| `key_hash` | text, not null | SHA-256 de la clave completa |
| `user_id` | uuid, not null | FK a `users`, `ON DELETE CASCADE`, con índice |
| `created_at` | timestamptz, not null | |
| `last_used_at` | timestamptz, not null | con índice, para el borrado |

La misma migración borra `refresh_tokens` y `revoked_refresh_families`. Su contenido vence a las 8 horas y nadie lo lee. `down` las vuelve a crear vacías y borra `staff_sessions`.

### D5. Puertos y casos de uso (`identity`)

| Pieza | Capa | Qué hace |
|---|---|---|
| `StaffSession` | domain | D3 |
| `StaffSessionsRepository` (puerto) | domain | `open(session, verifiedHash)`, `find(id)`, `renew(id, at)`, `close(id)`, `closeAllOf(userId)` |
| `UsersRepository.replacePassword(user)` | domain | guarda la contraseña y cierra sus sesiones en una transacción |
| `StaffSessionKeysPort` | application | `generate(): { key, id, hash }` |
| `AuthenticateStaffUseCase` | application | comprueba la contraseña y abre la sesión |
| `SignOutStaffUseCase`, `SignOutStaffEverywhereUseCase` | application | cierran una o todas |
| `ResetPasswordUseCase` | application | pasa de `save` a `replacePassword` |
| `AssignRolesUseCase` | application | cierra las sesiones viejas al devolver roles (abajo) |
| `TypeOrmStaffSessionsRepository`, `StaffSessionOrmEntity` | infrastructure | Postgres |
| `StaffSessionAuth`, `StaffSessionKeys` | infrastructure | D2; el segundo llama a `generate()` del primero |

`StaffSessionsRepository` tiene una prueba de contrato (`staff-sessions-repository.contract.ts`) que corre contra el falso en memoria y contra Postgres. `replacePassword` se suma al contrato de `UsersRepository`, que ya existe. `StaffSessionKeysPort` tiene un solo adaptador y una prueba propia.

`AuthenticateStaffUseCase` inyecta `USERS_REPOSITORY`, `PASSWORD_HASHER`, `CLOCK`, `STAFF_SESSIONS_REPOSITORY` y `STAFF_SESSION_KEYS`. Calcula `expiresInSeconds` como `STAFF_SESSION_IDLE_MS / 1000`.

**Quitar y devolver los roles.** Sin roles, `findKey` rechaza la clave, pero la fila sigue: al devolverlos, el dispositivo de antes volvería a entrar sin contraseña. Por eso, cuando la persona **no tenía ningún rol**, `AssignRolesUseCase` llama a `closeAllOf(userId)` antes de `applyChange`. Se cierra al devolver y no al quitar porque en ese momento nadie puede abrir una sesión nueva, así que no queda ninguna suelta aunque el primer comando se haya cortado a la mitad.

**`identity.module.ts`:**

- Salen `ACCESS_TOKEN_ISSUER`, `RefreshTokenOrmEntity`, `RevokedRefreshFamilyOrmEntity`, `TypeOrmRefreshTokenStore`, `AUTH_STORAGE_REGISTRATION` y `StaffJwtAuth`, con sus archivos y los del emisor de tokens.
- Entran `ClockModule` en `imports`, `StaffSessionOrmEntity`, `STAFF_SESSIONS_REPOSITORY`, `STAFF_SESSION_KEYS`, `StaffSessionAuth`, `StaffSessionKeys`, `SignOutStaffUseCase` y `SignOutStaffEverywhereUseCase`.

### D6. Entrar mientras cambia la contraseña

Sin cuidado, una entrada comprobada con la contraseña vieja podría guardar su sesión justo después de que el cambio cerró las demás. `open` recibe la huella de la contraseña que se comprobó e inserta así:

```sql
INSERT INTO staff_sessions (id, key_hash, user_id, created_at, last_used_at)
SELECT $1, $2, id, $4, $4 FROM users WHERE id = $3 AND password_hash = $5 FOR SHARE
```

`replacePassword` hace dos sentencias en una transacción, en este orden: `UPDATE users SET password_hash = $2, updated_at = $3 WHERE id = $1` y `DELETE FROM staff_sessions WHERE user_id = $1`. No usa `persist`, que además reescribe los roles con una copia que puede ser vieja.

- Si el cambio va primero, el `INSERT` espera, vuelve a mirar la huella, no encuentra fila y `open` devuelve `false`: la persona recibe «Credenciales inválidas».
- Si la entrada va primero, el cambio espera y después borra esa sesión.

`open` inserta primero y borra las vencidas después, en la misma transacción. Así las dos operaciones toman `users` antes que `staff_sessions` y no se bloquean entre sí. El borrado de vencidas salta las filas ocupadas (`FOR UPDATE SKIP LOCKED`), como en D11: son de cualquier persona, y esperarlas podría cruzarse con otro cambio de contraseña.

Los dos órdenes se ensayaron en Postgres 18 el 2026-12-17: en ambos quedan 0 sesiones.

### D7. Rutas

- `POST /auth/login`: igual que hoy, sin `refreshToken`. `accessToken` es la clave de la sesión. `expiresInSeconds` vale 7.776.000 (90 días): es el plazo sin uso, no una fecha fija de vencimiento.
- `POST /auth/logout`: 204. Cierra la sesión de la petición, que sale de `@CurrentSession()` (`keyId`), exportado por `@nestjs/authentication`.
- `POST /auth/logout/all`: 204. Cierra todas las de la persona.
- `GET /auth/me`: sin cambios; ya devuelve `id`, `email`, `name` y `roles`.

`AuthController` recibe en su constructor los tres casos de uso. Las dos rutas nuevas exigen sesión del personal y no piden un rol. El límite de 5 entradas cada 15 minutos no cambia.

### D8. El panel comprueba la sesión en cada pantalla

La cookie pasa a ser `{ token, user, renewedAt }`, con 400 días de vida. **La cookie no decide cuándo vence la sesión: lo decide la API.** `user` es una copia para cuando la API no responde; `renewedAt` es la hora en que se escribió la cookie, en milisegundos. Una cookie sin `renewedAt` cuenta como escrita en 0.

```
pantalla (no /api/*, no archivos)
  sin cookie ------------------------------> /login?next=<ruta>
  con cookie --> GET /auth/me (máximo 3 s)
                   200 --> usa los datos nuevos; reescribe la cookie si hace falta
                   401 --> borra la cookie --> /login?next=<ruta>
                   otro / sin respuesta --> usa la copia; no toca la cookie

/api/*  --> sin cookie, 401; con cookie, la API decide
```

- **La cookie se reescribe** si pasó 1 día o más desde `renewedAt`, o si cambiaron el nombre, el correo o los roles. Reescribirla en cada pantalla daría más ocasiones a una respuesta atrasada de pisar una entrada o una salida hecha en otra pestaña.
- **`/login` también comprueba la cookie.** Si no, una cookie muerta llevaría de `/login` a `/` y de vuelta, y se perdería la pantalla pedida.
- **`/api/*` no renueva ni borra la cookie**, por la misma razón.
- **Una pantalla ya abierta cuya sesión se cerró** va a la entrada en su siguiente llamada: ya lo hace `client-api.ts` ante un 401.
- **La copia solo decide qué botones se ven.** La API revisa los roles en cada acción y no entrega datos sin una sesión buena. Por eso se usa ante cualquier respuesta que no sea 200 ni 401.
- **Las pantallas llevan `Cache-Control: private, no-store`** cuando no traen otro. Hoy solo lo llevan los adjuntos, y después de salir, «Atrás» puede mostrar pedidos y teléfonos.

`src/lib/current-session.ts` devuelve uno de tres resultados: `{ state: 'activa'; session }`, `{ state: 'cerrada' }` o `{ state: 'sin comprobar'; session }`.

**Alternativa.** Comprobar solo cada cierto tiempo: ahorra una llamada interna por pantalla, pero deja ver permisos viejos.

### D9. Salir

`POST /api/logout` recibe `{ everywhere: boolean }`; sin cuerpo, vale `false`. Es una ruta pública del panel, para que responda también sin cookie. Sin cookie no llama a la API: cuenta como un 401.

| Pedido | Respuesta de la API | Cookie | Responde el panel | El diálogo |
|---|---|---|---|---|
| Este dispositivo | 204 | se borra | 200 | va a `/login` |
| Este dispositivo | 401 | se borra | 200 | va a `/login` |
| Este dispositivo | otra, o ninguna en 3 s | se borra | 200, `aviso: 'salio-sin-confirmar'` | va a `/login?aviso=…` |
| Todos | 204 | se borra | 200, `aviso: 'salio-de-todos'` | va a `/login?aviso=…` |
| Todos | 401 | se borra | 200, `aviso: 'sesion-ya-cerrada'` | va a `/login?aviso=…` |
| Todos | otra, o ninguna en 3 s | se conserva | 502 | sigue abierto con el error |

El 401 de «todos» responde 200 a propósito: ante un 401, `client-api.ts` manda a `/login` antes de que el diálogo decida, y la persona no sabría que debe repetir el pedido.

**Textos.** El diálogo usa `ui/dialog.tsx` y `Button`, con los mismos tokens:

- Título: «¿Salir del panel?». Cuerpo, dos líneas: «Para volver a entrar vas a necesitar tu contraseña.» y «Salir de todos también saca a quien use esta misma cuenta.»
- Botones, en este orden: «Salir de este dispositivo», «Salir de todos mis dispositivos», «Volver» (`data-safe`, con el foco al abrir). Mientras envía, los dos primeros se apagan y el tocado dice «Saliendo…».
- 502: «No pudimos cerrar tus sesiones. Intenta de nuevo.»
- El panel mismo no responde: «No pudimos cerrar la sesión. Revisa tu conexión e intenta de nuevo.»

Los errores llevan `role="alert"`. Al cerrar el diálogo, el foco vuelve a «Salir». Cada botón mide 48 px o más (`.ux/standard/components.md`).

`/login` muestra el aviso con `role="status"`. Los textos viven en `src/lib/login-notices.ts` y un código desconocido no muestra nada:

| Código | Texto |
|---|---|
| `salio-de-todos` | Cerraste la sesión en todos tus dispositivos. |
| `sesion-ya-cerrada` | Tu sesión ya estaba cerrada. Para cerrar las demás, entra y vuelve a pedirlo. |
| `salio-sin-confirmar` | Saliste de este dispositivo, pero el servidor no respondió. Si alguien más pudo usarlo, entra y toca «Salir de todos mis dispositivos». |

Con «este dispositivo» y la API caída, la clave desaparece con la cookie. Solo serviría a quien ya la hubiera copiado; la fila se borra a los 90 días.

«Salir» era un toque directo. Con sesiones de meses, un toque por error en el teléfono cuesta escribir la contraseña, y el diálogo es el único lugar para «Salir de todos mis dispositivos» hasta la parte 6.

### D10. Variables que se van

`AUTH_JWT_KEY`, `AUTH_JWT_ISSUER` y `AUTH_JWT_AUDIENCE` salen del esquema, de los archivos de Compose, de los ejemplos, de `install.sh` y de los documentos. El esquema ignora las que sobren, así que un servidor que aún las tenga arranca igual.

`docs/operacion.md` cambia en cinco lugares: sección 5 (claves que se generan), 11 (vuelta atrás), 13 (`TRUNCATE staff_sessions` en lugar de cambiar la clave JWT), 14 (la contraseña se cambia con `reset-password`, no desde el panel; y qué hacer si se pierde un celular) y 21 (variables de Coolify).

**Scripts que entran al panel.** `pnpm db:seed:photos` entra como Gerente contra la demo o producción. Con sesiones de 90 días dejaría una abierta en cada corrida, así que al terminar, bien o mal, sale. La prueba de carga (`e2e/load`) y las de navegador usan bases propias con datos inventados: no cambian.

### D11. La sesión de la clienta pierde su tope fijo

En `customer-authentication.options.ts`: `idleTtl: '365d'`, `touchInterval: '1h'` y `absoluteTtl: '36500d'`. El paquete siempre pide un tope, y 100 años es casi el máximo que acepta; en la práctica solo cuenta el plazo sin uso.

Tres ajustes en `TypeOrmCustomerSessionStore`:

- `createSession` borra hoy las sesiones con `expires_at` pasado. Con ese tope no borraría nunca, así que también borra las que llevan más de 365 días sin uso. El plazo es una constante que comparten las opciones y el almacén. El contrato del paquete solo habla de `expires_at`; este borrado es nuestro, y no contradice nada: el paquete ya rechaza esas sesiones.
- `createSession` anota el ingreso en la cuenta **antes** de borrar, y el borrado salta las filas ocupadas (`DELETE … WHERE id IN (SELECT id … FOR UPDATE SKIP LOCKED)`). Así toma la cuenta antes que las sesiones, como los demás caminos (D12).
- `touchSession` anota el uso también en la cuenta (D12).

`1795600000002-ExtendCustomerSessions` pone `expires_at = created_at + 36500 días` solo a las sesiones que aún no vencieron, y crea `IDX_customer_sessions_last_active` sobre `last_active_at`, que hoy no tiene índice. `down` las devuelve a 30 días desde que se abrieron y quita el índice.

**Alternativa.** Mover `expires_at` con cada uso: el paquete lo trata como fijo y lo copia al cambiar la contraseña; habría dos plazos que mantener iguales.

### D12. El último uso de la cuenta

`touchSession` actualiza la sesión y `customer_accounts.last_sign_in_at` en una sola sentencia, y solo hacia adelante:

```sql
WITH touched AS (
  UPDATE customer_sessions SET last_active_at = $2
  WHERE id = $1 AND last_active_at < $2 RETURNING user_id
)
UPDATE customer_accounts SET last_sign_in_at = $2
WHERE id IN (
  SELECT a.id FROM customer_accounts a JOIN touched t ON a.id::text = t.user_id
  WHERE a.last_sign_in_at < $2
  FOR UPDATE OF a SKIP LOCKED
)
```

**La parte de la cuenta no espera.** Cambiar la contraseña con un enlace y tomar la cuenta con Google actualizan primero la cuenta y después borran las sesiones. Con un `UPDATE` normal, las dos operaciones se esperan una a la otra y Postgres corta una: en el ensayo del 2026-12-17 cortó el cambio de contraseña (`deadlock detected`). Con `SKIP LOCKED`, las dos terminan. Si la cuenta está ocupada, esta vez no se anota; se anota en el uso siguiente, pasada 1 hora, contra un plazo de 365 días.

`a.id::text` convierte el `uuid` de la cuenta porque `customer_sessions.user_id` es texto: el paquete no conoce el tipo del id.

El paquete ya atiende la petición si esta escritura falla. La columna conserva su nombre; cambia su nota en `docs/database.dbml`. Renombrarla obligaría a tocar el borrado por plazo y sus pruebas sin cambiar nada para nadie.

**Alternativa.** Que el borrado mire las sesiones abiertas: la regla quedaría repartida en dos tablas, y una sesión cerrada ayer no contaría como uso.

### D13. La cookie de la tienda

La API decide cuándo vence la sesión; la cookie solo tiene que durar más. `shopCookiesFrom` da 400 días a `cuenta` (0 sigue borrándola); `cuenta_google` conserva la duración de la API.

En `src/lib/account-cookies.ts`:

- `ACCOUNT_MAX_AGE = 34_560_000` (400 días, en segundos);
- `renewsAccountCookie(pathname: string): boolean`;
- `renewAccountCookie(cookies, { secure }): void`, que no hace nada sin cookie;
- `clearSignedInCookies(cookies): void`, que borra `cuenta`, `carrito` y `ultimo_pedido`, las tres que hoy borra `salir.astro`. `cuenta_google` no se toca: vence sola a los 10 minutos.

El middleware renueva **antes** de llamar a la página, con `secure` si la dirección es `https`, como las demás cookies. `context.cookies` guarda una sola salida por nombre, así que si la página borra o cambia `cuenta`, gana la página.

Rutas que renuevan, con o sin barra final: `/cuenta` y lo que cuelga de ella, `/carrito`, `/pedido/<id>` y `/p/<slug>`. Son las que ya responden `Cache-Control` privado cuando hay sesión. Quedan fuera la portada y `/catalogo`, cuya respuesta es igual para todas, las fotos (`/m/*`) y `/pedido/<id>/vivo`, que es una conexión de avisos y no una página.

### D14. Cerrar sesión en todos los dispositivos

- **API:** `POST /customer/auth/logout/all`, con sesión obligatoria. `SignOutCustomerEverywhereUseCase` llama a `closeAll` y después a `closeCurrent`, que limpia la cookie. No hacen falta puertos nuevos.
- **Tienda:** un formulario en «Mis datos» envía `todos=si` a `/cuenta/salir`, que ya acepta solo `POST` y rechaza envíos de otros sitios. Funciona sin JavaScript.

`salir.astro` lee el formulario dentro de un `try/catch`: el botón «Cerrar sesión» de hoy puede llegar sin cuerpo, y leerlo sin cuidado daría un 500. Si `todos` no es `si`, sigue el camino de hoy, sin cambios.

| La API responde | Cookies | Destino |
|---|---|---|
| 204 | se borran las tres (D13) | `/cuenta/entrar?aviso=salir-todos-ok` |
| 401, o no hay cookie `cuenta` (no se llama a la API) | se borra `cuenta` | `/cuenta/entrar?volver=/cuenta/datos&aviso=sesion-ya-cerrada` |
| otro, o no responde | se conservan | `/cuenta/datos?aviso=salir-todos-error` |

| Código | Texto |
|---|---|
| `salir-todos-ok` | Cerraste la sesión en todos tus dispositivos. |
| `sesion-ya-cerrada` | Tu sesión ya estaba cerrada. Para cerrar las demás, entra y vuelve a pedirlo. |
| `salir-todos-error` | No pudimos cerrar tus sesiones. Intenta de nuevo. |

Va a la entrada y no a la portada porque la portada no puede variar por visita, y quien perdió un teléfono necesita leer que funcionó. `/cuenta/entrar` ya muestra avisos. `/cuenta/datos` aprende a mostrar `salir-todos-error`, y solo ese, arriba y con `role="alert"`, también cuando la API sigue caída y la página dice «No pudimos abrir tu cuenta».

La tarjeta va al final de «Mis datos»: título «¿Perdiste un teléfono?»; texto «Cierra tu sesión en todos los celulares y computadoras donde entraste, también en este.»; botón secundario «Cerrar sesión en todos mis dispositivos». No pregunta antes: está lejos de los demás botones, y volver a entrar lo deshace. «Cerrar sesión» sigue siendo un toque.

`/privacidad` gana la sección «Tu sesión en este navegador»:

- «Tu sesión queda abierta en este navegador hasta que la cierres o pase un año sin que la uses.»
- «En un teléfono prestado, toca «Cerrar sesión» al terminar.»
- «Para cerrarla en todos lados, entra a «Mis datos» y toca «Cerrar sesión en todos mis dispositivos». En los demás navegadores quedan el carrito y los pedidos que recuerdan, y se olvidan solos en 30 días como mucho.»

Una clienta que entra con Google puede volver a entrar sin escribir nada mientras su navegador tenga abierta la cuenta de Google. Es de Google, no de la tienda.

## Risks / Trade-offs

- **[Celular perdido o prestado con la sesión abierta]** → «Salir de todos mis dispositivos» desde otro; si no puede entrar, `reset-password`. El bloqueo de pantalla del celular sigue siendo la primera defensa.
- **[Cuenta compartida en el panel]** → Lo que hace cada persona queda a nombre de la misma cuenta, y «Salir de todos» saca a las demás; el diálogo lo avisa antes. Lo resuelve una cuenta por persona (parte 6).
- **[Dispositivo compartido en el panel]** → Quien lo toma actúa con la cuenta abierta. «Salir» está en todas las pantallas.
- **[Clienta que entra en un teléfono prestado y no cierra sesión]** → Quien lo use ve sus pedidos y sus datos por mucho más que los 30 días de hoy. `/privacidad` dice que toque «Cerrar sesión», y puede cerrarla desde su propio teléfono.
- **[Cuentas que tardan más en borrarse]** → Es lo buscado: se borran 365 días después del último uso, no de la última contraseña.
- **[Robo de la cookie]** → Es `httpOnly`, `Secure` y `SameSite=Lax`, y la clave no aparece en registros. A cambio de la comodidad, una copia robada sirve hasta que alguien cierre la sesión.
- **[Una respuesta atrasada pisa la cookie]** → Una página lenta puede llegar después de salir y reponer la cookie. No abre nada: su sesión ya no existe en la base, y la siguiente pantalla la borra. También puede borrar o reponer encima de una entrada recién hecha en otra pestaña; cuesta volver a entrar. En el panel se reduce con `renewedAt`. En la tienda se acepta: otra cookie auxiliar habría que borrarla en todos los lugares que hoy borran `cuenta`.
- **[El reloj del servidor salta hacia adelante]** → Un salto de 90 o 365 días cerraría las sesiones y el siguiente ingreso las borraría. Todos entran de nuevo; no se pierde otra cosa. Ya pasa hoy con `expires_at`.
- **[Una llamada más por pantalla]** → Va por la red interna y lee por llave primaria. Con 3 personas no se nota.
- **[Un celular con el panel abierto y la pantalla encendida cuenta como uso]** → Aceptado: es lo que se pidió.
- **[Pruebas de navegador que comparten una sesión]** → La prueba de salir abre la suya; si no, cerraría la de las demás.

## Migration Plan

1. Las dos migraciones corren antes de arrancar la API, como siempre. Entre una cosa y otra, entrar al panel puede fallar unos segundos.
2. Al abrir el panel, cada persona entra una vez más. Las clientas no notan nada: su cookie se alarga en la primera visita a una página con sesión. La que no vuelva en 30 días desde que entró pierde la cookie en su navegador y entra de nuevo.
3. Se comprueba en el panel: entrar, esperar 20 minutos, abrir otra pantalla, salir. En la tienda: una sesión abierta antes de publicar sigue dentro.

**Vuelta atrás.** La versión anterior no puede trabajar con las tablas nuevas, y ningún script deshace migraciones. Antes de volver el código hay que deshacer, con la versión nueva, **cada migración que la anterior no trae**. `migration:revert` deshace una por vez, empezando por la última.

| Se vuelve a una versión que… | Cuántas | Cuáles |
|---|---|---|
| ya tenía `live-order` | 2 | `1795600000002`, `1795600000001` |
| no tenía `live-order` (si los dos se publican juntos) | 4 | además `1795500000002` y `1795500000001` |

En el segundo caso se pierden los enlaces cortos de pedidos ya enviados; los enlaces largos siguen sirviendo. Dejar esas dos migraciones puestas no es opción: `orders.link_code` es obligatoria y el código anterior no la llena, así que nadie podría pedir.

En el servidor propio, con una copia hecha antes (`sudo deploy/backup.sh`):

```bash
COMPOSE stop shop admin api
# una vez por cada migración de la tabla
COMPOSE run --rm api node node_modules/typeorm/cli.js migration:revert -d dist/shared/infrastructure/database/data-source.js
git checkout <versión anterior>
sudo deploy/install.sh
```

En Coolify, el mismo `migration:revert` en la terminal del contenedor `api`, sin reiniciarlo entre medio (al arrancar vuelve a aplicarlas), y después desplegar el commit anterior.

La versión anterior exige la clave JWT: no borrarla de `deploy/.env` ni de Coolify hasta dar por buena la nueva. Cada persona del equipo entra de nuevo; a las clientas les vuelve el plazo de 30 días. Se ensaya en el stack local antes de publicar (tarea 7.2).
