# Spec Delta

## Purpose

Que una clienta que olvidó su contraseña recupere su cuenta con un enlace de un solo uso que crea el equipo en el panel y le manda por WhatsApp, sin correo y sin canal propio.

## ADDED Requirements

### Requirement: Staff create a one-use password link for an account
`POST /customer-accounts/reset-links` con un WhatsApp SHALL, para Gerente y Atención, crear un enlace de un solo uso que vale `CUSTOMER_RESET_TTL_SECONDS` (3600 por defecto), invalidar los enlaces anteriores de esa cuenta y anotar quién lo creó. MUST responder con la dirección completa, armada con `SHOP_PUBLIC_URL`, el vencimiento, el nombre y el WhatsApp de la cuenta.

#### Scenario: Link created
- **WHEN** una persona de Atención crea un enlace para `+59171234567`, que tiene cuenta con contraseña
- **THEN** recibe 201 con `url` que empieza por `<SHOP_PUBLIC_URL>/cuenta/nueva-clave?t=`, el vencimiento a 60 minutos, el nombre y el WhatsApp

#### Scenario: A new link voids the previous one
- **WHEN** se crea un segundo enlace para la misma cuenta
- **THEN** el primero deja de servir

#### Scenario: Dispatch cannot create links
- **WHEN** una persona de Despacho llama a la ruta
- **THEN** recibe 403 y no se crea nada

### Requirement: Only accounts with a password get a link
La ruta SHALL responder 404 con un mensaje claro cuando el número no es de ninguna cuenta con contraseña, y 422 en `phone` cuando no es un E.164. MUST NOT decir nada más de la cuenta.

#### Scenario: No password account for the number
- **WHEN** el número no tiene cuenta, o solo tiene una cuenta de Google
- **THEN** recibe 404 con «Ese número no tiene una cuenta con contraseña»

### Requirement: The token is stored only as its hash
El token SHALL tener 256 bits aleatorios y guardarse solo como su SHA-256. MUST NOT quedar en registros ni en ninguna respuesta salvo la que lo crea.

#### Scenario: What the table holds
- **WHEN** se crea un enlace
- **THEN** la tabla guarda el hash, la cuenta, quién lo creó, el vencimiento y ningún token en claro

### Requirement: Using the link sets a new password and leaves one way in
`POST /customer/auth/reset` con el token y una contraseña nueva (8 a 128) SHALL poner esa contraseña, quitar los Google enlazados a la cuenta, cerrar todas sus sesiones y marcar el enlace como usado, todo o nada. Un token desconocido, usado o vencido MUST responder 404 sin cambiar nada.

#### Scenario: Link used
- **WHEN** la clienta usa un enlace vigente con `nueva-clave-123`
- **THEN** puede entrar con esa contraseña, su Google ya no está enlazado y sus sesiones anteriores no valen

#### Scenario: Link already used
- **WHEN** alguien usa otra vez el mismo enlace
- **THEN** recibe 404 con «El enlace venció o ya se usó. Pídenos otro por WhatsApp»

#### Scenario: Two uses at once
- **WHEN** llegan a la vez dos usos del mismo enlace con contraseñas distintas
- **THEN** uno cambia la contraseña y el otro recibe 404

### Requirement: Opening the link does not spend it
Solo el envío del formulario SHALL gastar el enlace. Abrir `/cuenta/nueva-clave?t=` MUST NOT llamar a la API ni gastar el token, porque WhatsApp abre los enlaces para mostrar la vista previa.

#### Scenario: Link preview
- **WHEN** WhatsApp abre el enlace para la vista previa y después la clienta lo abre
- **THEN** la clienta todavía puede poner su contraseña nueva
