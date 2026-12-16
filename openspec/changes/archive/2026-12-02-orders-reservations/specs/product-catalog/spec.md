# Spec Delta

## MODIFIED Requirements

### Requirement: Products and variants are edited, never deleted
El sistema SHALL permitir al Gerente editar los datos de un producto y de sus variantes, agregar variantes nuevas, y activar o desactivar productos y variantes. El sistema MUST NOT permitir borrar productos ni variantes, para conservar el historial de inventario y de pedidos. Un producto o variante inactivo SHALL seguir visible para el personal. Cambiar el SKU de una variante que tiene movimientos de inventario o reservas MUST rechazarse como conflicto.

#### Scenario: Deactivate a product
- **WHEN** el Gerente desactiva un producto
- **THEN** el producto queda inactivo, conserva sus variantes y su historial y sigue apareciendo en el listado del personal con su estado

#### Scenario: Delete is not offered
- **WHEN** alguien intenta borrar un producto
- **THEN** el sistema no ofrece esa operación

#### Scenario: Change a SKU
- **WHEN** el Gerente intenta cambiar el SKU de una variante que ya tiene movimientos de inventario
- **THEN** el sistema lo rechaza como conflicto

#### Scenario: Change the SKU of a variant with reservations
- **WHEN** el Gerente intenta cambiar el SKU de una variante sin movimientos pero con una reserva
- **THEN** el sistema lo rechaza como conflicto
