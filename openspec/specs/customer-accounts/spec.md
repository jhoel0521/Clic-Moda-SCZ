# customer-accounts Specification

## Purpose

Que la clienta tenga una cuenta propia, separada del personal, identificada por su correo, para entrar con contraseña o con Google, completar su perfil con su WhatsApp y que el equipo lo valide a mano.

## Requirements

### Requirement: A customer signs up with her email and a password
El sistema SHALL crear una cuenta con el correo (recortado, en minúsculas, hasta 254 caracteres y con forma de correo) y una contraseña de 8 a 128 caracteres, y abrir su sesión. La cuenta nace sin nombre, sin WhatsApp y con el correo sin verificar. Si el correo ya tiene cuenta, MUST responder 422 en `email` con «Ese correo ya tiene cuenta. Entra con tu contraseña o con Google» sin crear nada.

#### Scenario: New account
- **WHEN** alguien se registra con `ana@correo.bo` y `clave-de-ana`
- **THEN** recibe 201 con la cuenta (`email`, `hasPassword: true`, `profileComplete: false`, sin la contraseña) y la cookie de sesión

#### Scenario: Email written with capitals and spaces
- **WHEN** alguien se registra con ` Ana@Correo.BO ` y después otra persona se registra con `ana@correo.bo`
- **THEN** la cuenta guarda `ana@correo.bo` y el segundo registro recibe 422 en `email`

#### Scenario: Email already has an account
- **WHEN** alguien se registra con un correo que ya tiene cuenta
- **THEN** recibe 422 en `email` con «Ese correo ya tiene cuenta. Entra con tu contraseña o con Google» y no se crea cuenta

#### Scenario: Not an email and short password
- **WHEN** alguien se registra con `ana-correo` y una contraseña de 7 caracteres
- **THEN** recibe 422 con un problema en `email` y otro en `password`, y no se crea cuenta

#### Scenario: Two sign-ups at once
- **WHEN** llegan a la vez dos registros con el mismo correo
- **THEN** uno crea la cuenta y el otro recibe 422 en `email`

### Requirement: A customer signs in with her email and password
El sistema SHALL abrir la sesión de la cuenta cuyo correo, normalizado como al registrarse, y contraseña coinciden. Un correo sin cuenta, una cuenta sin contraseña y una contraseña errada MUST responder igual: 401 con «El correo o la contraseña no coinciden», sin decir cuál falló.

#### Scenario: Right password
- **WHEN** la clienta entra con `ana@correo.bo` y su contraseña
- **THEN** recibe 200 con su cuenta y la cookie de sesión

#### Scenario: Unknown email and wrong password look the same
- **WHEN** alguien entra con un correo sin cuenta y, otra vez, con un correo con cuenta y una contraseña errada
- **THEN** las dos respuestas son 401 con «El correo o la contraseña no coinciden»

#### Scenario: Google account without a password
- **WHEN** alguien entra con contraseña usando el correo de una cuenta creada con Google
- **THEN** recibe el mismo 401

### Requirement: A customer signs in with Google when it is configured
Con Google configurado, el sistema SHALL dejar entrar con Google pidiendo `openid email profile`. Si Google no afirma que el correo está verificado, MUST rechazar la entrada con 403 sin crear ni cambiar nada. Sin `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`, la ruta MUST responder 404 y `GET /public/account-options` MUST decir `google: false`.

#### Scenario: Google email not verified
- **WHEN** Google devuelve un correo con `email_verified` falso
- **THEN** el regreso responde 403 y no se crea ni cambia ninguna cuenta

#### Scenario: Google not configured
- **WHEN** faltan las credenciales de Google
- **THEN** `GET /customer/auth/google/login` responde 404 y `GET /public/account-options` dice `google: false`

### Requirement: Google finds the account by its subject and then by email
El sistema SHALL buscar la cuenta por el identificador de Google y, si no hay, por el correo que Google dio. Sin cuenta MUST crearla con ese correo ya verificado, el nombre de Google (recortado a 80, nulo si viene vacío) y sin WhatsApp. Una cuenta de correo ya verificado MUST recibir el Google. MUST guardar solo el correo y el identificador de Google: ni foto ni tokens.

#### Scenario: First sign-in with Google
- **WHEN** una persona entra con Google por primera vez con `luz@gmail.com`
- **THEN** el sistema crea su cuenta con ese correo verificado, el nombre de Google y sin WhatsApp, y abre su sesión

#### Scenario: Returning with Google
- **WHEN** la misma persona vuelve a entrar con la misma cuenta de Google
- **THEN** se abre la cuenta que ya existe y no se crea otra

#### Scenario: Google for a verified email
- **WHEN** una cuenta con el correo verificado y con contraseña entra con un Google nuevo del mismo correo
- **THEN** la cuenta queda con ese Google, conserva su contraseña y su WhatsApp, y no se crea otra

#### Scenario: What is stored from Google
- **WHEN** una clienta entra con Google
- **THEN** la base guarda el correo y el identificador de Google en su cuenta, y ninguna foto ni token

### Requirement: Google wins over an unverified password account
Si el correo de Google es el de una cuenta cuyo correo nunca se verificó, el sistema SHALL sumarle el Google, marcar el correo como verificado, quitar la contraseña, cerrar todas sus sesiones, borrar sus enlaces de contraseña sin usar y borrar el WhatsApp con su validación. MUST conservar su carrito, su lista y sus pedidos.

#### Scenario: Someone registered her email first
- **WHEN** existe una cuenta con contraseña, WhatsApp y una sesión abierta cuyo correo nunca se verificó, y la dueña del correo entra con Google
- **THEN** la cuenta queda con Google, sin contraseña, sin WhatsApp y con el correo verificado; la sesión anterior ya no vale y el carrito, la lista y los pedidos siguen

### Requirement: The Google sign-in is bound to the browser that started it
El sistema SHALL aceptar el regreso de Google solo con el estado y la cookie de transacción del navegador que empezó la entrada, y una sola vez. Un regreso cancelado, con estado ausente, falsificado, repetido o vencido MUST responder 400 sin crear cuenta ni sesión.

#### Scenario: Customer cancels at Google
- **WHEN** la clienta rechaza el permiso en Google
- **THEN** el regreso responde 400 y no se crea cuenta ni sesión

#### Scenario: Forged state
- **WHEN** llega un regreso con un estado que no corresponde a la cookie de transacción
- **THEN** responde 400 y no se crea cuenta ni sesión

#### Scenario: Repeated return
- **WHEN** el mismo regreso, ya usado, se presenta otra vez
- **THEN** responde 400 y no se abre otra sesión

#### Scenario: Expired Google login
- **WHEN** el regreso llega más de 10 minutos después de empezar
- **THEN** responde 400 y no se abre sesión

### Requirement: The customer completes and edits her profile
Con sesión, `PATCH /customer/me` SHALL guardar el nombre (1 a 80 tras recortar), el WhatsApp (E.164) o los dos, y responder la cuenta. El perfil está completo con nombre y WhatsApp. El correo MUST NOT cambiar. Cambiar el WhatsApp MUST quitar su validación y borrar los enlaces de contraseña sin usar; los pedidos ya enlazados se quedan. Un WhatsApp sin validar MAY repetirse entre cuentas.

#### Scenario: Complete the profile
- **WHEN** una cuenta nueva guarda «Ana» y `+59171234567`
- **THEN** recibe 200 con `profileComplete: true` y `phoneValidated: false`

#### Scenario: Invalid profile data
- **WHEN** la clienta guarda un nombre vacío y el WhatsApp `71234567`
- **THEN** recibe 422 con un problema en `name` y otro en `phone`, y nada cambia

#### Scenario: Change a validated WhatsApp
- **WHEN** una cuenta con el WhatsApp validado y dos pedidos enlazados cambia a otro número
- **THEN** el número nuevo queda sin validar, sus enlaces de contraseña sin usar ya no sirven y los dos pedidos siguen en su historial

#### Scenario: Same WhatsApp in two accounts
- **WHEN** dos cuentas guardan `+59171234567` sin que nadie lo haya validado
- **THEN** las dos lo guardan

### Requirement: The customer changes her password
Con sesión, una cuenta con contraseña SHALL poder cambiarla dando la actual, y MUST quedar con la sesión de este navegador renovada, con otra cookie, y las demás cerradas. Una actual errada MUST responder 422 en `currentPassword`. Una cuenta sin contraseña MUST recibir 422 en `currentPassword` con «Tu cuenta entra con Google y no tiene contraseña».

#### Scenario: Change with the current password
- **WHEN** la clienta, con dos sesiones abiertas, cambia su contraseña con la actual correcta
- **THEN** recibe 200 y otra cookie; la cookie vieja de este navegador y la del otro ya no valen

#### Scenario: Wrong current password
- **WHEN** la clienta da una contraseña actual errada
- **THEN** recibe 422 en `currentPassword` y nada cambia

#### Scenario: Account without a password
- **WHEN** una cuenta creada con Google intenta cambiar la contraseña
- **THEN** recibe 422 en `currentPassword` con «Tu cuenta entra con Google y no tiene contraseña»

### Requirement: Customer sessions last until sign-out or a year without use
La sesión SHALL viajar solo en una cookie que el navegador no lee desde JavaScript y seguir abierta mientras se use; MUST vencer a los 365 días sin uso: puede hacerlo hasta 1 hora antes, nunca después. Al cerrar sesión MUST dejar de valer de inmediato. Una cookie ausente, vencida o desconocida MUST tratarse como sin sesión: una ruta de sesión opcional sigue sin cuenta y una que exige sesión responde 401.

#### Scenario: Sign out
- **WHEN** la clienta cierra sesión
- **THEN** su cookie deja de valer de inmediato, aunque alguien la haya copiado

#### Scenario: Used for years
- **WHEN** la clienta usa su cuenta una vez cada 300 días durante 3 años
- **THEN** su sesión sigue abierta y nunca se le pide la contraseña

#### Scenario: Expired session
- **WHEN** pasan 365 días desde el último uso de la sesión
- **THEN** `GET /customer/me` con esa cookie responde 401

#### Scenario: Unknown cookie
- **WHEN** `GET /customer/me` llega con una cookie de sesión inventada
- **THEN** responde 401

#### Scenario: Sessions open on deploy day
- **WHEN** se instala este cambio, una clienta tiene una sesión que aún no venció y vuelve antes de que su navegador borre la cookie, 30 días después de entrar
- **THEN** sigue dentro con la misma cookie y el plazo nuevo

#### Scenario: Sessions already expired on deploy day
- **WHEN** se instala este cambio y hay una sesión abierta hace 40 días
- **THEN** esa sesión no vuelve a servir

### Requirement: Customer authentication is rate limited
Entrar con contraseña SHALL admitir hasta `CUSTOMER_LOGIN_LIMIT` intentos (10) por correo normalizado en `CUSTOMER_AUTH_WINDOW_SECONDS` (600), aciertos incluidos. Registrarse, entrar, empezar y terminar la entrada con Google y usar un enlace de contraseña SHALL compartir un cupo por IP de `CUSTOMER_AUTH_LIMIT` (30) en esa ventana. Cambiar la contraseña SHALL contar por cuenta en el cupo de entrada. Pasado un límite, 429.

#### Scenario: Eleventh attempt for one email
- **WHEN** llegan 11 intentos de entrar con el mismo correo dentro de la ventana
- **THEN** el undécimo recibe 429, aunque la contraseña sea correcta

#### Scenario: Other emails are not affected
- **WHEN** un correo agotó su cupo de entrada
- **THEN** otro correo todavía puede entrar

#### Scenario: Thirty-first attempt from one IP
- **WHEN** una IP manda 31 registros o entradas con correos distintos dentro de la ventana
- **THEN** el trigésimo primero recibe 429

#### Scenario: Text that is not an email
- **WHEN** llegan 11 intentos de entrar con `x` como correo
- **THEN** ninguno recibe 429, porque solo cuentan en el cupo de la IP

### Requirement: Account settings are bounded
`CUSTOMER_LOGIN_LIMIT` y `CUSTOMER_AUTH_LIMIT` MUST ser enteros de 1 a 1000 y `CUSTOMER_AUTH_WINDOW_SECONDS` de 1 a 86400, con su valor por defecto. Un valor vacío de `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` o `GOOGLE_ISSUER` cuenta como ausente, y las dos credenciales MUST venir juntas o ninguna. `SHOP_PUBLIC_URL` y `GOOGLE_ISSUER` MUST ser URL absolutas. Un valor inválido MUST impedir el arranque.

#### Scenario: Only one Google credential
- **WHEN** la API arranca con `GOOGLE_CLIENT_ID` y sin `GOOGLE_CLIENT_SECRET`
- **THEN** no arranca y el error nombra las dos variables

#### Scenario: Defaults
- **WHEN** la API arranca fuera de producción sin ninguna variable de cuentas
- **THEN** arranca con Google apagado, `SHOP_PUBLIC_URL` `http://localhost:10012` y los límites 10, 30 y 600

#### Scenario: Empty issuer
- **WHEN** la API arranca con las dos credenciales y `GOOGLE_ISSUER` vacía
- **THEN** arranca y Google usa el emisor `https://accounts.google.com`

### Requirement: Production settings are pinned
Con `NODE_ENV=production`, `SHOP_PUBLIC_URL` MUST venir en la configuración y `GOOGLE_ISSUER` MUST estar vacía o ser `https://accounts.google.com`; si no, la API MUST NOT arrancar y el error nombra la variable.

#### Scenario: Production without the shop URL
- **WHEN** la API arranca con `NODE_ENV=production` y sin `SHOP_PUBLIC_URL`
- **THEN** no arranca y el error nombra `SHOP_PUBLIC_URL`

#### Scenario: Production with another issuer
- **WHEN** la API arranca con `NODE_ENV=production` y `GOOGLE_ISSUER` `http://127.0.0.1:9999`
- **THEN** no arranca y el error nombra `GOOGLE_ISSUER`

### Requirement: Staff find accounts by email or WhatsApp
`GET /customer-accounts?q=` SHALL, para Gerente y Atención, devolver hasta 20 cuentas cuyo correo normalizado o cuyo WhatsApp en E.164 es igual a `q`, con correo, nombre, WhatsApp, si está validado, si tiene contraseña y Google y su fecha de creación, más cuántas cuentas se crearon hoy y en los últimos 7 días en la hora de Bolivia. MUST NOT incluir el hash, las sesiones ni los enlaces.

#### Scenario: Search by email
- **WHEN** Atención busca `Ana@Correo.bo`
- **THEN** recibe la cuenta de `ana@correo.bo`, sin hash de contraseña

#### Scenario: Search by WhatsApp with two accounts
- **WHEN** dos cuentas tienen `+59171234567` sin validar y Atención busca ese número
- **THEN** recibe las dos

#### Scenario: Account volume
- **WHEN** hoy se crearon 3 cuentas y en los 6 días anteriores otras 4
- **THEN** la respuesta trae `newAccounts` con `today` 3 y `last7Days` 7

### Requirement: Staff validate a customer's WhatsApp by hand
`POST /customer-accounts/:id/whatsapp-validation` SHALL, para Gerente y Atención, marcar como validado el WhatsApp de la cuenta y guardar cuándo y quién. Un número validado MUST ser único: si otra cuenta ya lo tiene validado, MUST responder 409 `PHONE_ALREADY_VALIDATED` con el correo de esa cuenta en el mensaje, sin cambiar nada. Sin WhatsApp, 409 `ACCOUNT_WITHOUT_PHONE`. Validar otra vez la misma cuenta responde igual.

#### Scenario: Validate a WhatsApp
- **WHEN** Atención valida el WhatsApp de una cuenta que nadie más tiene validado
- **THEN** recibe 200, la cuenta queda con el número validado, la fecha y quién lo validó

#### Scenario: Number validated in another account
- **WHEN** Atención valida `+59171234567` y la cuenta de `luz@gmail.com` ya lo tiene validado
- **THEN** recibe 409 `PHONE_ALREADY_VALIDATED` con `luz@gmail.com` en el mensaje y nada cambia

#### Scenario: Account without WhatsApp
- **WHEN** Atención valida una cuenta sin WhatsApp
- **THEN** recibe 409 `ACCOUNT_WITHOUT_PHONE`

#### Scenario: Dispatch cannot validate
- **WHEN** una persona de Despacho llama a la ruta
- **THEN** recibe 403 y nada cambia

### Requirement: The manager deletes an account
`DELETE /customer-accounts/:id` SHALL, solo para el Gerente, borrar en una transacción la cuenta, su Google, sus sesiones, sus enlaces de contraseña, su lista y su carrito, y dejar sus pedidos sin cuenta. Una cuenta que no existe MUST responder 404. Atención MUST recibir 403.

#### Scenario: Delete an account
- **WHEN** el Gerente borra una cuenta con una sesión abierta, un producto en la lista y un pedido
- **THEN** recibe 204, la cookie de esa sesión ya no vale y el pedido sigue, sin cuenta

#### Scenario: Attention cannot delete
- **WHEN** Atención llama a la ruta
- **THEN** recibe 403 y la cuenta sigue

### Requirement: A customer can sign out everywhere
Con sesión, `POST /customer/auth/logout/all` SHALL cerrar todas las sesiones de la cuenta, incluida la que lo pide, y responder 204. Las sesiones de otras cuentas MUST seguir abiertas. Sin sesión MUST responder 401.

#### Scenario: Customer lost her phone
- **WHEN** la clienta tiene sesión en dos teléfonos y pide salir de todos desde uno
- **THEN** recibe 204 y las dos cookies dejan de valer

#### Scenario: Account that signs in with Google
- **WHEN** una clienta que entra con Google y no tiene contraseña pide salir de todos
- **THEN** recibe 204 y todas sus sesiones se cierran

#### Scenario: Another account
- **WHEN** una clienta sale de todos sus dispositivos
- **THEN** la sesión de otra clienta sigue abierta

### Requirement: Using a session never blocks a password change
Usar una sesión abierta y cambiar la contraseña de esa cuenta a la vez, con la clave actual, con un enlace o al entrar con Google, MUST NOT hacer fallar ninguna de las dos. Al terminar el cambio con un enlace, SHALL quedar cerrada toda sesión anterior.

#### Scenario: Session used during a password reset
- **WHEN** la clienta crea su contraseña nueva con un enlace mientras otro teléfono suyo usa la cuenta
- **THEN** la contraseña cambia sin error y el otro teléfono queda fuera
