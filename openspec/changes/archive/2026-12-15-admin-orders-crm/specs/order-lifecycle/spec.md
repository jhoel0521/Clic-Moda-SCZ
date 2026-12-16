# Spec Delta

## ADDED Requirements

### Requirement: Confirming a payment can require the status that was read
«Confirmar pago» SHALL aceptar un estado esperado opcional. Si el pedido, ya conciliado, no está en ese estado, MUST responder 409 `ORDER_STATUS_CHANGED` con el estado actual, sin anotar el pago, sin abrir un caso y sin tocar otro pedido. Sin estado esperado, confirmar sigue igual.

#### Scenario: Expected status matches
- **WHEN** Atención confirma `A-0012` `RESERVED` con el estado esperado `RESERVED`
- **THEN** el pedido pasa a `CONFIRMING` como siempre

#### Scenario: Expected status no longer holds
- **WHEN** Atención confirma con el estado esperado `RESERVED` un pedido que ya venció
- **THEN** recibe 409 `ORDER_STATUS_CHANGED` con `EXPIRED` y el pedido no tiene pago anotado

#### Scenario: Without expected status
- **WHEN** Atención confirma desde «Pedidos» un pedido vencido, sin estado esperado
- **THEN** se registra el pago tardío como hasta ahora
