# Spec Delta

## Purpose

El borrado por plazo de los chats de quien nunca compró, dentro de la pasada diaria de `privacy-retention`.

## ADDED Requirements

### Requirement: Chats of people who never bought are deleted by term
La pasada SHALL borrar, con sus mensajes y adjuntos, la conversación sin mensajes después del corte de pedidos nunca pagados, sin mensajes por procesar y cuyo teléfono no tiene ningún pedido guardado. Una conversación que espera a una persona o que atiende una persona MUST quedar y contarse aparte. Con `simulate` solo cuenta.

#### Scenario: Old chat without orders
- **WHEN** corre una pasada real y un chat de un teléfono sin pedidos tuvo su último mensaje hace 91 días, con el plazo en 90
- **THEN** el chat, sus mensajes y sus adjuntos ya no existen y la pasada cuenta 1 chat borrado

#### Scenario: Chat of a buyer
- **WHEN** el chat de hace 91 días es de un teléfono con un pedido pagado
- **THEN** el chat queda

#### Scenario: Chat whose only order is purged in the same run
- **WHEN** el único pedido del teléfono es uno nunca pagado que la misma pasada borra
- **THEN** la pasada también borra su chat

#### Scenario: Chat waiting for a person
- **WHEN** un chat de hace 91 días sin pedidos espera a una persona
- **THEN** queda y la pasada lo cuenta como chat retenido por un caso abierto

#### Scenario: Simulation counts chats
- **WHEN** corre una pasada con `RETENTION_PURGE=simulate`
- **THEN** no se borra ningún chat y el registro dice cuántos borraría

#### Scenario: Customer writes during the run
- **WHEN** la clienta de un chat que la pasada está borrando escribe en ese momento
- **THEN** su mensaje queda guardado en una conversación, nueva o la misma, y no se pierde

### Requirement: The privacy page names the chats
`/privacidad` SHALL decir que se guardan los chats con la tienda y lo que se manda por ellos, y, con los plazos de la API, cuántos días después del último mensaje se borran los chats de quien nunca compró. Sin plazos MUST nombrar ese borrado sin el número.

#### Scenario: Chat term on the page
- **WHEN** una visita abre `/privacidad` con el plazo de pedidos nunca pagados en 90 días
- **THEN** lee «Si nunca compraste, borramos tus chats con la tienda y lo que mandaste por ellos 90 días después del último mensaje.»

#### Scenario: Without terms
- **WHEN** la ruta de plazos no responde
- **THEN** la página dice que se borran los chats de quien no compró pasado un plazo, sin número

## MODIFIED Requirements

### Requirement: A simulation never deletes
El modo simulación SHALL calcular lo mismo que una pasada real y devolver cuántos pedidos, clientas, cuentas y chats borraría, cuántos pedidos retienen un caso abierto o el stock y cuántos chats retiene un caso abierto. MUST NOT cambiar ninguna fila ni archivo, salvo la fila de su registro, con cualquier configuración.

#### Scenario: Simulated pass
- **WHEN** corre una pasada simulada con un pedido sin pago fuera del plazo y una cuenta sin uso
- **THEN** informa 1 pedido y 1 cuenta, y el pedido y la cuenta siguen existiendo

#### Scenario: Simulation with deletion turned on
- **WHEN** corre una pasada simulada con `RETENTION_PURGE=on`
- **THEN** no llama a ningún borrado y solo agrega su fila de registro

### Requirement: Each pass is recorded without personal data
Cada pasada que termina SHALL guardar una fila con su inicio, su fin, su modo, quién la lanzó (pasada diaria o comando), los dos plazos y los siete conteos (los cinco de pedidos, clientas y cuentas, más chats borrados y chats retenidos por un caso abierto), y escribir una línea en el log con lo mismo. MUST NOT guardar ni escribir ids, nombres, teléfonos, correos ni códigos de pedido.

#### Scenario: Recorded pass
- **WHEN** termina una pasada real que borró 2 pedidos
- **THEN** hay una fila nueva con modo real y 2 pedidos borrados, y la línea del log no lleva ningún id ni dato de una persona

#### Scenario: Failed pass
- **WHEN** la base falla a mitad de una pasada
- **THEN** el log dice que la pasada falló con la clase y el código del error, sin su mensaje ni datos de personas, y la pasada siguiente vuelve a intentar
