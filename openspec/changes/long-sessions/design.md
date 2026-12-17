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
- **Supuesto:** cada persona usa su propio celular o computadora. El dueño aún no lo confirmó. Si comparten uno, el diseño sirve igual, pero deben usar «Salir» al terminar.

## Goals / Non-Goals

**Goals:**

- Una sola sesión por entrada, que vive en la base y se puede cerrar al instante.
- Que ni las llamadas a la vez ni un corte de la API saquen a nadie.
- No cambiar lo que usan los scripts (`accessToken`, cookie del panel).
- Que las clientas con la sesión abierta sigan dentro al publicar.

**Non-Goals:**

- Unir las sesiones del equipo y de las clientas: siguen separadas, con su tabla, su cookie y sus rutas.
- Guardar el modelo del equipo, la IP o el lugar de cada sesión.
- Más de una instancia con almacenamiento distinto: la base sigue siendo una sola.

## Decisions

| | Panel (equipo) | Tienda (clientas) |
|---|---|---|
| Dónde vive la sesión | `staff_sessions`, nueva | `customer_sessions`, ya existe |
| Se cierra sin uso a los | 90 días | 365 días |
| Se renueva | con cada uso, como mucho una vez por hora | igual |
| Cookie del navegador | 400 días, renovada en cada pantalla | 400 días, renovada en las páginas con sesión |
| Salir de todos los equipos | en el diálogo de «Salir» | en «Mis datos» |

El panel abre pedidos, teléfonos y cobros de todas las clientas, así que su plazo es más corto. El de la tienda es igual al de borrar una cuenta sin uso. D1 a D10 son del panel; D11 a D14, de la tienda.

### D1. Sesión guardada en la base, no token que se renueva

Entrar crea una fila en `staff_sessions` y devuelve una clave al azar. Cada petición busca la fila; cerrar la sesión es borrarla.

**Alternativas.**

- *Usar el token de renovación que ya existe.* El paquete trata dos usos del mismo token como un robo y cierra la sesión completa. Dos pestañas que renuevan a la vez bastan para sacar a la persona: es la falla que queremos quitar, más difícil de reproducir.
- *Un JWT de 90 días.* No se puede cerrar antes de que venza.
- *Las sesiones del paquete.* Su configuración es única y ya es la de las clientas: cambiarla mezclaría las dos.

### D2. La clave usa `ApiKeyProvider` del paquete

Ya está instalado. Da claves `<prefijo>_<id>_<secreto>` con 256 bits al azar, guarda solo su SHA-256 y compara en tiempo constante, con el mismo trabajo si el id no existe. El prefijo es `staff`.

`StaffSessionAuth` lo extiende: `findKey(id)` lee la sesión y a la persona con sus roles actuales, y devuelve `null` si no tiene roles. **Renueva el último uso después de comprobar el secreto**, nunca en `findKey`: si no, quien conozca solo el id podría mantener viva una sesión ajena.

Un token viejo (JWT) no lleva el prefijo, así que recibe 401 y la persona vuelve a entrar.

### D3. Dominio y plazo

`StaffSession` (entidad) guarda `id`, `keyHash`, `userId`, `createdAt` y `lastUsedAt`. Ella decide:

- `expiresAt()`: último uso + 90 días;
- `needsRenewal(now)`: pasó 1 hora o más desde el último uso.

Renovar como mucho una vez por hora evita una escritura en cada consulta de 3 segundos. La escritura es `UPDATE … WHERE id = $1 AND last_used_at < $2`: si varias peticiones llegan a la vez, ninguna atrasa la hora. Si falla, se registra un aviso y la petición sigue. La hora sale de `CLOCK`.

Abrir una sesión borra las que llevan más de 90 días sin uso, de cualquier persona. No hace falta un trabajo programado.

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
| `TypeOrmStaffSessionsRepository`, `StaffSessionOrmEntity` | infrastructure | Postgres |
| `StaffSessionAuth`, `StaffSessionKeys` | infrastructure | D2; el segundo llama a `generate()` del primero |

`StaffSessionsRepository` tiene una prueba de contrato (`staff-sessions-repository.contract.ts`) que corre contra el falso en memoria y contra Postgres. `replacePassword` se suma al contrato de `UsersRepository`, que ya existe. `StaffSessionKeysPort` tiene un solo adaptador y una prueba propia.

Se retiran `AccessTokenIssuerPort` con su adaptador y su falso, `StaffJwtAuth` y las tres piezas de los tokens de renovación.

### D6. Entrar mientras cambia la contraseña

Sin cuidado, una entrada comprobada con la contraseña vieja podría guardar su sesión justo después de que el cambio cerró las demás. `open` recibe la huella de la contraseña que se comprobó e inserta así:

```sql
INSERT INTO staff_sessions (…)
SELECT … FROM users WHERE id = $userId AND password_hash = $verified FOR SHARE
```

`replacePassword` actualiza primero `users` y después borra las sesiones, en la misma transacción. Si el cambio va primero, el `INSERT` espera, vuelve a mirar la huella, no encuentra fila y `open` devuelve `false`: la persona recibe «Credenciales inválidas». Si la entrada va primero, el cambio espera y después borra esa sesión.

### D7. Rutas

- `POST /auth/login`: igual que hoy, sin `refreshToken`. `expiresInSeconds` vale 90 días.
- `POST /auth/logout`: 204. Cierra la sesión de la petición, que sale de `@CurrentSession()` (`keyId`).
- `POST /auth/logout/all`: 204. Cierra todas las de la persona.
- `GET /auth/me`: sin cambios.

Las dos nuevas exigen sesión del personal y no piden un rol. El límite de 5 entradas cada 15 minutos no cambia.

### D8. El panel comprueba la sesión en cada pantalla

La cookie pasa a ser `{ token, user }`, con 400 días de vida. **La cookie no decide cuándo vence la sesión: lo decide la API.** `user` es una copia para cuando la API no responde.

```
pantalla (no /api/*, no archivos)
  sin cookie ------------------------------> /login?next=<ruta>
  con cookie --> GET /auth/me (máximo 3 s)
                   200 --> usa y guarda los datos nuevos; renueva la cookie
                   401 --> borra la cookie --> /login?next=<ruta>
                   otro / sin respuesta --> usa la copia; no toca la cookie

/api/*  --> sin cookie, 401; con cookie, la API decide
```

- `/login` también comprueba la cookie. Si no, una cookie muerta llevaría de `/login` a `/` y de vuelta, y se perdería la pantalla pedida.
- `/api/*` no renueva ni borra la cookie. Una respuesta atrasada podría volver a ponerla después de salir, o borrar la de una entrada recién hecha en otra pestaña.
- La copia solo decide qué botones se ven. La API revisa los roles en cada acción.

**Alternativa.** Comprobar solo cada cierto tiempo: ahorra una llamada interna por pantalla, pero deja ver permisos viejos y obliga a guardar cuándo se comprobó.

### D9. Salir

`POST /api/logout` recibe `{ everywhere: boolean }`:

| Pedido | La API responde 204 o 401 | La API falla o no responde |
|---|---|---|
| Este equipo | borra la cookie, 200 | borra la cookie, 200 |
| Todos | 204: borra la cookie, 200. 401: responde 401 | conserva la cookie, 502 |

Con «este equipo» y la API caída, la clave desaparece con la cookie: nadie más la tiene, y la fila se borra a los 90 días. Con «todos», un 401 significa que esta sesión ya estaba cerrada, y no prueba que las otras lo estén: la persona entra y lo repite.

El diálogo usa `ui/dialog.tsx` y `Button`, con los mismos tokens. «Salir» era un toque directo; con sesiones de meses, un toque por error en el teléfono cuesta escribir la contraseña. El foco empieza en «Volver» (`data-safe`). Si el propio panel no responde, muestra «No pudimos cerrar la sesión. Revisa tu conexión e intenta de nuevo.»

### D10. Variables que se van

`AUTH_JWT_KEY`, `AUTH_JWT_ISSUER` y `AUTH_JWT_AUDIENCE` salen del esquema, de los archivos de Compose, de los ejemplos, de `install.sh` y de los documentos. El esquema ignora las que sobren, así que un servidor que aún las tenga arranca igual.

`docs/operacion.md` cambia «cambiar `AUTH_JWT_KEY` cierra todas las sesiones» por `TRUNCATE staff_sessions`, agrega qué hacer si se pierde un celular y corrige la sección 14, que hoy dice que la contraseña se cambia desde el panel: esa pantalla no existe, se usa `reset-password`.

### D11. La sesión de la clienta pierde su tope fijo

En `customer-authentication.options.ts`: `idleTtl: '365d'`, `touchInterval: '1h'` y `absoluteTtl: '36500d'`. El paquete siempre pide un tope, y 100 años es casi el máximo que acepta; en la práctica solo cuenta el plazo sin uso.

Dos ajustes en `TypeOrmCustomerSessionStore`:

- `createSession` borra hoy las sesiones con `expires_at` pasado. Con ese tope no borraría nunca, así que también borra las que llevan más de 365 días sin uso. El plazo es una constante que comparten las opciones y el almacén.
- `touchSession` anota el uso también en la cuenta (D12).

`1795600000002-ExtendCustomerSessions` pone `expires_at = created_at + 36500 días` solo a las sesiones que aún no vencieron. `down` las devuelve a 30 días desde que se abrieron.

**Alternativa.** Mover `expires_at` con cada uso: el paquete lo trata como fijo y lo copia al cambiar la contraseña; habría dos plazos que mantener iguales.

### D12. El último uso de la cuenta

`touchSession` actualiza la sesión y `customer_accounts.last_sign_in_at` en una sola sentencia, y solo hacia adelante:

```sql
WITH touched AS (
  UPDATE customer_sessions SET last_active_at = $2
  WHERE id = $1 AND last_active_at < $2 RETURNING user_id
)
UPDATE customer_accounts a SET last_sign_in_at = $2
FROM touched t WHERE a.id::text = t.user_id AND a.last_sign_in_at < $2
```

Toca primero la sesión y después la cuenta, el mismo orden que el borrado de una cuenta, para que no se bloqueen entre sí. El paquete ya atiende la petición si esta escritura falla.

La columna conserva su nombre; cambia su nota en `docs/database.dbml`. Renombrarla obligaría a tocar el borrado por plazo y sus pruebas sin cambiar nada para nadie.

**Alternativa.** Que el borrado mire las sesiones abiertas: la regla quedaría repartida en dos tablas, y una sesión cerrada ayer no contaría como uso.

### D13. La cookie de la tienda

La API decide cuándo vence la sesión; la cookie solo tiene que durar más. `shopCookiesFrom` da 400 días a `cuenta` (0 sigue borrándola); `cuenta_google` conserva la duración de la API.

El middleware la renueva **antes** de llamar a la página, en `/cuenta/*`, `/carrito`, `/pedido/*` y `/p/<slug>`. Así, si la página la borra o la cambia, gana la página. Esas respuestas ya son privadas cuando hay sesión. La portada y `/catalogo` no la renuevan: su respuesta debe ser igual para todas.

### D14. Cerrar sesión en todos los equipos

- **API:** `POST /customer/auth/logout/all`, con sesión obligatoria. `SignOutCustomerEverywhereUseCase` llama a `closeAll` y después a `closeCurrent`, que limpia la cookie. No hacen falta puertos nuevos.
- **Tienda:** un formulario en «Mis datos» envía `todos=si` a `/cuenta/salir`, que ya acepta solo `POST` y rechaza envíos de otros sitios. Funciona sin JavaScript.

| La API responde | Cookies | Destino |
|---|---|---|
| 204 | se borran las tres | `/` |
| 401 | se borra `cuenta` | `/cuenta/entrar?volver=/cuenta/datos`, «Tu sesión venció. Entra otra vez» |
| otro, o no responde | se conservan | `/cuenta/datos?aviso=salir-todos-error` |

El aviso se muestra aunque la API siga caída y la página diga «No pudimos abrir tu cuenta». No pregunta antes: está en «Mis datos», lejos de los demás botones, y volver a entrar lo deshace. «Cerrar sesión» sigue siendo un toque.

Una clienta que entra con Google puede volver a entrar sin escribir nada mientras su navegador tenga abierta la cuenta de Google. Es de Google, no de la tienda.

## Risks / Trade-offs

- **[Celular perdido o prestado con la sesión abierta]** → «Salir de todos mis equipos» desde otro equipo; si no puede entrar, `reset-password`. El bloqueo de pantalla del celular sigue siendo la primera defensa.
- **[Equipo compartido]** → Quien lo toma actúa con la cuenta de otra persona. «Salir» está en todas las pantallas. Si el dueño confirma que comparten equipos, se evalúa una sesión corta para ese caso, en otro change.
- **[Clienta que entra en un teléfono prestado y no cierra sesión]** → Quien lo use ve sus pedidos y sus datos por mucho más que los 30 días de hoy. `/privacidad` dice que toque «Cerrar sesión», y puede cerrarla desde su propio teléfono.
- **[Cuentas que tardan más en borrarse]** → Es lo buscado: se borran 365 días después del último uso, no de la última contraseña.
- **[Robo de la cookie]** → Es `httpOnly`, `Secure` y `SameSite=Lax`, y la clave no aparece en registros. A cambio de la comodidad, una copia robada sirve hasta que alguien cierre la sesión.
- **[Una llamada más por pantalla]** → Va por la red interna y lee por llave primaria. Con 3 personas no se nota.
- **[Un celular con el panel abierto y la pantalla encendida cuenta como uso]** → Aceptado: es lo que se pidió.
- **[Pruebas de navegador que comparten una sesión]** → La prueba de salir abre la suya; si no, cerraría la de las demás.

## Migration Plan

1. Las dos migraciones corren antes de arrancar la API, como siempre. Entre una cosa y otra, entrar al panel puede fallar unos segundos.
2. Al abrir el panel, cada persona entra una vez más. Las clientas no notan nada: su cookie se alarga en la primera visita a una página con sesión.
3. Se comprueba en el panel: entrar, esperar 20 minutos, abrir otra pantalla, salir. En la tienda: una sesión abierta antes de publicar sigue dentro.

**Vuelta atrás:** deshacer las dos migraciones y volver a las imágenes anteriores. Esa versión exige `AUTH_JWT_KEY`: no borrarla de `deploy/.env` hasta dar por buena la nueva. Cada persona del equipo entra de nuevo; a las clientas les vuelve el plazo de 30 días.
