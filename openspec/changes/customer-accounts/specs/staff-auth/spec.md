## ADDED Requirements

### Requirement: Customer credentials never open staff routes
The system MUST reject a customer session or token on every staff route, including routes that only require being authenticated, and MUST reject a staff credential where a customer session is required. Neither kind of credential SHALL be accepted as the other.

#### Scenario: Customer on a staff route
- **WHEN** un cliente con sesion llama a una ruta de personal, con o sin rol exigido
- **THEN** el sistema responde que hace falta autenticacion de personal o prohibido, y no ejecuta ninguna accion

#### Scenario: Staff on a customer route
- **WHEN** una persona del personal llama con su credencial a una ruta que exige sesion de cliente
- **THEN** el sistema responde que hace falta una sesion de cliente y no ejecuta ninguna accion
