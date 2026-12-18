# staff-auth Specification

## Purpose
Define cómo el personal de la tienda (Gerente, Despacho y Atención al Cliente) inicia sesión y cómo la API restringe sus rutas según el rol, para que ninguna operación de administración quede abierta al público.

## Requirements

### Requirement: Staff can sign in with email and password
The system SHALL authenticate a staff member with email and password and return credentials that identify the user and all the roles they hold. The credentials MUST stop being valid when the person signs out, when their password changes, or after 90 days without use.

#### Scenario: Valid credentials
- **WHEN** a staff member submits a correct email and password
- **THEN** the system returns the person's roles and credentials that stay valid while they are used

#### Scenario: Wrong password or unknown email
- **WHEN** someone submits an unknown email or a wrong password
- **THEN** the system refuses with the same generic message in both cases and returns no credentials

### Requirement: Sign-in attempts are rate limited per email
The system MUST refuse further sign-in attempts for an email after 5 attempts within 15 minutes, whatever their outcome, and the refusal SHALL apply even when the password is correct. Other emails MUST NOT be affected.

#### Scenario: Too many attempts
- **WHEN** a sixth sign-in attempt for the same email arrives within 15 minutes of the first
- **THEN** the system refuses it as too many requests, even with the correct password

#### Scenario: Other accounts unaffected
- **WHEN** an email has been blocked by the limit and a different email signs in correctly
- **THEN** the other email signs in normally

### Requirement: A user can hold several roles
The system SHALL allow a user to hold any number of roles at once (Gerente, Despacho, Atención al Cliente). A protected route MUST accept the user when at least one of their roles is allowed for that route.

#### Scenario: Several roles
- **WHEN** a user who holds both Despacho and Atención al Cliente calls a route reserved for Despacho
- **THEN** the system processes the request

#### Scenario: No role in common
- **WHEN** a user whose roles are all outside the allowed set calls a protected route
- **THEN** the system answers forbidden and performs no action

### Requirement: Roles restrict API routes
The system SHALL accept a protected route only when the request carries valid credentials whose roles include one allowed for that route. A request without valid credentials MUST be answered as unauthenticated, and a request without an allowed role as forbidden.

#### Scenario: No credentials
- **WHEN** a request to a protected route carries no credentials or expired ones
- **THEN** the system answers that authentication is required and performs no action

#### Scenario: Insufficient role
- **WHEN** a user with the Atención al Cliente role calls a route reserved for the Gerente
- **THEN** the system answers forbidden and performs no action

#### Scenario: Allowed role
- **WHEN** a user whose role is allowed for the route calls it with valid credentials
- **THEN** the system processes the request

### Requirement: Passwords are never stored in clear text
The system MUST store only a salted hash of each password and MUST NOT return or log a password or its hash in any response or log line.

#### Scenario: Stored credential
- **WHEN** a staff account is created
- **THEN** the stored credential is a salted hash that differs between two accounts with the same password

### Requirement: Initial manager account is created from configuration
The system SHALL create the first Gerente account from configured values on first setup, and MUST NOT ship with a default password in the repository.

#### Scenario: First setup
- **WHEN** the system is set up and no staff account exists
- **THEN** a Gerente account is created from the configured email and password

#### Scenario: Missing configuration
- **WHEN** the initial manager values are not configured
- **THEN** setup fails with an error that names the missing values and creates no account

### Requirement: Roles can be assigned from the command line
The system SHALL provide a command that an operator with access to the server runs without a package manager. It MUST let the operator search for a user, confirm the selected user, and choose the roles to assign through a multiple-selection form, and MUST change nothing until the operator confirms.

#### Scenario: Interactive assignment
- **WHEN** the operator runs the command, searches by part of a name or email, selects a user, confirms, and selects several roles
- **THEN** the user ends up holding exactly the selected roles

#### Scenario: Operator cancels
- **WHEN** the operator declines the confirmation
- **THEN** the system changes no roles and reports that nothing was changed

#### Scenario: Scripted use
- **WHEN** the operator passes the user's email and the list of roles as options together with an explicit confirmation option
- **THEN** the system assigns the roles without prompting

#### Scenario: No terminal and no options
- **WHEN** the command runs without an interactive terminal and without the options
- **THEN** it fails with a message that explains how to pass the options and changes nothing

### Requirement: Role changes are recorded
The system MUST record every role change with the user affected, the roles before and after, the time and the operating-system user who ran the command.

#### Scenario: Change recorded
- **WHEN** a role assignment is applied
- **THEN** a record with the user, the previous roles, the new roles, the time and the operator exists afterwards

### Requirement: At least one Gerente always remains
The system MUST refuse a role change that would leave no user with the Gerente role, and SHALL say so in its message.

#### Scenario: Removing the last Gerente
- **WHEN** an operator tries to remove the Gerente role from the only user who holds it
- **THEN** the system refuses, explains why and changes nothing

### Requirement: Customer and staff credentials never open each other's routes
Una ruta del personal es la que no lleva `@Public()` ni `@CustomerRoute`, también las de `customer-accounts`; una de clienta, la que lleva `@CustomerRoute`. El sistema MUST NOT aceptar una sesión de clienta en ninguna ruta del personal, tampoco en `GET /auth/me`, y MUST NOT aceptar un token del personal como sesión de clienta. Ninguna de las dos credenciales SHALL valer como la otra.

#### Scenario: Customer session on staff routes
- **WHEN** se llama a cada ruta del personal con solo una cookie de sesión de clienta válida
- **THEN** cada una responde 401 y no ejecuta nada

#### Scenario: Staff token on customer routes
- **WHEN** se llama a cada ruta de clienta con solo un token válido del Gerente
- **THEN** las que exigen sesión de clienta responden 401 y las de sesión opcional responden como sin sesión

#### Scenario: Both credentials together
- **WHEN** una petición a `GET /auth/me` trae el token del Gerente y una cookie de sesión de clienta
- **THEN** responde con el Gerente y nada de la clienta

### Requirement: A staff session lasts until someone ends it or 90 days without use
Una sesión del personal SHALL seguir abierta mientras se use, sin un máximo desde que se abrió, y cada uso MUST renovar su plazo. El sistema MUST cerrarla a los 90 días sin uso: puede hacerlo hasta 1 hora antes, nunca después. Reiniciar o actualizar la API MUST NOT cerrar sesiones.

#### Scenario: Used for months
- **WHEN** una persona usa su sesión al menos una vez cada 80 días durante un año
- **THEN** la sesión sigue abierta y nunca se le pide la contraseña

#### Scenario: Unused for 90 days
- **WHEN** pasan 90 días desde el último uso y llega una petición con esa sesión
- **THEN** la API responde 401 y no ejecuta nada

#### Scenario: API restarted
- **WHEN** la API se reinicia con una sesión abierta
- **THEN** la sesión sirve después del reinicio

#### Scenario: Renewal fails
- **WHEN** una petición trae una sesión válida y no se puede guardar su último uso
- **THEN** la petición se atiende igual

### Requirement: Signing out ends the session on the server
Al salir, el sistema SHALL cerrar esa sesión en el servidor de inmediato, y su clave MUST NOT volver a servir. Las demás sesiones de la persona MUST seguir abiertas.

#### Scenario: Key used after signing out
- **WHEN** una persona sale y después llega una petición con la clave de esa sesión
- **THEN** la API responde 401

#### Scenario: Another device stays signed in
- **WHEN** una persona tiene sesión en el celular y en la computadora y sale en el celular
- **THEN** la sesión de la computadora sigue sirviendo

### Requirement: Staff can sign out everywhere
Una persona del equipo SHALL poder cerrar de una vez todas sus sesiones, incluida la que usa para pedirlo. Las sesiones de otras personas MUST seguir abiertas.

#### Scenario: Lost phone
- **WHEN** una persona con sesión en dos dispositivos pide salir de todos desde uno de ellos
- **THEN** la API responde 401 a las dos sesiones

#### Scenario: Other people unaffected
- **WHEN** una persona sale de todos sus dispositivos
- **THEN** la sesión de otra persona del equipo sigue sirviendo

### Requirement: Changing the password ends every session
Al cambiar la contraseña de una persona, el sistema SHALL cerrar todas sus sesiones en la misma operación. Una entrada comprobada con la contraseña anterior MUST NOT dejar una sesión abierta después del cambio.

#### Scenario: Password changed
- **WHEN** se cambia la contraseña de una persona con dos sesiones abiertas
- **THEN** las dos responden 401 y la persona entra con la contraseña nueva

#### Scenario: Sign-in at the same time
- **WHEN** una entrada con la contraseña anterior y el cambio de contraseña ocurren a la vez
- **THEN** al terminar los dos no queda ninguna sesión abierta con la contraseña anterior

### Requirement: Giving roles back does not reopen old sessions
Mientras una persona no tenga ningún rol, sus sesiones MUST NOT servir. Al darle roles a quien no tenía ninguno, el sistema SHALL cerrar las sesiones que hubiera antes, de modo que tenga que entrar con su contraseña.

#### Scenario: Roles removed and given back
- **WHEN** a una persona con la sesión abierta le quitan todos los roles y después le devuelven uno
- **THEN** la sesión de antes responde 401 en los dos momentos y la persona entra con su contraseña

#### Scenario: One role changed for another
- **WHEN** a una persona con la sesión abierta le cambian el rol de Despacho por el de Atención
- **THEN** su sesión sigue abierta con el rol nuevo

### Requirement: Session keys are never stored in clear text
El sistema MUST guardar de cada sesión solo una huella de su clave, que no permite reconstruirla. La clave SHALL aparecer únicamente en la respuesta que abre la sesión y MUST NOT aparecer en registros ni en otras respuestas.

#### Scenario: Stored session
- **WHEN** una persona entra
- **THEN** la clave que recibe no está en la base de datos ni en los registros de la API

#### Scenario: Altered key
- **WHEN** llega una clave con el identificador de una sesión real y otro secreto
- **THEN** la API responde 401 y el último uso de esa sesión no cambia
