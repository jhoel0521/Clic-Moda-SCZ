# Design

## Context

Motivo y alcance: `proposal.md`. Lo que hay hoy y condiciona el diseño:

- **La API firma un JWT de 15 minutos** y entrega además un token de renovación, con un techo de 8 horas. Ninguna ruta lo acepta y el panel no lo guarda, así que la sesión muere a los 15 minutos.
- **El panel es un intermediario.** La cookie `clic_admin_session` (`httpOnly`, `SameSite=Lax`) guarda `{ token, user, expiresAt }`. El servidor del panel agrega el token a cada llamada; el navegador nunca lo ve.
- **Los roles se leen en la API en cada petición**, pero el menú y los botones salen de la copia `user` de la cookie. Hoy envejece 15 minutos como máximo.
- **El panel hace llamadas a la vez.** Cada pantalla con chats consulta cada 3 segundos, y una persona puede tener varias pestañas.
- **`@nestjs/authentication` admite una sola configuración de sesiones** (`session`), y la usan las clientas, con su cookie y sus 30 días.
- **La contraseña del personal** solo se cambia con el comando `reset-password`; no cierra nada.
- **Supuesto:** cada persona usa su propio celular o computadora. El dueño aún no lo confirmó. Si comparten uno, el diseño sirve igual, pero deben usar «Salir» al terminar.

## Goals / Non-Goals

**Goals:**

- Una sola sesión por entrada, que vive en la base y se puede cerrar al instante.
- Que ni las llamadas a la vez ni un corte de la API saquen a nadie.
- No cambiar lo que usan los scripts (`accessToken`, cookie del panel).

**Non-Goals:**

- Guardar el modelo del equipo, la IP o el lugar de cada sesión.
- Más de una instancia con almacenamiento distinto: la base sigue siendo una sola.

## Decisions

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

## Risks / Trade-offs

- **[Celular perdido o prestado con la sesión abierta]** → «Salir de todos mis equipos» desde otro equipo; si no puede entrar, `reset-password`. El bloqueo de pantalla del celular sigue siendo la primera defensa.
- **[Equipo compartido]** → Quien lo toma actúa con la cuenta de otra persona. «Salir» está en todas las pantallas. Si el dueño confirma que comparten equipos, se evalúa una sesión corta para ese caso, en otro change.
- **[Robo de la cookie]** → Es `httpOnly`, `Secure` y `SameSite=Lax`, y la clave no aparece en registros. A cambio de la comodidad, una copia robada sirve hasta que alguien cierre la sesión.
- **[Una llamada más por pantalla]** → Va por la red interna y lee por llave primaria. Con 3 personas no se nota.
- **[Un celular con el panel abierto y la pantalla encendida cuenta como uso]** → Aceptado: es lo que se pidió.
- **[Pruebas de navegador que comparten una sesión]** → La prueba de salir abre la suya; si no, cerraría la de las demás.

## Migration Plan

1. La migración corre antes de arrancar la API, como siempre. Entre una y otra, entrar puede fallar unos segundos.
2. Al abrir el panel, cada persona entra una vez más.
3. Se comprueba: entrar, esperar 20 minutos, abrir otra pantalla, salir.

**Vuelta atrás:** deshacer la migración y volver a las imágenes anteriores. Esa versión exige `AUTH_JWT_KEY`: no borrarla de `deploy/.env` hasta dar por buena la nueva. Cada persona entra de nuevo.
