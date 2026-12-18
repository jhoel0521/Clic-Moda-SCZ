# Spec Delta

## MODIFIED Requirements

### Requirement: An idle account is deleted when its term ends
El sistema SHALL borrar una cuenta de clienta cuyo último uso es de hace más de `RETENTION_IDLE_ACCOUNT_DAYS` días, igual que el borrado a pedido: sus sesiones, enlaces, lista y carrito se van con ella y sus pedidos quedan sin cuenta. MUST NOT borrar una cuenta con un pedido `RESERVING`, `RESERVED` o `CONFIRMING`, con un caso abierto o con una devolución `DUE`.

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

#### Scenario: Account with money to give back
- **WHEN** corre una pasada real y una cuenta se usó por última vez hace 400 días y su pedido entregado tiene una devolución `DUE`
- **THEN** la cuenta sigue igual; con la devolución `DONE`, se borra
