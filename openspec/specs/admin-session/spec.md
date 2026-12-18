# admin-session Specification

## Purpose

Define cómo el panel conserva, comprueba y cierra la sesión de cada persona del equipo, para que nadie tenga que volver a escribir su contraseña mientras trabaja y salir cierre de verdad.

## Requirements

### Requirement: The panel keeps the session in the browser
El panel SHALL guardar la sesión en una cookie que el código de la página no puede leer, y MUST darle 400 días de duración, el máximo que aceptan los navegadores. Al abrir una pantalla con la API disponible, MUST renovarla si pasó 1 día o más desde la última vez. Cerrar el navegador o apagar el celular o la computadora MUST NOT cerrar la sesión.

#### Scenario: Browser closed and opened again
- **WHEN** una persona entra, cierra el navegador y al día siguiente abre el panel
- **THEN** ve la pantalla pedida sin escribir su contraseña

#### Scenario: Working for hours
- **WHEN** una persona lleva más de 8 horas con el panel abierto y hace una acción
- **THEN** la acción se completa sin pedirle entrar otra vez

### Requirement: The panel checks the session on every page
Al abrir una pantalla, el panel SHALL comprobar la sesión con la API y mostrar el nombre y los permisos actuales de la persona. Si la API dice que la sesión ya no vale, MUST borrar la cookie y llevar a la entrada, y después de entrar MUST volver a la pantalla pedida.

#### Scenario: Session ended from another device
- **WHEN** una persona salió de todos sus dispositivos desde el celular y abre `/pedidos?q=A-0012` en la computadora
- **THEN** ve la entrada y, al entrar, llega a `/pedidos?q=A-0012`

#### Scenario: Roles changed
- **WHEN** a una persona con la sesión abierta le quitan el rol de Gerente y abre otra pantalla
- **THEN** el menú y los botones son los de sus roles actuales

#### Scenario: Tab open when the session ends
- **WHEN** la sesión se cierra en otro dispositivo y una pantalla que ya estaba abierta pide datos
- **THEN** esa pantalla lleva a la entrada

### Requirement: An API failure does not sign anyone out
Si la API no responde en 3 segundos o falla por un motivo distinto de una sesión inválida, el panel SHALL conservar la cookie y abrir la pantalla con los últimos datos conocidos de la persona.

#### Scenario: API restarting
- **WHEN** una persona abre una pantalla mientras la API se reinicia
- **THEN** la pantalla se abre, la cookie sigue y al volver la API todo funciona sin entrar otra vez

### Requirement: Signing out asks first
«Salir» SHALL abrir un diálogo que avisa que habrá que escribir la contraseña para volver y que salir de todos también saca a quien use esa misma cuenta, con tres opciones: «Salir de este dispositivo», «Salir de todos mis dispositivos» y «Volver». El foco MUST empezar en «Volver», y cerrar el diálogo MUST NOT cerrar la sesión.

#### Scenario: Touched by mistake
- **WHEN** una persona toca «Salir» y después «Volver» o la tecla Escape
- **THEN** sigue en la misma pantalla con la sesión abierta

#### Scenario: Shared account
- **WHEN** dos personas usan la misma cuenta, cada una en su celular, y una toca «Salir»
- **THEN** el diálogo muestra «Salir de todos también saca a quien use esta misma cuenta.» y, si elige «Salir de este dispositivo», la otra sigue dentro

#### Scenario: Leaving this device
- **WHEN** elige «Salir de este dispositivo»
- **THEN** el panel cierra esa sesión, borra la cookie y muestra la entrada

#### Scenario: Leaving this device without the API
- **WHEN** elige «Salir de este dispositivo» y la API no responde
- **THEN** el panel borra la cookie y muestra la entrada con un aviso de que el servidor no respondió

### Requirement: Signing out everywhere is never assumed
El panel SHALL decir «Cerraste la sesión en todos tus dispositivos.» solo si la API lo confirmó. Si la API falla o no responde, MUST conservar la sesión y mostrar en el diálogo «No pudimos cerrar tus sesiones. Intenta de nuevo.» Si la sesión que lo pide ya estaba cerrada, MUST decir en la entrada que hay que entrar y volver a pedirlo.

#### Scenario: Everywhere succeeds
- **WHEN** elige «Salir de todos mis dispositivos» y la API lo confirma
- **THEN** el panel borra la cookie y la entrada muestra «Cerraste la sesión en todos tus dispositivos.»

#### Scenario: Everywhere fails
- **WHEN** elige «Salir de todos mis dispositivos» y la API no responde
- **THEN** el diálogo sigue abierto con ese mensaje y la persona puede volver a intentar

#### Scenario: Everywhere with an ended session
- **WHEN** elige «Salir de todos mis dispositivos» y la API responde que su sesión ya estaba cerrada
- **THEN** la entrada muestra «Tu sesión ya estaba cerrada. Para cerrar las demás, entra y vuelve a pedirlo.» y no dice que las demás se cerraron

### Requirement: Pages are not kept after signing out
Las pantallas del panel SHALL pedir al navegador que no las guarde. Después de salir, volver atrás MUST NOT mostrar datos de pedidos, clientas ni productos.

#### Scenario: Back after signing out
- **WHEN** una persona sale desde «Pedidos» y toca «Atrás» en el navegador
- **THEN** ve la entrada, sin ningún pedido ni teléfono
