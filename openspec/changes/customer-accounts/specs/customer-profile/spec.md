## ADDED Requirements

### Requirement: A profile has a nickname and a WhatsApp number
El sistema SHALL guardar en la cuenta de cada cliente un apodo (de 2 a 40 caracteres) y un numero de WhatsApp (solo digitos con codigo de pais, de 10 a 15 digitos, sin empezar en 0). El sistema SHALL aceptar el numero escrito con espacios, guiones o el signo `+` y MUST guardarlo normalizado. El numero MUST NOT verificarse con un codigo.

#### Scenario: Valid profile
- **WHEN** el cliente guarda el apodo "Marta" y el numero "+591 7123 4567"
- **THEN** el sistema guarda el apodo y el numero normalizado `59171234567`

#### Scenario: Invalid number
- **WHEN** el cliente guarda un numero con letras o con menos de 10 digitos
- **THEN** el sistema rechaza el cambio, indica que el error esta en el numero y no guarda nada

#### Scenario: Invalid nickname
- **WHEN** el cliente guarda un apodo vacio o de mas de 40 caracteres
- **THEN** el sistema rechaza el cambio e indica que el error esta en el apodo

### Requirement: The nickname is suggested from the provider
El sistema SHALL proponer como apodo inicial el nombre publico que dio el proveedor, y el cliente MUST poder cambiarlo. El numero de WhatsApp MUST empezar vacio.

#### Scenario: New account
- **WHEN** un cliente crea su cuenta con un nombre publico "Marta R."
- **THEN** su perfil muestra el apodo "Marta R." y el WhatsApp vacio

### Requirement: A profile is complete or incomplete
El sistema SHALL considerar completo un perfil con apodo y WhatsApp validos, e incompleto en cualquier otro caso. Otros contextos del sistema MUST poder preguntar si una cuenta tiene el perfil completo y recibir solo si o no, sin conocer el numero.

#### Scenario: Complete profile
- **WHEN** una cuenta tiene apodo y un WhatsApp valido
- **THEN** la consulta del perfil completo responde que si

#### Scenario: Missing number
- **WHEN** una cuenta tiene apodo pero no WhatsApp
- **THEN** la consulta responde que no

### Requirement: Only the owner reads and edits the profile
El sistema SHALL permitir leer y cambiar un perfil solo a su dueno con su sesion de cliente. MUST NOT dejar que otro cliente, un visitante sin sesion o el personal con su credencial de personal lo lean o lo cambien por esta via.

#### Scenario: Another customer
- **WHEN** un cliente intenta leer el perfil de otro
- **THEN** el sistema no devuelve datos de esa cuenta

#### Scenario: No session
- **WHEN** un visitante sin sesion pide un perfil
- **THEN** el sistema responde que hace falta entrar

### Requirement: The WhatsApp number is private
El sistema SHALL tratar el numero de WhatsApp de un cliente como dato privado: MUST NOT aparecer en una URL, en un registro de errores, en una respuesta publica ni en el HTML de una pagina compartida o en cache publica.

#### Scenario: Profile response
- **WHEN** la tienda muestra el perfil del cliente
- **THEN** la respuesta no es cacheable por caches compartidas y la direccion de la pagina no contiene el numero
