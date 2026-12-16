# Spec Delta

## Purpose

Lo que guarda el agente dentro del borrado por plazo de `privacy-retention`: sus corridas se borran con el chat y los cuerpos de las llamadas al modelo se vacían a los 90 días.

## ADDED Requirements

### Requirement: Agent records go with their chat
Cuando la pasada borra una conversación por plazo, SHALL borrar con ella sus corridas del agente, sus llamadas al modelo y sus llamadas a herramientas. Ninguna fila del agente MUST quedar apuntando a una conversación que ya no existe.

#### Scenario: Chat purged with agent runs
- **WHEN** una pasada real borra un chat que tiene 3 corridas, 4 llamadas al modelo y 5 llamadas a herramientas
- **THEN** ninguna de esas filas existe después

### Requirement: Model call bodies are cleared after 90 days
La pasada SHALL vaciar el cuerpo enviado y la respuesta de cada llamada al modelo con más de `RETENTION_AGENT_LOG_DAYS` días (90 por defecto), y MUST conservar sus tokens, su costo, su tiempo y su error. Con `simulate` solo cuenta.

#### Scenario: Old call body
- **WHEN** corre una pasada real y una llamada al modelo tiene 91 días
- **THEN** su cuerpo y su respuesta quedan vacíos, sus tokens y su costo siguen, y la pasada cuenta 1 registro vaciado

#### Scenario: Recent call body
- **WHEN** una llamada al modelo tiene 89 días
- **THEN** su cuerpo y su respuesta siguen

#### Scenario: Simulation counts bodies
- **WHEN** corre una pasada con `RETENTION_PURGE=simulate`
- **THEN** ningún cuerpo se vacía y el registro dice cuántos vaciaría

## MODIFIED Requirements

### Requirement: A simulation never deletes
El modo simulación SHALL calcular lo mismo que una pasada real y devolver cuántos pedidos, clientas, cuentas y chats borraría, cuántos pedidos retienen un caso abierto o el stock, cuántos chats retiene un caso abierto y cuántos registros del agente vaciaría. MUST NOT cambiar ninguna fila ni archivo, salvo la fila de su registro, con cualquier configuración.

#### Scenario: Simulated pass
- **WHEN** corre una pasada simulada con un pedido sin pago fuera del plazo y una cuenta sin uso
- **THEN** informa 1 pedido y 1 cuenta, y el pedido y la cuenta siguen existiendo

#### Scenario: Simulation with deletion turned on
- **WHEN** corre una pasada simulada con `RETENTION_PURGE=on`
- **THEN** no llama a ningún borrado y solo agrega su fila de registro

### Requirement: Each pass is recorded without personal data
Cada pasada que termina SHALL guardar una fila con su inicio, su fin, su modo, quién la lanzó (pasada diaria o comando), los dos plazos y los ocho conteos (los siete de pedidos, clientas, cuentas y chats, más registros del agente vaciados), y escribir una línea en el log con lo mismo. MUST NOT guardar ni escribir ids, nombres, teléfonos, correos ni códigos de pedido.

#### Scenario: Recorded pass
- **WHEN** termina una pasada real que borró 2 pedidos
- **THEN** hay una fila nueva con modo real y 2 pedidos borrados, y la línea del log no lleva ningún id ni dato de una persona

#### Scenario: Failed pass
- **WHEN** la base falla a mitad de una pasada
- **THEN** el log dice que la pasada falló con la clase y el código del error, sin su mensaje ni datos de personas, y la pasada siguiente vuelve a intentar
