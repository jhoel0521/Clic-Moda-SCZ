# Spec Delta

## MODIFIED Requirements

### Requirement: The account lists its orders without personal data
`GET /customer/orders?page=` SHALL devolver los pedidos de la cuenta con sesión, del más nuevo al más viejo, 20 por página, con `total` y `page`, y cada pedido con las claves de la vista pública (`id`, `code`, `status`, `deliveryMode`, `deliveryStatus`, `totalCents`, `expiresAt`, `createdAt` y sus líneas). `page` MUST ser un entero de 1 a 1000 (422 si no) y una página pasada del final viene vacía. MUST NOT incluir teléfono, nombres ni dirección.

#### Scenario: Two orders
- **WHEN** la cuenta tiene un pedido `PAID` de ayer, entregado a domicilio, y uno `RESERVED` de hoy
- **THEN** la primera página trae primero el `RESERVED` y después el `PAID` con `deliveryStatus` `DELIVERED`, con `total` 2, sin teléfono, nombres ni dirección

#### Scenario: Second page
- **WHEN** la cuenta tiene 25 pedidos y pide la página 2
- **THEN** recibe 5 pedidos y `total` 25

#### Scenario: Page out of range
- **WHEN** la cuenta pide `page=0` y, otra vez, `page=9` con 25 pedidos
- **THEN** la primera respuesta es 422 en `page` y la segunda trae una lista vacía con `total` 25

#### Scenario: Without a session
- **WHEN** se pide `GET /customer/orders` sin sesión
- **THEN** responde 401
