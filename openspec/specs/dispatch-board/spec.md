# dispatch-board Specification

## Purpose

Dar al equipo una pantalla para preparar, despachar y entregar los pedidos pagados con un toque por paso, pensada primero para el celular, que muestra antes lo que necesita atención.

## Requirements

### Requirement: The board reads every open paid order at once
`GET /orders/dispatch` SHALL responder a los tres roles `{ serverNow, items, truncated, deliveredToday }`: los pedidos `PAID` en `PENDING`, `PREPARED` o `SENT`, hasta 300, y cuántos se entregaron hoy en La Paz. Sin sesión MUST responder 401. Con más de 300, `truncated` MUST ser `true`. La cantidad de consultas a la base MUST ser la misma con 2 pedidos que con 20.

#### Scenario: Only open paid orders
- **WHEN** Despacho pide el tablero y existen pedidos `PAID` en los cinco pasos, uno `RESERVED` y uno `CONFIRMING` con `SALE_NOT_APPLIED`
- **THEN** recibe solo los `PENDING`, `PREPARED` y `SENT`

#### Scenario: Delivered today
- **WHEN** son las 00:30 del 18/12 en La Paz, un pedido se entregó el 17/12 a las 23:50 y otro el 18/12 a las 00:10
- **THEN** `deliveredToday` es 1

#### Scenario: Same number of queries
- **WHEN** se cuentan las consultas del tablero con 2 pedidos y con 20 de 2 líneas
- **THEN** las dos veces son las mismas

#### Scenario: Too many orders
- **WHEN** hay 301 pedidos abiertos
- **THEN** trae los 300 pagados más recientes y `truncated` `true`

#### Scenario: Without session
- **WHEN** alguien pide el tablero sin sesión
- **THEN** recibe 401

### Requirement: Each board item carries what the warehouse needs
Cada ítem SHALL llevar `id`, `code`, `deliveryMode`, `deliveryStatus`, `paidAt`, `preparedAt`, `sentAt`, `pickupAt`, `note`, `problem`, `missing`, `alert`, `contact` (`name` y `phone` de la clienta, `recipientName` y `city`) y sus líneas con producto, talla, color, SKU, unidades, foto y estante (`location`, o null). `missing` MUST ser `ADDRESS` en un pedido a domicilio sin dirección y null en los demás.

#### Scenario: Item with its shelf
- **WHEN** la variante de la línea tiene el estante «B-3»
- **THEN** la línea trae `location` «B-3»

#### Scenario: Home delivery without address
- **WHEN** un pedido pagado a domicilio no tiene dirección
- **THEN** su ítem trae `missing` `ADDRESS`

### Requirement: Late or troubled orders are flagged
`alert` SHALL ser, en este orden: `PROBLEM` con un problema abierto; `PICKUP_MISSED` en un recojo sin entregar 2 horas después de su cita; `NOT_CONFIRMED` en un pedido `SENT` 3 horas después de salir a domicilio o 5 días después de salir a la terminal; o null. MUST calcularse con el reloj del servidor. Ningún aviso MUST cambiar el paso del pedido.

#### Scenario: Missed appointment
- **WHEN** la cita era a las 15:00 y son las 17:00, con el pedido `PREPARED`
- **THEN** su `alert` es `PICKUP_MISSED`; a las 16:59 era null

#### Scenario: Yango without news
- **WHEN** un pedido a domicilio salió a las 10:00 y son las 13:00
- **THEN** su `alert` es `NOT_CONFIRMED` y su paso sigue `SENT`

#### Scenario: Terminal without news
- **WHEN** un pedido de terminal salió hace 4 días y otro hace 5
- **THEN** solo el segundo tiene `NOT_CONFIRMED`

#### Scenario: Problem first
- **WHEN** un recojo con la cita pasada hace 3 horas tiene además un problema abierto
- **THEN** su `alert` es `PROBLEM`

### Requirement: The most urgent order goes first
Los ítems SHALL venir ordenados así: primero los que tienen `alert`, en el orden `PROBLEM`, `PICKUP_MISSED` y `NOT_CONFIRMED`; después los recojos cuya cita es dentro de 2 horas o ya pasó, por hora de cita; después el resto. Dentro de cada aviso y en el resto, por la hora en que entraron a su paso (`paidAt`, `preparedAt` o `sentAt`), el más antiguo primero. El desempate MUST ser el número del pedido, de menor a mayor.

#### Scenario: Appointment soon
- **WHEN** hay por preparar un pedido pagado a las 8:00 y un recojo pagado a las 9:30 con cita a las 11:00, y son las 10:00
- **THEN** el recojo va primero

#### Scenario: Two alerts
- **WHEN** hay un envío sin noticias desde hace 2 días y un problema reportado hace 10 minutos
- **THEN** va primero el del problema

#### Scenario: Appointment tomorrow
- **WHEN** la cita del recojo es mañana
- **THEN** va después del pagado a las 8:00

### Requirement: The board has three columns and one tap per step
El panel SHALL tener `/despacho`, enlazada como «Despacho» para los tres roles, con «Por preparar», «Listos» y «En camino» y el número de pedidos de cada una. Cada tarjeta MUST ofrecer un solo paso: «Listo» por preparar; «Entregado» en un recojo listo; «Salió» en uno a domicilio listo; «Entregado» en camino. El toque MUST enviar una sola petición, sin ventana, y la tarjeta cambia de columna cuando la API responde.

#### Scenario: Prepare with one tap
- **WHEN** Despacho toca «Listo» en `A-0012`, de recojo
- **THEN** sale una sola petición, `A-0012` pasa a «Listos», los dos números cambian y se lee «A-0012 listo» con «Deshacer»

#### Scenario: Pickup skips the road
- **WHEN** Despacho toca «Entregado» en un recojo de «Listos»
- **THEN** la tarjeta sale del tablero, sin pasar por «En camino», y «Entregados hoy» sube en 1

#### Scenario: Double tap does not reach the next card
- **WHEN** Despacho toca «Listo» dos veces seguidas y la tarjeta sale entre los dos toques
- **THEN** el pedido que sube a ese lugar no cambia: durante 500 ms la columna no acepta otro paso

#### Scenario: More orders than the board shows
- **WHEN** la lectura llega con `truncated` `true`
- **THEN** el tablero dice «Hay más de 300 pedidos sin entregar. Se ven los más recientes; los más antiguos están en Pedidos», con un enlace a «Por entregar» de «Pedidos»

#### Scenario: Order that cannot advance from the card
- **WHEN** un pedido no tiene dirección o tiene un problema abierto
- **THEN** su tarjeta no ofrece el paso: dice «Falta la dirección» o el problema, y su botón «Ver» abre la página del pedido

### Requirement: A step marked by mistake is undone
Tras cada paso, el mensaje breve SHALL ofrecer «Deshacer», que devuelve el pedido al paso anterior. Solo MUST verse un mensaje a la vez: uno nuevo reemplaza al anterior. Si otra persona ya movió el pedido, MUST decir en qué paso está y no cambiarlo.

#### Scenario: Undo
- **WHEN** Despacho marca `A-0012` listo y toca «Deshacer»
- **THEN** `A-0012` vuelve a «Por preparar» y se anuncia «A-0012 volvió a Por preparar»

#### Scenario: Someone moved it meanwhile
- **WHEN** Despacho marca listo `A-0012`, Atención marca que salió y Despacho toca «Deshacer»
- **THEN** el pedido sigue en camino y Despacho lee «A-0012 ya está En camino»

#### Scenario: The message changes just before the tap
- **WHEN** el mensaje de `A-0013` reemplaza al de `A-0012` justo antes de que Despacho toque «Deshacer»
- **THEN** ese toque no deshace `A-0013`

### Requirement: Terminal orders leave together
En «Listos», los pedidos de terminal SHALL salir solo por un grupo «Terminal» al final: cada fila con su código, que abre su página, ciudad, quien recibe, primer par con estante y una casilla marcada al entrar, y un botón «Llevar los N». MUST enviar uno por vez y decir cuántos salieron; el que falla MUST quedar con su motivo. Uno con problema MUST ir sin casilla, con su motivo y «Ver». «Deshacer» MUST devolver a todos los que salieron.

#### Scenario: One stays
- **WHEN** hay 3 de terminal listos, Despacho desmarca uno y toca «Llevar los 2»
- **THEN** los 2 pasan a «En camino», el tercero sigue en «Listos» y se lee «2 pedidos salieron» con «Deshacer»

#### Scenario: One fails
- **WHEN** Despacho toca «Llevar los 3» y la petición del segundo falla por la conexión
- **THEN** el primero y el tercero salen, el segundo queda con «No se pudo guardar» y se lee «2 de 3 pedidos salieron»

#### Scenario: One has a problem
- **WHEN** hay 3 de terminal listos y uno tiene un problema abierto
- **THEN** el botón dice «Llevar los 2», y el del problema muestra su motivo y «Ver», sin casilla

#### Scenario: Someone reported a problem meanwhile
- **WHEN** Despacho toca «Llevar los 3» y Atención acaba de reportar un problema en uno
- **THEN** salen los otros 2 y ese queda con «Tiene un problema abierto»

#### Scenario: Undo the whole group
- **WHEN** salieron 3 y Despacho toca «Deshacer»
- **THEN** los 3 vuelven a «Listos», marcados, y se lee «3 pedidos volvieron a Listos»

#### Scenario: Partial undo
- **WHEN** salieron 3, Atención marcó uno entregado y Despacho toca «Deshacer»
- **THEN** vuelven los otros 2 y se lee «2 de 3 volvieron a Listos» con el código del que no volvió

#### Scenario: None marked
- **WHEN** Despacho desmarca todos
- **THEN** el botón dice «Llevar» y no se puede tocar

#### Scenario: A new one arrives while choosing
- **WHEN** Despacho ya desmarcó uno y el refresco trae un pedido de terminal nuevo
- **THEN** el nuevo entra marcado, el desmarcado sigue desmarcado y el número del botón se actualiza

#### Scenario: Touched while it is being sent
- **WHEN** Despacho toca «Llevar los 3» y, antes de que salga el último, toca su casilla
- **THEN** la casilla no cambia y los 3 salen

### Requirement: The board filters and searches on the spot
El tablero SHALL filtrar por «Recojo», «Yango» y «Terminal» con casillas, varias a la vez, cada una con su cantidad, y buscar por código, nombre, teléfono, producto, SKU o ciudad, sin pedir nada a la API. Los números de las columnas MUST contar lo que se ve. Sin resultados MUST decirlo y ofrecer «Quitar filtros». Columna, filtro y búsqueda MUST quedar en la dirección.

#### Scenario: Two groups
- **WHEN** Despacho marca «Yango» y «Terminal»
- **THEN** las columnas muestran solo esos pedidos con sus números, y la dirección guarda la elección

#### Scenario: Nothing matches
- **WHEN** la búsqueda no encuentra pedidos en ninguna columna
- **THEN** dice «Ningún pedido por entregar coincide» y ofrece «Quitar filtros» y «Buscar en todos los pedidos», que abre «Pedidos» con esa búsqueda

#### Scenario: Match in another column
- **WHEN** la columna que se ve no tiene resultados y otra sí
- **THEN** dice en cuál está y ofrece ir a ella

### Requirement: What needs attention is one tap away
Con algún `alert`, el tablero SHALL mostrar una franja «N necesitan atención» que deja a la vista solo esos pedidos, y la tarjeta MUST decir el motivo en palabras, en su propia línea: el problema reportado, «No vino a su cita» en un recojo listo, «Pasó su cita y no está listo» en uno por preparar, o «¿Ya llegó? Pregúntale por el chat». Sin avisos, la franja MUST NOT verse.

#### Scenario: See only the troubled ones
- **WHEN** hay 2 pedidos con aviso y Despacho toca «2 necesitan atención»
- **THEN** ve solo esos 2 y puede volver a ver todos

#### Scenario: Only one
- **WHEN** hay un solo pedido con aviso
- **THEN** la franja dice «1 necesita atención»

#### Scenario: Nothing wrong
- **WHEN** ningún pedido tiene aviso
- **THEN** la franja no aparece ni ocupa lugar

### Requirement: On a phone one column fills the screen
A menos de 1024 px, el tablero SHALL mostrar una columna a la vez, con las pestañas «Preparar», «Listos» y «En camino» y sus números siempre visibles en una línea. Se cambia tocando la pestaña o deslizando, y cada columna MUST conservar su posición. Al marcar un paso MUST quedarse en la misma columna. MUST abrir en la de la dirección o, si no hay, en la primera con pedidos. Desde 1024 px MUST mostrar las tres a la vez.

#### Scenario: Swipe to the next column
- **WHEN** Despacho desliza hacia la izquierda en «Por preparar»
- **THEN** ve «Listos», su pestaña queda marcada y la dirección cambia

#### Scenario: Stay while preparing
- **WHEN** Despacho toca «Listo» en el primero de 5 pedidos
- **THEN** sigue en «Por preparar» con 4 pedidos y la pestaña «Listos» suma 1

#### Scenario: Column finished
- **WHEN** se prepara el último pedido y hay 4 listos
- **THEN** la columna dice «Todo preparado» y ofrece «Ver listos»

#### Scenario: Empty columns
- **WHEN** no hay pedidos listos ni en camino y, otro día, no hay ninguno abierto
- **THEN** esas columnas dicen «Nada listo por ahora» y «Nada en camino»; el otro día el tablero dice «No hay pedidos por entregar»

#### Scenario: Only the visible column is reachable
- **WHEN** a 360 px una persona recorre «Preparar» con un teclado o un lector de pantalla
- **THEN** no entra en las tarjetas de «Listos» ni de «En camino», y tocar otra pestaña lleva el foco al título de esa columna

#### Scenario: Computer
- **WHEN** se abre a 1280 px
- **THEN** se ven las tres columnas juntas, sin pestañas

### Requirement: The board looks balanced on the team's phones
A 360 y a 390 px, pestañas, botones, códigos y etiquetas SHALL caber en una línea, sin desplazamiento horizontal de la página ni nada tapado por la muesca o la barra inferior. Un nombre largo MUST cortarse con «…» y leerse completo en la página del pedido. El botón de la tarjeta MUST pesar menos que su contenido y tener una zona de toque de 44 px. Contraste AA, foco visible y uso con teclado MUST cumplirse.

#### Scenario: Long content on a small phone
- **WHEN** se abre a 360 px con un producto de 60 letras, 3 pares, «Falta la dirección» y columnas de 3 cifras
- **THEN** ninguna pestaña, botón ni código pasa a dos líneas y la página no se desplaza a lo ancho

#### Scenario: Two whole cards
- **WHEN** se abre a 360 × 740 px con 5 pedidos, sin aviso de casos
- **THEN** se ven dos tarjetas completas con su botón, y solo la columna se desplaza, no la página

#### Scenario: iPhone edges
- **WHEN** se abre en un iPhone con barra inferior
- **THEN** la última tarjeta se puede ver entera, ningún botón queda bajo la barra y tirar hacia abajo no recarga la página

#### Scenario: Keyboard on a computer
- **WHEN** una persona recorre el tablero con Tab
- **THEN** llega a cada tarjeta y a su botón con foco visible, y tras marcar un paso el foco pasa a la tarjeta siguiente o, si no hay, al título de la columna

### Requirement: The board stays fresh without moving under the finger
Con la pestaña del navegador visible, el tablero SHALL leerse cada 15 s, y enseguida al volver a verse. Una lectura MUST NOT aplicarse con un toque en curso, hasta 3 s, o un paso guardándose, ni si empezó antes del último paso guardado. MUST conservar filtro, posición, casillas y foco. Toda hora relativa MUST salir del reloj del servidor, en hora de La Paz.

#### Scenario: Refresh during a tap
- **WHEN** llega una lectura con un pedido más urgente mientras el dedo está sobre una tarjeta
- **THEN** las tarjetas no se mueven hasta que el dedo se levanta

#### Scenario: Finger never lifted
- **WHEN** el teléfono no avisa que el dedo se levantó
- **THEN** la lectura se aplica a los 3 s

#### Scenario: Phone with the wrong clock
- **WHEN** el reloj del teléfono está adelantado 10 minutos
- **THEN** «Salió hace 3 h» y «Hoy 15:00» salen de la hora del servidor, en hora de La Paz

#### Scenario: Old reading
- **WHEN** una lectura empezó antes de marcar `A-0012` listo y llega después
- **THEN** se descarta y `A-0012` sigue en «Listos»

### Requirement: Cards keep their place while the board refreshes
Una lectura de fondo SHALL actualizar cada tarjeta en su lugar, sumar las nuevas al final y quitar las que ya no están. El orden por urgencia MUST aplicarse solo al abrir, al cambiar de columna o de filtro, al volver a la pestaña del navegador, al tocar la franja y tras 2 minutos sin tocar, escribir ni desplazarse. Si la columna que se ve cambia de tarjetas, de orden o del paso que ofrece una tarjeta por una lectura, MUST NOT aceptar un paso durante 500 ms.

#### Scenario: Order does not move while the person looks
- **WHEN** una lectura trae un recojo que acaba de entrar en sus 2 horas
- **THEN** su tarjeta cambia de texto en su mismo lugar, y pasa arriba cuando la persona cambia de columna y vuelve

#### Scenario: Left open on the computer
- **WHEN** nadie toca, escribe ni se desplaza en el tablero durante 2 minutos y llega una lectura
- **THEN** las tarjetas se ordenan por urgencia

#### Scenario: The step of a card changes in place
- **WHEN** Atención pasa un pedido listo de Yango a recojo y Despacho toca su botón apenas cambia de «Salió» a «Entregado»
- **THEN** ese toque no envía nada

### Requirement: Without a connection nothing is lost
Si un paso no se puede guardar, o no hay respuesta en 10 s, la tarjeta SHALL quedarse en su columna con «No se pudo guardar» y «Reintentar». Si la lectura falla, el tablero MUST conservar lo que muestra y decir «Sin conexión. Datos de las HH:MM». Repetir un paso que sí se guardó MUST NOT dar error. Si la primera lectura falla, MUST ofrecer «Reintentar» y no una pantalla vacía.

#### Scenario: Answer lost
- **WHEN** la API guarda «Listo» pero la respuesta no llega, y Despacho toca «Reintentar»
- **THEN** el pedido queda listo una sola vez y sin mensaje de error

#### Scenario: Request that never answers
- **WHEN** Despacho toca «Listo» y pasan 10 s sin respuesta
- **THEN** la tarjeta deja de decir «Guardando…», ofrece «Reintentar» y las lecturas siguen

#### Scenario: Session ended
- **WHEN** la API responde 401 al marcar un paso
- **THEN** el panel lleva a la entrada y, después de entrar, vuelve al tablero

### Requirement: Coming back to the board keeps the place
Tocar una tarjeta SHALL abrir la página del pedido con un enlace de verdad. Al volver, con el enlace «‹ Despacho» o con «atrás», el tablero MUST mostrar la misma columna, filtro, búsqueda y posición, con los datos leídos de nuevo. «Entregados hoy N» MUST llevar a «Entregados y cerrados» en «Pedidos».

#### Scenario: Back to the same place
- **WHEN** Despacho, en «Listos» filtrado por «Terminal» y a media lista, abre un pedido y vuelve
- **THEN** ve «Listos», con «Terminal» marcado y en la misma altura

#### Scenario: Columns are not pages
- **WHEN** Despacho entra desde «Pedidos», desliza hasta «En camino», cambia un filtro y toca «atrás»
- **THEN** vuelve a «Pedidos», sin recorrer las columnas

#### Scenario: Open in another tab
- **WHEN** una persona abre la tarjeta en otra pestaña del navegador y ahí toca «‹ Despacho»
- **THEN** se abre la página de ese pedido y el enlace lleva al tablero

### Requirement: The board shows only the pairs that leave
Cada ítem del tablero SHALL traer en sus líneas solo los pares que salen: sin los apartados en una devolución que no es `VOID`, y sin las líneas que se quedaron sin pares.

#### Scenario: One of two pairs was taken out
- **WHEN** de un pedido por preparar con dos pares se aparta el de la línea 2
- **THEN** su tarjeta muestra solo el par de la línea 1, sin «+1 par»

#### Scenario: One of two equal pairs
- **WHEN** de una línea de 2 pares se aparta 1
- **THEN** la línea del tablero trae `units` 1

#### Scenario: Package to be opened again
- **WHEN** se aparta un par de un pedido que estaba en «Listos»
- **THEN** en la siguiente lectura su tarjeta está en «Por preparar» con el par que queda
