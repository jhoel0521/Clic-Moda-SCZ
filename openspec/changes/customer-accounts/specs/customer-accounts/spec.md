# Spec Delta

## Purpose

Que la clienta tenga una cuenta propia, separada del personal, para entrar con su número de WhatsApp y una contraseña o con Google, y mantener sus datos y su sesión.

## ADDED Requirements

### Requirement: A customer signs up with her WhatsApp number and a password
El sistema SHALL crear una cuenta de clienta con nombre (1 a 80 caracteres tras recortar), WhatsApp en E.164 y contraseña de 8 a 128 caracteres, sin más reglas, y abrir su sesión. Si ya existe una cuenta con contraseña para ese número, MUST responder 422 en `phone` con un mensaje que lleva a entrar o a escribir a la tienda, sin crear nada.

#### Scenario: New account
- **WHEN** alguien se registra con «Ana», `+59171234567` y `clave-de-ana`
- **THEN** recibe 201 con la cuenta (nombre y WhatsApp, sin la contraseña) y la cookie de sesión

#### Scenario: Number already has a password
- **WHEN** alguien se registra con `+59171234567` y ya hay una cuenta con contraseña para ese número
- **THEN** recibe 422 en `phone` con «Ese número ya tiene cuenta. Entra con tu contraseña o escríbenos por WhatsApp» y no se crea cuenta

#### Scenario: Short password
- **WHEN** alguien se registra con una contraseña de 7 caracteres
- **THEN** recibe 422 en `password` y no se crea cuenta

#### Scenario: Two sign-ups at once
- **WHEN** llegan a la vez dos registros con el mismo número
- **THEN** uno crea la cuenta y el otro recibe 422 en `phone`

### Requirement: A customer signs in with her number and password
El sistema SHALL abrir la sesión de la cuenta cuyo número y contraseña coinciden. Un número desconocido y una contraseña errada MUST responder igual: 401 con el mismo mensaje y el mismo trabajo de verificación, sin revelar si el número tiene cuenta.

#### Scenario: Right password
- **WHEN** la clienta entra con `+59171234567` y su contraseña
- **THEN** recibe 200 con su cuenta y la cookie de sesión

#### Scenario: Unknown number and wrong password look the same
- **WHEN** alguien entra con un número sin cuenta y, otra vez, con un número con cuenta y una contraseña errada
- **THEN** las dos respuestas son 401 con «El número o la contraseña no coinciden»

### Requirement: A customer signs in with Google when it is configured
Con Google configurado, el sistema SHALL dejar entrar con Google: la primera vez MUST crear la cuenta con el nombre público de Google como nombre y sin teléfono; las siguientes MUST abrir la misma cuenta por proveedor e identificador. Sin `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`, su ruta MUST responder 404 y la ruta pública de opciones MUST decir que Google no está activo.

#### Scenario: First sign-in with Google
- **WHEN** una persona entra con Google por primera vez
- **THEN** el sistema crea su cuenta con el nombre de Google, sin teléfono, y abre su sesión

#### Scenario: Returning with Google
- **WHEN** la misma persona vuelve a entrar con la misma cuenta de Google
- **THEN** se abre la cuenta que ya existe y no se crea otra

#### Scenario: Google not configured
- **WHEN** faltan las credenciales de Google
- **THEN** `GET /customer/auth/google/login` responde 404 y `GET /public/account-options` dice `google: false`

### Requirement: The Google sign-in is bound to the browser that started it
El sistema SHALL aceptar el regreso de Google solo con el estado y la cookie de transacción del navegador que empezó la entrada, y una sola vez. Un regreso cancelado, con estado ausente, falsificado, repetido o vencido MUST NOT crear cuenta ni sesión.

#### Scenario: Customer cancels at Google
- **WHEN** la clienta rechaza el permiso en Google
- **THEN** el regreso responde con error y no se crea cuenta ni sesión

#### Scenario: Forged state
- **WHEN** llega un regreso con un estado que no corresponde a la cookie de transacción
- **THEN** responde 400 y no se crea cuenta ni sesión

#### Scenario: Repeated return
- **WHEN** el mismo regreso, ya usado, se presenta otra vez
- **THEN** responde 400 y no se abre otra sesión

### Requirement: An identity is linked by provider and subject, never by email
El sistema SHALL identificar una cuenta de Google por el par proveedor e identificador del proveedor. MUST NOT buscar ni unir cuentas por correo o por teléfono, y MUST NOT guardar correo, foto ni tokens del proveedor.

#### Scenario: What is stored from Google
- **WHEN** una clienta entra con Google
- **THEN** la base guarda el proveedor, el identificador y la cuenta, y ningún correo, foto ni token

#### Scenario: Number and Google without linking
- **WHEN** la misma persona se registra con su número y otro día entra con Google sin haberlo conectado
- **THEN** el sistema tiene dos cuentas distintas

### Requirement: Google is connected from the account
Una clienta con sesión SHALL poder conectar su Google a su cuenta. Si esa identidad de Google ya pertenece a otra cuenta, MUST negarse sin cambiar ninguna de las dos.

#### Scenario: Connect Google
- **WHEN** la clienta con sesión conecta una cuenta de Google que nadie usa
- **THEN** su cuenta queda con ese Google y después puede entrar con él

#### Scenario: Google of another account
- **WHEN** la clienta conecta un Google que ya es de otra cuenta
- **THEN** recibe un rechazo y las dos cuentas quedan como estaban

### Requirement: The customer edits her name and WhatsApp
Con sesión, la clienta SHALL poder ver y cambiar su nombre (1 a 80) y su WhatsApp (E.164). Si su cuenta tiene contraseña y el número nuevo ya es el de otra cuenta con contraseña, MUST responder 422 en `phone`. Una cuenta sin contraseña MAY usar cualquier número.

#### Scenario: Change the name
- **WHEN** la clienta cambia su nombre a «Ana María»
- **THEN** recibe 200 con el nombre nuevo

#### Scenario: Number of another password account
- **WHEN** una clienta con contraseña cambia su WhatsApp al número de otra cuenta con contraseña
- **THEN** recibe 422 en `phone` y su número no cambia

### Requirement: The customer changes or creates her password
Con sesión, la clienta SHALL poder cambiar su contraseña dando la actual, y MUST quedar con la sesión de este navegador renovada y las demás cerradas. Una cuenta sin contraseña SHALL poder crearla solo si tiene WhatsApp y ningún otro lo usa con contraseña.

#### Scenario: Change with the current password
- **WHEN** la clienta cambia su contraseña con la actual correcta
- **THEN** su sesión sigue abierta con otra cookie y sus otras sesiones se cierran

#### Scenario: Wrong current password
- **WHEN** la clienta da una contraseña actual errada
- **THEN** recibe 422 en `currentPassword` y nada cambia

#### Scenario: Google account without WhatsApp
- **WHEN** una cuenta creada con Google, sin WhatsApp, intenta crear una contraseña
- **THEN** recibe 422 en `phone` con «Primero guarda tu WhatsApp»

### Requirement: Customer sessions last 30 days and end on sign-out
La sesión SHALL viajar solo en una cookie que el navegador no lee desde JavaScript, durar como máximo `CUSTOMER_SESSION_DAYS` días (30 por defecto) y vencer también tras ese tiempo sin uso. Al cerrar sesión MUST dejar de valer de inmediato. Una cookie ausente, vencida o desconocida MUST tratarse como sin sesión, no como error.

#### Scenario: Sign out
- **WHEN** la clienta cierra sesión
- **THEN** su cookie deja de valer de inmediato, aunque alguien la haya copiado

#### Scenario: Expired session
- **WHEN** pasan más de 30 días desde que se abrió la sesión
- **THEN** las rutas de clienta responden como sin sesión

### Requirement: Customer sign-in and sign-up are rate limited
Entrar con contraseña SHALL admitir como máximo `CUSTOMER_LOGIN_LIMIT` intentos (10 por defecto) por número en `CUSTOMER_LOGIN_WINDOW_SECONDS` (600), o por IP si no hay número. Registrarse, empezar y terminar la entrada con Google y usar un enlace de contraseña SHALL compartir un cupo por IP de `CUSTOMER_SIGNUP_LIMIT` (20) en `CUSTOMER_SIGNUP_WINDOW_SECONDS` (600). Lo que pasa el límite MUST recibir 429.

#### Scenario: Eleventh attempt for one number
- **WHEN** llegan 11 intentos de entrar con el mismo número dentro de la ventana
- **THEN** el undécimo recibe 429, aunque la contraseña sea correcta

#### Scenario: Other numbers are not affected
- **WHEN** un número agotó su cupo de entrada
- **THEN** otro número todavía puede entrar

### Requirement: Account settings are bounded
Las variables de cuentas MUST tener un valor por defecto y un rango: `CUSTOMER_SESSION_DAYS` de 1 a 365, los límites de 1 a 1000, las ventanas de 1 a 86400 y `CUSTOMER_RESET_TTL_SECONDS` de 60 a 86400. `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` MUST venir juntas o ninguna, y `SHOP_PUBLIC_URL` y `GOOGLE_ISSUER` MUST ser URL absolutas. Un valor inválido MUST impedir el arranque.

#### Scenario: Only one Google credential
- **WHEN** la API arranca con `GOOGLE_CLIENT_ID` y sin `GOOGLE_CLIENT_SECRET`
- **THEN** no arranca y el error nombra las dos variables

#### Scenario: Defaults
- **WHEN** la API arranca sin ninguna variable de cuentas
- **THEN** arranca con sesión de 30 días, Google apagado y `SHOP_PUBLIC_URL` `http://localhost:10012`
