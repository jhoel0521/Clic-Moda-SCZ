# Spec Delta

## ADDED Requirements

### Requirement: Using an open session records the last use of the account
Usar una sesión abierta SHALL anotar en la cuenta la hora de la API como su último uso. Puede guardarla con hasta 1 hora de atraso, MUST NOT atrasarla nunca, y un fallo al guardarla MUST NOT impedir la petición.

#### Scenario: Using an open session
- **WHEN** una clienta con la sesión abierta hace 3 meses abre su cuenta
- **THEN** el último uso de su cuenta es la hora de esa visita

## MODIFIED Requirements

### Requirement: An idle account is deleted when its term ends
El sistema SHALL borrar una cuenta de clienta cuyo último uso es de hace más de `RETENTION_IDLE_ACCOUNT_DAYS` días, igual que el borrado a pedido: sus sesiones, enlaces, lista y carrito se van con ella y sus pedidos quedan sin cuenta. MUST NOT borrar una cuenta con un pedido `RESERVING`, `RESERVED` o `CONFIRMING`, o con un caso abierto.

#### Scenario: Account idle past the term
- **WHEN** corre una pasada real y una cuenta se usó por última vez hace 366 días con un plazo de 365, y tiene un pedido `PAID`
- **THEN** la cuenta ya no existe, el pedido `PAID` sigue con su cuenta en nulo y la pasada cuenta 1 cuenta borrada

#### Scenario: Account used recently
- **WHEN** corre una pasada real y una cuenta se usó hace 10 días
- **THEN** la cuenta sigue igual

#### Scenario: Account with an open order
- **WHEN** corre una pasada real y una cuenta se usó por última vez hace 400 días y tiene un pedido `RESERVED`
- **THEN** la cuenta sigue igual

#### Scenario: Signed in long ago but still in use
- **WHEN** corre una pasada real y una clienta escribió su contraseña por última vez hace 400 días, pero abrió «Mis pedidos» con esa sesión hace 10 días
- **THEN** la cuenta sigue igual

### Requirement: Each sign-in records the last use of the account
Abrir una sesión de clienta, con contraseña, con Google o con el enlace de contraseña, SHALL anotar en la cuenta, en la misma transacción que la sesión, la hora de la API como su último uso. Una cuenta que existía antes de este cambio MUST empezar con la hora de la migración.

#### Scenario: Sign-in updates the last use
- **WHEN** una clienta entra con su contraseña
- **THEN** su cuenta tiene como último uso la hora de esa entrada

#### Scenario: Existing accounts on deploy day
- **WHEN** corre la migración sobre una cuenta creada hace 2 años
- **THEN** su último uso es la hora de la migración y la primera pasada no la borra

#### Scenario: Older code still inserts
- **WHEN** después de la migración se inserta una cuenta o una clienta sin nombrar las columnas nuevas
- **THEN** la fila se crea con la hora de la inserción

### Requirement: The privacy page states the terms
`/privacidad` SHALL decir, con los números de la ruta de plazos, cuántos días después de cerrarse se borra un pedido que no se pagó con el nombre, el WhatsApp y la dirección de entrega, cuántos días sin usarla borran una cuenta sin pedidos en curso y cuántos días guardan lo borrado las copias de seguridad.

#### Scenario: Page with the terms
- **WHEN** una visita abre `/privacidad` y la API responde los plazos por defecto
- **THEN** lee «90 días», «365 días» y «14 días» en la sección «Cuánto tiempo guardamos tus datos»

#### Scenario: API without answer
- **WHEN** una visita abre `/privacidad` y la ruta de plazos no responde
- **THEN** la página responde 200, dice que los datos se borran pasado un plazo y ofrece escribir por WhatsApp para saberlo, sin inventar un número
