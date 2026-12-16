# customer-password-recovery Specification

## Purpose

Que una clienta que olvidó su contraseña, o que entra solo con Google y quiere una, la ponga con un enlace de un solo uso que crea el equipo en el panel y le manda a su WhatsApp, sin correo de la tienda y sin canal propio.

## Requirements

### Requirement: Staff create a one-use password link for an account
`POST /customer-accounts/:id/reset-links` SHALL, para Gerente y Atención, crear un enlace de un solo uso que vale 60 minutos, invalidar los anteriores de esa cuenta y anotar quién lo creó. MUST responder con `Cache-Control: no-store`, la dirección armada con `SHOP_PUBLIC_URL`, el vencimiento, el correo, el nombre y el WhatsApp. La cuenta MUST tener WhatsApp, validado o no; sin él responde 409 `ACCOUNT_WITHOUT_PHONE`.

#### Scenario: Link created
- **WHEN** una persona de Atención crea un enlace para una cuenta con WhatsApp
- **THEN** recibe 201 con `url` que empieza por `<SHOP_PUBLIC_URL>/cuenta/nueva-clave?t=`, el vencimiento a 60 minutos, el correo, el nombre, el WhatsApp y `Cache-Control: no-store`

#### Scenario: A new link voids the previous one
- **WHEN** se crea un segundo enlace para la misma cuenta
- **THEN** el primero deja de servir

#### Scenario: Dispatch cannot create links
- **WHEN** una persona de Despacho llama a la ruta
- **THEN** recibe 403 y no se crea nada

#### Scenario: Account without WhatsApp for the link
- **WHEN** Atención crea un enlace para una cuenta sin WhatsApp
- **THEN** recibe 409 `ACCOUNT_WITHOUT_PHONE` y no se crea nada

#### Scenario: Unknown account
- **WHEN** el id no es de ninguna cuenta
- **THEN** recibe 404 `ACCOUNT_NOT_FOUND`

### Requirement: The token is stored only as its hash
El token SHALL tener 256 bits aleatorios y guardarse solo como su SHA-256. MUST NOT escribirse en los registros de la API ni salir en ninguna respuesta salvo la que lo crea.

#### Scenario: What the table holds
- **WHEN** se crea un enlace
- **THEN** la tabla guarda el hash, la cuenta, quién lo creó y el vencimiento, y ningún token en claro

### Requirement: Using the link sets a new password
`POST /customer/auth/reset` con el token y una contraseña nueva (8 a 128) SHALL poner o reemplazar la contraseña, cerrar todas las sesiones de la cuenta y marcar el enlace como usado, todo o nada. MUST NOT quitar el Google. Un token desconocido, usado o vencido MUST responder 404 `RESET_LINK_INVALID` sin cambiar nada; una contraseña corta MUST responder 422 en `password` sin gastar el enlace.

#### Scenario: Link used
- **WHEN** la clienta usa un enlace vigente con `nueva-clave-123`
- **THEN** recibe 204, puede entrar con esa contraseña y sus sesiones anteriores no valen

#### Scenario: Google account gets a password
- **WHEN** una cuenta creada con Google usa un enlace vigente
- **THEN** puede entrar con la contraseña nueva y también con Google

#### Scenario: Link already used
- **WHEN** alguien usa otra vez el mismo enlace
- **THEN** recibe 404 con «El enlace venció o ya se usó. Pídenos otro por WhatsApp»

#### Scenario: Short password keeps the link
- **WHEN** la clienta manda una contraseña de 7 caracteres con un enlace vigente
- **THEN** recibe 422 en `password` y el enlace todavía sirve

#### Scenario: Two uses at once
- **WHEN** llegan a la vez dos usos del mismo enlace con contraseñas distintas
- **THEN** uno cambia la contraseña y el otro recibe 404
