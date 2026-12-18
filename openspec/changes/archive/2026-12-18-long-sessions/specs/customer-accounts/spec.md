# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: Customer sessions last 30 days and end on sign-out`
- TO: `### Requirement: Customer sessions last until sign-out or a year without use`

## MODIFIED Requirements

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

## ADDED Requirements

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
