# Spec Delta

## ADDED Requirements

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
