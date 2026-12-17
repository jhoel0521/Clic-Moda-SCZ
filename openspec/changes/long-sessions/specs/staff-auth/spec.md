# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Staff can sign in with email and password
The system SHALL authenticate a staff member with email and password and return credentials that identify the user and all the roles they hold. The credentials MUST stop being valid when the person signs out, when their password changes, or after 90 days without use.

#### Scenario: Valid credentials
- **WHEN** a staff member submits a correct email and password
- **THEN** the system returns the person's roles and credentials that stay valid while they are used

#### Scenario: Wrong password or unknown email
- **WHEN** someone submits an unknown email or a wrong password
- **THEN** the system refuses with the same generic message in both cases and returns no credentials
