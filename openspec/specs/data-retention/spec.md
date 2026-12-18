# data-retention Specification

## Purpose

Fijar cuánto tiempo guarda la tienda los datos de contacto de quien nunca pagó y las cuentas que nadie usa, cómo se borran sin tocar un pedido pagado ni el stock de un pedido, cómo un borrado no vuelve con una copia y cómo lo sabe la clienta.

## Requirements

### Requirement: A never-paid order is deleted when its term ends
El sistema SHALL borrar entero, con sus líneas, todo pedido `CANCELLED`, `EXPIRED` o `REJECTED` sin pago (`paid_at` nulo), sin pago anotado (`payment_claimed_at` nulo), sin caso abierto (`attention_reason` nulo) y sin stock vivo, cuyo estado no cambia desde hace más de `RETENTION_NEVER_PAID_DAYS` días.

#### Scenario: Expired order past the term
- **WHEN** corre una pasada real y un pedido `EXPIRED` sin pago, con sus líneas `EXPIRED`, lleva 91 días en ese estado con un plazo de 90
- **THEN** el pedido y sus líneas ya no existen y la pasada cuenta 1 pedido borrado

#### Scenario: The delivery address goes with the order
- **WHEN** corre una pasada real y un pedido `CANCELLED` sin pago, a domicilio y con `delivery_address` escrita por el equipo, lleva 91 días en ese estado con un plazo de 90
- **THEN** ninguna fila de `orders` guarda ya esa dirección de entrega

#### Scenario: Order inside the term
- **WHEN** corre una pasada real y un pedido `CANCELLED` sin pago lleva 89 días en ese estado con un plazo de 90
- **THEN** el pedido sigue igual

#### Scenario: Open order
- **WHEN** corre una pasada real y un pedido `RESERVED` se creó hace 200 días
- **THEN** el pedido sigue igual

### Requirement: Paid orders are never deleted
El sistema MUST NOT borrar por plazo un pedido con `paid_at` o con `payment_claimed_at`, en ningún estado y por viejo que sea, ni la clienta de ese pedido, ni el nombre de quien recibe, ni su dirección de entrega.

#### Scenario: Paid order
- **WHEN** corre una pasada real y un pedido `PAID` lleva 900 días en ese estado
- **THEN** el pedido, sus líneas y su clienta siguen igual

#### Scenario: Expired order with the payment claimed
- **WHEN** corre una pasada real y un pedido `EXPIRED` con `payment_claimed_at` lleva 400 días en ese estado
- **THEN** el pedido y su clienta siguen igual

### Requirement: An order with an open case waits
Un pedido sin pago que cumple el plazo pero tiene `attention_reason` SHALL quedarse hasta que el caso se cierre, y cada pasada MUST contarlo aparte como retenido por un caso abierto.

#### Scenario: Case still open
- **WHEN** corre una pasada real y un pedido `EXPIRED` sin pago con `attention_reason` `RESERVING_TIMEOUT` lleva 120 días en ese estado
- **THEN** el pedido sigue igual y la pasada cuenta 1 pedido retenido por un caso abierto

### Requirement: An order with live stock waits
Un pedido sin pago que cumple el plazo pero tiene una línea `REQUESTED`, `ACTIVE` o `SOLD`, una reserva `ACTIVE`, `FROZEN` o `SOLD` o un comando de stock `PENDING` a su nombre SHALL quedarse, y cada pasada MUST contarlo aparte como retenido por stock.

#### Scenario: Order with a live reservation
- **WHEN** corre una pasada real y un pedido `CANCELLED` sin pago ni caso abierto, con una reserva `ACTIVE` a su nombre, lleva 120 días en ese estado
- **THEN** el pedido y la reserva siguen igual y la pasada cuenta 1 pedido retenido por stock

#### Scenario: Pending stock command
- **WHEN** corre una pasada real y un pedido `EXPIRED` sin pago tiene un comando de stock `PENDING` a su nombre
- **THEN** el pedido sigue igual y cuenta como retenido por stock

### Requirement: A customer without orders is deleted when its term ends
El sistema SHALL borrar la clienta (su teléfono y su nombre) cuando no le queda ningún pedido y se registró por última vez hace más de `RETENTION_NEVER_PAID_DAYS` días. Una clienta con algún pedido MUST quedarse.

#### Scenario: Only never-paid orders
- **WHEN** corre una pasada real y una clienta registrada por última vez hace 100 días tiene solo un pedido `EXPIRED` sin pago de hace 100 días, con un plazo de 90
- **THEN** se borran el pedido y la clienta, y la pasada cuenta 1 clienta borrada

#### Scenario: A paid order keeps the customer
- **WHEN** corre una pasada real y una clienta tiene un pedido `PAID` y un pedido `CANCELLED` sin pago de hace 100 días
- **THEN** se borra solo el pedido cancelado y la clienta sigue igual

#### Scenario: Customer seen recently
- **WHEN** corre una pasada real y una clienta sin pedidos se registró otra vez hace 2 días
- **THEN** la clienta sigue igual

### Requirement: The purge never breaks a concurrent order or payment
Una pasada que corre a la vez que un pedido nuevo con el mismo teléfono MUST NOT hacer fallar ese pedido ni dejarlo sin clienta. Una pasada que corre a la vez que se anota el pago de un pedido MUST dejar el pedido con su pago anotado o borrado, nunca las dos cosas.

#### Scenario: New order from a customer being purged
- **WHEN** una pasada real borra los pedidos viejos de una clienta mientras esa clienta confirma un pedido nuevo con su teléfono
- **THEN** el pedido nuevo se crea, tiene una clienta con ese teléfono y la pasada termina sin error

#### Scenario: Late payment during a pass
- **WHEN** una pasada real y «Confirmar pago» corren a la vez sobre el mismo pedido vencido fuera del plazo
- **THEN** o el pedido existe con el pago anotado, o no existe y confirmar responde 404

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

### Requirement: A simulation never deletes
El modo simulación SHALL calcular lo mismo que una pasada real y devolver cuántos pedidos, clientas, cuentas y chats borraría, cuántos pedidos retienen un caso abierto o el stock, cuántos chats retiene un caso abierto y cuántos registros del agente vaciaría. MUST NOT cambiar ninguna fila ni archivo, salvo la fila de su registro, con cualquier configuración.

#### Scenario: Simulated pass
- **WHEN** corre una pasada simulada con un pedido sin pago fuera del plazo y una cuenta sin uso
- **THEN** informa 1 pedido y 1 cuenta, y el pedido y la cuenta siguen existiendo

#### Scenario: Simulation with deletion turned on
- **WHEN** corre una pasada simulada con `RETENTION_PURGE=on`
- **THEN** no llama a ningún borrado y solo agrega su fila de registro

### Requirement: The command simulates unless told to apply
El comando de borrado SHALL simular por defecto e imprimir los cinco conteos. MUST borrar solo cuando se lo llama con `--aplicar`, aunque `RETENTION_PURGE` sea `off` o `simulate`.

#### Scenario: Command without flags
- **WHEN** el operador corre el comando sin opciones
- **THEN** imprime los conteos con la palabra «simulación» y no borra nada

#### Scenario: Command with the apply flag
- **WHEN** el operador corre el comando con `--aplicar`
- **THEN** borra lo que cumple el plazo e imprime los conteos de lo borrado con la palabra «real»

### Requirement: The daily pass runs only in the HTTP server
La API SHALL correr una pasada al levantar el servidor HTTP y otra cada 24 horas según `RETENTION_PURGE`: `off` no corre, `simulate` simula y `on` borra. El valor por defecto MUST ser `simulate`. Un comando de la API MUST NOT correr la pasada diaria.

#### Scenario: Default configuration
- **WHEN** la API arranca sin `RETENTION_PURGE`
- **THEN** la pasada diaria simula y no borra nada

#### Scenario: Turned on
- **WHEN** la API arranca con `RETENTION_PURGE=on`
- **THEN** la pasada diaria borra lo que cumple el plazo

#### Scenario: A command does not start the pass
- **WHEN** se corre cualquier comando de la API con `RETENTION_PURGE=on`
- **THEN** no se agrega ninguna fila en `retention_runs` salvo la del propio comando de borrado

### Requirement: Each pass is recorded without personal data
Cada pasada que termina SHALL guardar una fila con su inicio, su fin, su modo, quién la lanzó (pasada diaria o comando), los dos plazos y los ocho conteos (los siete de pedidos, clientas, cuentas y chats, más registros del agente vaciados), y escribir una línea en el log con lo mismo. MUST NOT guardar ni escribir ids, nombres, teléfonos, correos ni códigos de pedido.

#### Scenario: Recorded pass
- **WHEN** termina una pasada real que borró 2 pedidos
- **THEN** hay una fila nueva con modo real y 2 pedidos borrados, y la línea del log no lleva ningún id ni dato de una persona

#### Scenario: Failed pass
- **WHEN** la base falla a mitad de una pasada
- **THEN** el log dice que la pasada falló con la clase y el código del error, sin su mensaje ni datos de personas, y la pasada siguiente vuelve a intentar

### Requirement: Account deletions are reapplied after a restore
Antes de borrar una cuenta, el sistema SHALL anotar la fecha y el id de la cuenta, sin otro dato, en un archivo fuera de la base que va en cada copia. Después de restaurar una copia, MUST volver a borrar las cuentas anotadas desde su fecha. Las líneas MUST borrarse a los `BACKUP_KEEP_DAYS` más un día.

#### Scenario: Restore brings back a deleted account
- **WHEN** se restaura la copia de ayer y hoy el Gerente borró una cuenta a pedido de la clienta
- **THEN** al terminar la restauración la cuenta ya no existe y el comando dice cuántos borrados volvió a aplicar

#### Scenario: Copy without the API
- **WHEN** corre `deploy/backup.sh` con la API detenida
- **THEN** la carpeta del día trae `cuentas-borradas.log` (vacío si el registro todavía no existe) y la copia termina bien

#### Scenario: Registers are merged
- **WHEN** se restaura una copia cuyo registro trae las líneas A y B en un servidor cuyo registro trae B y C
- **THEN** el registro del servidor queda con A, B y C, sin repetir, y sigue siendo del usuario `node`

#### Scenario: Copy from before the log
- **WHEN** se restaura una copia que no trae `cuentas-borradas.log`
- **THEN** la restauración no falla por eso y vuelve a aplicar los borrados del registro del servidor

#### Scenario: Reapplying fails
- **WHEN** la restauración termina pero volver a aplicar los borrados falla
- **THEN** el script dice que la restauración ya está hecha, imprime el comando para repetirlo y sale con 1

#### Scenario: What the log keeps
- **WHEN** se lee el archivo de borrados
- **THEN** cada línea tiene solo una fecha y un id, sin correo, nombre ni teléfono

### Requirement: Retention terms are configured
La API SHALL leer `RETENTION_NEVER_PAID_DAYS` (30 a 3650, 90), `RETENTION_IDLE_ACCOUNT_DAYS` (90 a 3650, 365), `RETENTION_PURGE` (`off`, `simulate` u `on`; `simulate`) y `BACKUP_KEEP_DAYS` (1 a 90, 14). Un valor fuera de rango MUST impedir que arranque, nombrando la variable.

#### Scenario: Term too short
- **WHEN** la API arranca con `RETENTION_NEVER_PAID_DAYS=7`
- **THEN** no arranca y el error nombra `RETENTION_NEVER_PAID_DAYS`

### Requirement: The terms are public
`GET /public/privacy-terms` SHALL responder sin sesión `{ neverPaidDays, idleAccountDays, backupDays }` con los valores de la configuración, y nada más.

#### Scenario: Terms by default
- **WHEN** una visita pide `GET /public/privacy-terms` con la configuración por defecto
- **THEN** recibe 200 con `{ "neverPaidDays": 90, "idleAccountDays": 365, "backupDays": 14 }`

### Requirement: The privacy page states the terms
`/privacidad` SHALL decir, con los números de la ruta de plazos, cuántos días después de cerrarse se borra un pedido que no se pagó con el nombre, el WhatsApp y la dirección de entrega, cuántos días sin usarla borran una cuenta sin pedidos en curso y cuántos días guardan lo borrado las copias de seguridad.

#### Scenario: Page with the terms
- **WHEN** una visita abre `/privacidad` y la API responde los plazos por defecto
- **THEN** lee «90 días», «365 días» y «14 días» en la sección «Cuánto tiempo guardamos tus datos»

#### Scenario: API without answer
- **WHEN** una visita abre `/privacidad` y la ruta de plazos no responde
- **THEN** la página responde 200, dice que los datos se borran pasado un plazo y ofrece escribir por WhatsApp para saberlo, sin inventar un número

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

### Requirement: Using an open session records the last use of the account
Usar una sesión abierta SHALL anotar en la cuenta la hora de la API como su último uso. Puede guardarla con hasta 1 hora de atraso, MUST NOT atrasarla nunca, y un fallo al guardarla MUST NOT impedir la petición.

#### Scenario: Using an open session
- **WHEN** una clienta con la sesión abierta hace 3 meses abre su cuenta
- **THEN** el último uso de su cuenta es la hora de esa visita
