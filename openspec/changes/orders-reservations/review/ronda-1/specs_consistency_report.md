# Goldfish Review Report

**Target:** conjunto de 7 specs delta de `openspec/changes/orders-reservations/specs/` (`stock-reservations` 1-123, `order-lifecycle` 1-164, `cart-codes` 1-69, `customer-registry` 1-36, `stock-command-queue` 1-73, `stock-events` 1-37, `warehouse-stock` 1-12), contrastados con `design.md`, los specs vigentes y el ROADMAP.

Abreviaturas: SR, OL, CC, CR = specs nuevos del change. dQ, dE, dW = deltas de `stock-command-queue`, `stock-events`, `warehouse-stock`. Q, E, W = specs vigentes de esas capacidades. MT = `movement-types`. PC = `product-catalog`. D = `design.md`. RM = `ROADMAP.md`. Todos los numeros son lineas del archivo citado.

## Reviewer Status

| Reviewer | Status | Archivos leidos |
| --- | --- | --- |
| `egm-design` | completed | Los 7 targets completos; `design.md`, `proposal.md`, Q, E, W, `warehouse-admin`, MT, `public-catalog`, PC, `ROADMAP.md`, `config.yaml` completos; `apps/shop/src/lib/ref.ts` y busquedas por palabra en el resto de `openspec/specs`. Ninguno sin poder leer. |
| `egm-structural` | completed | Los 7 targets completos; los mismos 11 archivos de contexto completos; busquedas por palabra (no lectura completa) en las otras carpetas de specs. No leyo `services/api/ARCHITECTURE.md` (no estaba en la lista) y no verifico lo que D afirma sobre el codigo. Ninguno sin poder leer. |

Los dos revisores corrieron una vez, sin reintentos. Ninguno devolvio cero hallazgos. Los otros specs vigentes solo se revisaron por busqueda de palabras clave, no completos.

## 1. Puerta de salida del Bloque 1 (RM:380-389)

Son 8 puntos. 7 estan cubiertos (uno solo en parte) y 1 falta.

| # | Punto de la puerta | Escenario que lo cubre | Estado |
| --- | --- | --- | --- |
| 1 | RM:382. 50 reservas del ultimo par: 1 aceptada, 49 rechazadas, disponible nunca menor que 0 | SR:30-32 «Last pair under contention» | Cubierto |
| 2 | RM:383. Reserva vencida devuelve el par en 60 s o menos con el barrido activo | SR:81-83 «Expired reservation returns the pair» | Cubierto, pero con reparo: D:91 limita cada pasada a 100 reservas y el escenario no lo prueba (hallazgo 1) |
| 3 | RM:384. Tercer par de un telefono se rechaza; carrito de varias variantes entero o nada | OL:45-47 «Third simultaneous pair»; OL:34-36 y OL:38-40 «Multi-variant cart» | Cubierto |
| 4 | RM:385. Codigo consumido se rechaza; leerlo 2 veces funciona; precio alterado se ignora | CC:52-54; CC:41-43; CC:16-18 | Cubierto (CC:46-47 no fija 200 o 404) |
| 5 | RM:386. Confirmar 2 veces deja 1 pago y la existencia baja 1 vez | OL:60-62 «Confirm twice», apoyado en SR:59-61 | Cubierto |
| 6 | RM:387. Pago sobre reserva vencida vuelve a apartar si el par esta libre; si no, abre un caso | OL:71-77 («Late payment with the pair free» y «without stock») | Parcial: solo cubre un pedido ya vencido. Falta el pedido apartado con la reserva vencida sin barrer y el congelamiento fallido (D:172, D:205), que es la formulacion literal del roadmap (hallazgo 12) |
| 7 | RM:388. 100 % de los pedidos desde un carrito con `ref` lo conservan | OL:162-164 «Ref from the cart» | Cubierto |
| 8 | RM:389. Una prueba de contrato por cada puerto nuevo y `pnpm check:full` pasa | Ningun escenario. Esta en D:336-347, pero falta `ClockPort` (D:321). `pnpm check:full` es un criterio de proceso para `tasks.md` | Falta (hallazgo 9) |

Tambien cubierto fuera de la puerta: registrar a la clienta, probado directamente (RM:374), en CR:12-22.

## 2. Comportamiento del design que ningun spec afirma

| Origen en el design | Comportamiento sin spec o sin escenario |
| --- | --- |
| D2, D:59 | `RESERVE` sobre una reserva ya existente: comando `REJECTED NOT_APPLICABLE`, sin evento |
| D2, D:61 | `RELEASE` sin reserva: crea la fila `RELEASED` con 0 unidades y el comando queda `REJECTED NOT_APPLICABLE` (SR:41-43 solo dice el efecto en la reserva) |
| D2, D:64-65 | `EXPIRE` que no toca: `REJECTED NOT_DUE`; `EXPIRE` sobre estado final: `NOT_APPLICABLE`. `NOT_DUE` no aparece en ningun spec |
| D2, D:67 | `SELL` sobre otro estado o sin reserva: `reservation.sale_rejected` |
| D2, D:48 | Textos fijos de `reason` y operadores `system:orders`, `system:sweeper` |
| D2, D:71 | Reintentos agotados: `RELEASE` y `EXPIRE` no publican; `RESERVE` y `SELL` si, con `PROCESSING_FAILED` (dQ:23 y dQ:35 no distinguen, ver hallazgo 10) |
| D2, D:69 | `RejectReason` suma `NOT_APPLICABLE` y `NOT_DUE` |
| D6, D:166 | Ultima reserva activa con pago anotado: pasa a `CONFIRMING` y congela |
| D6, D:168-169 | Reserva rechazada con pago anotado: `EXPIRED` con `LATE_PAYMENT_NO_STOCK` |
| D6, D:170 | Confirmar pago en `RESERVING`: solo anota el pago |
| D6, D:172 | Confirmar desde `RESERVED` con congelamiento fallido: `RESERVING`, `attempt + 1` |
| D6, D:175, D:184 | Confirmar o cancelar un pedido `REJECTED`: conflicto. OL:80 omite `REJECTED` |
| D6, D:180 | `reservation.expired` en `CONFIRMING`: sin cambio |
| D6, D:188 | Congelar un pedido fuera de `RESERVED`: conflicto |
| D6, D:189 | Prorrogar el pedido (solo caso de uso): sin requisito |
| D6, D:193-203 | Los 9 eventos del pedido, sus cargas y que se guardan en la misma transaccion (D:191). Solo hay «sin datos de la clienta» y el evento de atencion |
| D6, D:205 | `order.placed` lleva `release` y inventario encola todos los `RELEASE` antes que los `RESERVE`; evita un falso «pago tardio sin stock» |
| D6, D:207 | Suscriptores `inventory.order-events` y `orders.reservation-events`: que hacen con cada evento |
| D6, D:360 | Venta parcial: pedido vencido con lineas ya vendidas; reintentar solo aparta las no vendidas |
| D9, D:232 | Alfabeto Crockford, 40 bits, normalizacion de `O`, `I`, `L` al leer, 3 reintentos por choque de clave |
| D9, D:236 | Purga de hasta 100 vencidos (CC:65 y CC:69 no dan el numero) |
| D9, D:237 | Si llegan `ref` directo y de carrito, manda el del carrito |
| D10, D:242 | Nombre de 1 a 80 caracteres; `COALESCE` completa un nombre faltante; espacios y guiones se normalizan |
| D11, D:246-257 | Codigos HTTP exactos (201, 202, 200, 409, 422, 429, 404); `PAIR_LIMIT_EXCEEDED`, `CART_CODE_CONSUMED`, `CART_CODE_EXPIRED`, `CART_CODE_NOT_FOUND`; exactamente uno de `cartCode` o `lines`; forma de la respuesta del pedido |
| D12, D:271-285 | Que 11 de las 13 variables sean configurables, sus rangos y valores (solo estan como valor fijo: TTL, prorroga, tope, barrido, pares, espera, 24 h del carrito). Sin spec: `RESERVATION_SWEEPER` (SR:79 dice «poder apagarse»), `CART_MAX_LINES`, `CART_MAX_UNITS`, `CART_ISSUE_LIMIT`, `CART_ISSUE_WINDOW_SECONDS`, `TRUST_PROXY`, rechazo de valores fuera de rango |
| D12, D:267, D:365 | El `down` de la migracion 1 se niega si hay comandos de reserva |
| Riesgos, D:354 | `overdueReservations` en el estado de la cola y error registrado por cada `EXPIRE` rechazado |
| Riesgos, D:355 | `SELL` con el tipo `SALE` desactivado vende igual |
| Riesgos, D:356 | `trust proxy` y `X-Forwarded-For` desde la tienda |
| Riesgos, D:16, D:359 | Una reserva bloquea el cambio de SKU |

## 3. Afirmaciones de los specs vigentes que este change vuelve falsas o imprecisas sin modificarlas

Los 5 requisitos MODIFIED conservan el nombre identico (Q:23, Q:60, Q:67, E:9, W:63) y no perdieron escenarios originales. Sin MODIFIED quedan estas:

| Spec vigente | Afirmacion | Por que deja de ser cierta |
| --- | --- | --- |
| MT:61-66 «An inactive type cannot be used for new commands» | Un comando nuevo con tipo inactivo se rechaza | D:355: `SELL` usa `SALE` sin validar que este activo. Se contradicen y ningun escenario del change lo fija |
| Q:85-98 «A command carries a movement type» (Q:86) | Cada comando acepta un tipo; sin codigo usa el tipo de sistema de la clase | `RESERVE`, `RELEASE` y `EXPIRE` llevan `type_code` nulo y `SELL` lleva `SALE` fijo (D:47) |
| Q:9 y su Purpose Q:4 | «Todo cambio de stock ... como un comando ... 202 PENDING» | Entran 4 comandos nuevos que no se aceptan por la ruta ni con 202 |
| E:55 «A duplicate or out-of-order delivery is harmless» | «Cada evento SHALL llevar el estado resultante y su numero de orden» | Los eventos de reserva (D:73, SR:115) y de pedido (D:193) no llevan numero de orden |
| W:26-31 «Every stock change is a recorded movement» | Todo cambio de stock es un movimiento | Reservar, liberar y vencer cambian `reserved` sin movimiento (solo `on_hand` se rige por la suma de movimientos) |
| PC:60-62 «Change a SKU» | Se rechaza si la variante «ya tiene movimientos de inventario» | D:16 y D:359: tambien se bloquea con solo una reserva; D lo acepta, ningun delta modifica `product-catalog` |
| E:5 Purpose | «eventos de cambio de stock» | Por el mismo motor viajan ahora eventos de reserva y de pedido |
| MT:29 | «Venta» figura como tipo sugerido | D depende de que su codigo `SALE` no cambie y no se borre (triggers); no esta en ningun spec |
| `warehouse-admin` líneas 9 y 16-17 | Atencion no ve acciones que modifican | Sigue cierto en este bloque; chocara en el bloque 4 |

Revisados sin conflicto: `public-catalog` 28-31, PC:83 (disponible en mano menos reservado), W:19-20 (`CHECK reserved <= on_hand`).

## Prioritized Findings (Blockers -> Major -> Nits)

No hay Blockers. Ningun hallazgo impide por si solo que el change se implemente, pero los Major dejan escenarios que una prueba no puede decidir.

### 1. El barrido de 100 por pasada puede romper la puerta de 60 s - Severity: Major
* **Reviewer Lens:** `egm-design` y `egm-structural`
* **Affected Scope:** D:91 y D:354; SR:79; SR:81-83; RM:383
* **Discrepancy Description**: D4 busca hasta 100 vencidas por pasada y encola un `EXPIRE` por cada una. No excluye las que ya tienen un `EXPIRE` pendiente o rechazado, asi que cada pasada puede repetir las mismas 100 mas antiguas. SR:79 dice «un vencimiento por cada una» sin tope. El «peor caso 15 s + 200 ms» solo vale para una reserva. Con mas de 100 vencidas a la vez (un Live), la puerta de 60 s no se cumple y un `EXPIRE` rechazado para siempre ocupa un lugar fijo.
* **Rationale & Recommendation**: La consulta debe saltarse las reservas con `EXPIRE` ya encolado para ese vencimiento, o paginar. SR:81-83 debe incluir un escenario con mas de 100 vencidas.

### 2. El tope de 2 pares se esquiva con reintentar y con pago tardio - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** D:172-173, D:185, D:223; OL:43; OL:97-102; RM:112
* **Discrepancy Description**: El limite solo se evalua al crear el pedido, y un pedido vencido no cuenta. Una clienta con 2 pedidos vencidos puede crear 2 nuevos y luego reintentar o pagar tarde los vencidos: 4 pares apartados, contra «2 pares apartados como maximo» del roadmap.
* **Rationale & Recommendation**: Decidir si reintentar y pago tardio vuelven a comprobar el limite. Si no, escribirlo como excepcion explicita en OL:43.

### 3. Vender con el tipo `SALE` desactivado contradice `movement-types` y no tiene escenario - Severity: Major
* **Reviewer Lens:** `egm-design` y `egm-structural`
* **Affected Scope:** D:355; MT:61-66; Q:85-98; SR:52-65; dQ completo
* **Discrepancy Description**: D dice que `SELL` no valida que `SALE` este activo y pide una prueba que lo compruebe. MT:61 exige rechazar tipos inactivos y ningun delta lo acota. Q:86 queda falso para los 4 comandos nuevos.
* **Rationale & Recommendation**: Agregar un escenario «Venta con el tipo desactivado» en SR o dQ, y acotar MT:61 y Q:86 a los comandos de movimiento de las rutas de inventario.

### 4. Los eventos de reserva no llevan numero de orden y E:55 lo exige a cada evento - Severity: Major
* **Reviewer Lens:** `egm-design` y `egm-structural`
* **Affected Scope:** E:55; D:73; D:193; SR:115
* **Discrepancy Description**: E:55 exige estado resultante y numero de orden a cada evento. Los eventos de reserva y de pedido llevan estado pero no secuencia. D resuelve el desorden con «reserva vigente», no con orden.
* **Rationale & Recommendation**: Acotar E:55 a los eventos de cambio de stock dentro del MODIFIED de dE, o dar secuencia a los eventos nuevos.

### 5. Reintentar no tiene regla de espera ni de respuesta - Severity: Major
* **Reviewer Lens:** `egm-design` y `egm-structural`
* **Affected Scope:** D:213; D:255; OL:97-102; OL:133-134
* **Discrepancy Description**: D11 da a `retry` 200 o 202, pero D7 y el requisito de espera (OL:134) mencionan solo crear y confirmar. El escenario «Retry with stock» (OL:100-102) espera un estado estable que solo se ve si la peticion espera.
* **Rationale & Recommendation**: Incluir reintentar en D7 y OL:134, o hacer que el escenario consulte despues. Dejar escrito el 200 o 202 de confirmar y de reintentar.

### 6. El spec usa etiquetas y el design usa literales; una prueba no sabe cual comprobar - Severity: Major
* **Reviewer Lens:** `egm-design` y `egm-structural`
* **Affected Scope:** OL:14, 21, 36, 43, 47, 77, 127, 131; CC:53, 62; SR:53, 57, 65; dW:12; dE:20; D:47, 136, 166, 169, 178, 209, 223, 250, 355
* **Discrepancy Description**: El spec dice «apartando», «pago tardio sin stock», «un codigo propio» y «conflicto»; D dice `RESERVING`, `LATE_PAYMENT_NO_STOCK`, `PAIR_LIMIT_EXCEEDED` (409) y `CART_CODE_*`. SR:53 y SR:57 nombran el movimiento «Venta», un nombre que el Gerente puede renombrar; D:47 y D:355 fijan el codigo `SALE`. `NOT_DUE` y `NOT_APPLICABLE` solo aparecen como «no aplicable» o no aparecen.
* **Rationale & Recommendation**: Poner entre comillas de codigo el literal exacto (estado, motivo, codigo de error y codigo de tipo) en cada escenario, sin cambiar el idioma de la prosa.

### 7. Vender una reserva activa pero ya pasada de hora tiene dos lecturas - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** D:66, D:132; SR:63-65; SR:67-68
* **Discrepancy Description**: D2 vende cualquier reserva `ACTIVE` o `FROZEN` sin mirar `expires_at` («gana el primero»). SR:68 dice que una activa vence al alcanzar su vencimiento. El escenario «Sale of an expired reservation» no distingue la fila `EXPIRED` de una activa vencida que el barrido aun no proceso.
* **Rationale & Recommendation**: Precisar en SR:63-65 que se trata de la fila `EXPIRED` y declarar que una activa vencida y sin procesar todavia se puede vender.

### 8. Huecos y contradicciones dentro del design - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** D:159; D:167; D:291-293; D:242; OL:112-116; OL:18
* **Discrepancy Description**: D:159 dice que un hecho sobre una reserva no vigente «no cambia nada» y D:167 dice que publica `order.release_requested`. La tabla D6 no tiene fila para `activated` vigente con el pedido ya `CANCELLED`, `REJECTED` o `EXPIRED`, y OL:114-116 depende de ella. El recorrido (D:291-293) pone el registro de la clienta en la transaccion de `PlaceOrder`, pero D10 lo hace por un puerto aparte. Si luego falla el limite o el codigo queda una clienta sin pedido, y OL:18 solo promete no crearla en el caso del telefono invalido.
* **Rationale & Recommendation**: Completar D6, decidir la frontera de transaccion y escribir en OL que la clienta puede existir aunque el pedido se rechace.

### 9. `ClockPort` es un puerto nuevo sin contrato; el gate 8 no tiene escenario - Severity: Major
* **Reviewer Lens:** `egm-design` y `egm-structural`
* **Affected Scope:** D:321; D:336-347; RM:389
* **Discrepancy Description**: D:321 lista `ClockPort` entre los puertos de `orders/application`; la tabla de contratos no lo tiene. El gate pide una prueba de contrato por cada puerto nuevo.
* **Rationale & Recommendation**: Agregarlo a la tabla o aclarar que ya existe. Dejar `pnpm check:full` como tarea en `tasks.md`, ya que no es un escenario de spec.

### 10. dQ debilita un requisito y deja ambiguo «comando de reserva» - Severity: Major
* **Reviewer Lens:** `egm-structural` y `egm-design`
* **Affected Scope:** dQ:4 contra Q:24; dQ:10-12; dQ:23; dQ:33-35; dQ:47
* **Discrepancy Description**: Q:24 dice «el stock y el movimiento ya cambiaron»; dQ:4 dice «el stock, el movimiento o la reserva», con lo que un ingreso APPLIED podria quedar sin movimiento. dQ:12 dice «ningun movimiento asociado» pero el escenario no dice que es `RESERVE` (es falso para `SELL`). dQ:23 y dQ:35 dicen «comando de reserva» mientras que dQ:47 usa esa expresion para los cuatro tipos y D:71 solo publica para `RESERVE` y `SELL`. Falta el escenario de `SELL` agotado con `reservation.sale_rejected` y `PROCESSING_FAILED`.
* **Rationale & Recommendation**: Redactar «el stock y el movimiento, o el efecto sobre la reserva segun su tipo», nombrar `RESERVE` y `SELL`, y agregar el escenario de `SELL`.

### 11. Afirmaciones vigentes falsas sin MODIFIED - Severity: Major
* **Reviewer Lens:** `egm-design` y `egm-structural`
* **Affected Scope:** Q:4 y Q:9; Q:86; W:27; PC:60-62; MT:61 (ver seccion 3)
* **Discrepancy Description**: Q:9, Q:86, W:27, PC:60-62 y MT:61 dejan de describir lo que pasa tras el change, y ningun delta los toca.
* **Rationale & Recommendation**: Agregar los MODIFIED correspondientes (en `product-catalog` solo sustituir «movimientos» por «movimientos o reservas»).

### 12. Pago tardio: el spec no dice lo que el design y el roadmap exigen - Severity: Major
* **Reviewer Lens:** `egm-design` y `egm-structural`
* **Affected Scope:** OL:69; OL:71-77; D:172-173, D:185, D:205, D:360; RM:387
* **Discrepancy Description**: OL:69 dice volver a apartar «los mismos pares» y D dice las lineas no vendidas. Falta el escenario del pedido apartado con congelamiento fallido (reserva vencida sin barrer). Tampoco hay requisito para liberar antes de reservar (D:205) ni para la venta parcial. Sin ello un pedido puede recibir un falso «pago tardio sin stock» al bloquearse con sus propias reservas.
* **Rationale & Recommendation**: Cambiar a «las lineas no vendidas» y agregar los tres escenarios.

### 13. El comportamiento de los suscriptores y de los eventos del pedido no esta en ningun spec - Severity: Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** D:191, D:193-203, D:207; dE:28-37; CR:31-36
* **Discrepancy Description**: Nada dice que inventario convierte `order.placed` en `RELEASE` y luego `RESERVE`, `order.payment_confirmed` en `SELL`, ni que pedidos convierte `reservation.*` en cambios del pedido. dE:29 pide ignorar tipos desconocidos sin un escenario que lo pruebe. CR:35 prueba un solo evento.
* **Rationale & Recommendation**: Agregar un requisito de cada lado con escenarios de la forma del evento y de que ningun evento lleva telefono ni nombre.

### 14. cart-codes: escenarios que faltan - Severity: Major
* **Reviewer Lens:** `egm-structural` y `egm-design`
* **Affected Scope:** CC:20-29; CC:38-47; CC:49-62
* **Discrepancy Description**: CC:21 enumera 5 causas de rechazo y hay escenario de solo 2. Faltan: carrito vacio, unidades, variante inexistente, `ref` invalido, crear con un codigo inexistente (`CART_CODE_NOT_FOUND`), codigo gastado tras un pedido rechazado por stock (CC:50) y dos pedidos simultaneos con el mismo codigo, que es la garantia del `UPDATE ... WHERE consumed_at IS NULL` (D:235). CC:46-47 no dice si un codigo inexistente responde 200 con `{status}` (D:234, D:249) o 404.
* **Rationale & Recommendation**: Agregar esos escenarios y fijar el HTTP de la lectura.

### 15. Redaccion que una prueba no puede comprobar - Severity: Major
* **Reviewer Lens:** `egm-structural` y `egm-design`
* **Affected Scope:** CC:10; CC:32; CC:36; CC:65, CC:69; OL:46-47; OL:50-51; OL:73; OL:129-131
* **Discrepancy Description**: «imposible de adivinar» no es medible (D:232: 40 bits, Crockford). «Hasta el maximo por pasada» sin el numero 100 (D:236). CC:32 exige la IP de la clienta, pero la cabecera solo la manda la tienda en el bloque 3, y CC:36 no da limite ni ventana (20 por 600 s, D:283-284). OL:46-47 pide un pedido de origen agente, que `POST /orders` no crea (D:224): solo se prueba llamando al caso de uso. OL:73 dice «un solo clic» y OL:50-51 («queda para una persona») es del bloque 2. OL:129-131 solo es reproducible con un fake.
* **Rationale & Recommendation**: Escribir los valores, y en cada escenario la via de prueba (caso de uso, fake, cabecera simulada).

### 16. Filas de D6 y D2 sin escenario, y OL:80 omite `REJECTED` - Severity: Major
* **Reviewer Lens:** `egm-structural` y `egm-design`
* **Affected Scope:** OL:79-88; OL:57-66; OL:104-109; OL:97-102; seccion 2
* **Discrepancy Description**: OL:80 lista los estados que se cancelan y los que dan conflicto, y deja fuera `REJECTED` (D:184 da conflicto). Faltan escenarios de confirmar en `RESERVING`, confirmar un `REJECTED`, cancelar dos veces, congelar o reintentar en otro estado (conflicto), `expired` en `CONFIRMING`, y los de SR: `RESERVE` sobre fila existente, `RELEASE` sobre inexistente, `EXPIRE` no vencido, `SELL` sobre otro estado o liberar una reserva congelada.
* **Rationale & Recommendation**: Agregar un escenario por fila de las tablas D2 y D6, con el motivo literal del rechazo.

### 17. La configuracion de las duraciones y limites no esta en ningun spec - Severity: Minor
* **Reviewer Lens:** `egm-structural` y `egm-design`
* **Affected Scope:** D:271-285; SR:21, SR:79, SR:90, SR:97; CC:10, CC:61
* **Discrepancy Description**: Los specs fijan 30 min, 24 h, 5 s y 24 h sin decir que son valores por defecto configurables. Solo el barrido dice «configurable».
* **Rationale & Recommendation**: Anadir una frase «por defecto, configurable» y un escenario de valor fuera de rango al arrancar.

### 18. Reintentar borra la marca del pago - Severity: Minor
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** D:185; OL:97-98
* **Discrepancy Description**: Un pedido vencido por `LATE_PAYMENT_NO_STOCK` o `SALE_NOT_APPLIED` implica una clienta que ya pago; reintentar «sin pago anotado» borra la evidencia.
* **Rationale & Recommendation**: Conservar la marca historica o impedir el reintento en esos casos.

### 19. Congelar se lee como que vender y liberar esperan al tope - Severity: Minor
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** SR:97
* **Discrepancy Description**: «solo termina vendida, liberada o vencida al cumplirse el tope» sugiere que las tres esperan.
* **Rationale & Recommendation**: Decir que se vende o libera en cualquier momento y que solo vence al llegar al tope.

### 20. «Correlativo» promete lo que una identidad no da - Severity: Minor
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** OL:10, OL:14; D:265
* **Discrepancy Description**: `number bigint` por identidad deja huecos con cada rollback.
* **Rationale & Recommendation**: Decir «creciente» o aceptar los huecos.

### 21. Despacho lee el pedido con telefono y nombre de la clienta - Severity: Minor
* **Reviewer Lens:** `egm-design` y `egm-structural`
* **Affected Scope:** D:251, D:257; OL:149-157; CR:5; RM:152
* **Discrepancy Description**: RM:152 propone que Despacho vea los pedidos con pago confirmado; OL y D le dejan leer cualquiera y D devuelve telefono y nombre. El Purpose de CR:5 («sin que su telefono viaje fuera del contexto») no es cierto frente a esa respuesta.
* **Rationale & Recommendation**: Decidir si Despacho ve el telefono y ajustar el Purpose a «no viaja en eventos».

### 22. `trust proxy` global afecta al throttler de login - Severity: Minor
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** D:14, D:233, D:356; CC:31-36
* **Discrepancy Description**: Fijar `trust proxy` en `main.ts` cambia `request.ip` tambien en `LoginThrottlerGuard`. No hay escenario de regresion ni de que la IP sea la de la clienta.
* **Rationale & Recommendation**: Agregar un escenario con la cabecera simulada y otro de login sin cambio.

### 23. Purga: «sin usar» contra todos los vencidos - Severity: Minor
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** CC:68; D:236
* **Discrepancy Description**: CC:68 dice «vencidos sin usar»; D:236 borra todos los vencidos, tambien los consumidos.
* **Rationale & Recommendation**: Decidir cual vale y ajustar uno.

### 24. Crear sin carrito no es idempotente - Severity: Minor
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** D:215, D:223; OL:133-146
* **Discrepancy Description**: Con `lines`, reintentar tras un 202 crea otro pedido y otras reservas; el codigo solo protege el caso con carrito.
* **Rationale & Recommendation**: Anotarlo como riesgo o pedir una clave de idempotencia.

### 25. Un ajuste de conteo por debajo de lo reservado ahora es alcanzable - Severity: Minor
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** W:19-23, W:33-35; D:10
* **Discrepancy Description**: Hasta ahora `reserved` era siempre 0. Un `ADJUST` que baja `on_hand` bajo `reserved` choca con el CHECK y ningun spec dice el resultado.
* **Rationale & Recommendation**: Agregar un escenario (rechazo por `INSUFFICIENT_STOCK`).

### 26. Un `RELEASE` agotado puede retener un par hasta 24 h sin indicador - Severity: Minor
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** D:71, D:354
* **Discrepancy Description**: `overdueReservations` cubre solo `EXPIRE`; un `RELEASE` fallido sobre una reserva congelada deja el par retenido hasta el tope.
* **Rationale & Recommendation**: Ampliar el indicador o documentarlo.

### 27. Datos de la fila de cierre previo y de la columna `type_code` - Severity: Minor
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** D:7, D:47, D:70, D:263
* **Discrepancy Description**: La fila `RELEASED` de cierre previo necesita `holder_ref` y `line_no`, que `RELEASE` no lleva; D no dice si admiten nulo. La migracion tampoco dice que se quita el `NOT NULL` de `type_code`.
* **Rationale & Recommendation**: Escribirlo en D12.

### 28. Orden de bloqueo del congelamiento - Severity: Minor
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** D:83
* **Discrepancy Description**: No fija el orden de los `FOR UPDATE`; dos congelamientos del mismo pedido pueden bloquearse entre si.
* **Rationale & Recommendation**: Fijar el orden por id.

### 29. Lectura de carrito devuelve campos que el spec no pide - Severity: Minor
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** CC:39; D:234
* **Discrepancy Description**: D devuelve ademas SKU, subtotal y si alcanza para las unidades; CC:39 no los lista. Tampoco dice que Despacho recibe 403.
* **Rationale & Recommendation**: Completar CC:39 y agregar el escenario de 403.

### 30. customer-registry: huecos de validacion - Severity: Minor
* **Reviewer Lens:** `egm-structural` y `egm-design`
* **Affected Scope:** CR:9-29; D:242
* **Discrepancy Description**: Sin requisito de nombre de 1 a 80 caracteres, sin escenario de espacios y guiones, sin escenario de que un nombre faltante se completa. CR:25 no da la regex.
* **Rationale & Recommendation**: Agregar los tres escenarios y citar la regex.

### 31. Prerrequisitos de escenarios de OL - Severity: Minor
* **Reviewer Lens:** `egm-structural` y `egm-design`
* **Affected Scope:** OL:62; OL:141; SR:83; dW:11-12; OL:129-131
* **Discrepancy Description**: «una sola confirmacion de pago» no dice como se mide. OL:141 exige esperar 5 s reales y SR:83 un barrido de 15 s reales. dW:11-12 es asincrono y no dice «al llegar a pago confirmado».
* **Rationale & Recommendation**: Decir que la prueba usa reloj inyectado o la configuracion reducida, y precisar que se cuenta.

### 32. Faltan alternativas descartadas en D5, D6, D9, D10, D11 y D12 - Severity: Minor
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** D:136; D:232-233; D:242
* **Discrepancy Description**: El estandar pide alternativas para las decisiones relevantes; solo las tienen D1, D2, D3, D4, D7 y D8.
* **Rationale & Recommendation**: Agregar al menos las del formato del codigo, el throttler y los 7 estados frente a los 4 del roadmap.

### 33. Los deltas no abren igual - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** SR:1-5, OL:1-5, CC:1-5, CR:1-5 frente a dQ:1, dE:1, dW:1
* **Discrepancy Description**: Los cuatro nuevos abren con `# Spec Delta` y `## Purpose`; los tres MODIFIED empiezan en `## MODIFIED Requirements`.
* **Rationale & Recommendation**: Es el formato de OpenSpec para deltas; confirmar con `openspec validate`.

### 34. «MUST NOT cambiar nada» tiene excepciones no declaradas - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** SR:35; D:61, D:67
* **Discrepancy Description**: `RELEASE` sin reserva crea una fila y `SELL` rechazado publica un evento.
* **Rationale & Recommendation**: Anotar las dos excepciones en SR:35.

### 35. Sin sesion es 401, no 403 - Severity: Nit
* **Reviewer Lens:** `egm-structural` y `egm-design`
* **Affected Scope:** OL:149
* **Discrepancy Description**: «Cualquier otra combinacion MUST responder prohibido» incluye al usuario sin sesion.
* **Rationale & Recommendation**: Acotar a usuarios con sesion y rol distinto.

### 36. Redundancia en el congelamiento todo o nada - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** SR:108
* **Discrepancy Description**: «vencida» y «ya paso su vencimiento» son la misma condicion; no cubre una `FROZEN` con `frozen_until` pasado sin barrer.
* **Rationale & Recommendation**: Unificar y agregar el caso.

### 37. Estados y carga de SR y OL incompletos - Severity: Nit
* **Reviewer Lens:** `egm-structural` y `egm-design`
* **Affected Scope:** SR:115; OL:21; OL:123; CR:35
* **Discrepancy Description**: SR:115 no lista `lineNo` ni motivo como campos (D:73 si). OL:21 omite `rechazado` de los estables. Las etiquetas de motivo de atencion no estan mapeadas a `LATE_PAYMENT_NO_STOCK`, `SALE_NOT_APPLIED`, `PAYMENT_NOT_HELD`.
* **Rationale & Recommendation**: Completar los campos y el mapeo.

### 38. Purpose de E:5 queda corto - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** E:5
* **Discrepancy Description**: Habla de eventos de cambio de stock; ahora tambien viajan los de reserva y pedido.
* **Rationale & Recommendation**: Dejarlo o ampliarlo en dE.

### 39. dW:4 solo nombra a Atencion - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** dW:4; D:252
* **Discrepancy Description**: Las rutas de confirmar admiten a Atencion y Gerente.
* **Rationale & Recommendation**: Decir «quien confirmo» sin limitarlo a Atencion.

## Resumen de severidades

Blocker 0, Major 16, Minor 16, Nit 7 (39 hallazgos tras deduplicar). Puerta de salida: 7 de 8 puntos cubiertos (uno solo en parte), 1 falta.

## Archivos leidos

Los dos revisores leyeron completos los 7 targets y los 11 archivos de GoldfishContext (ver tabla de estado). Ninguno reporto archivos que no pudo leer. Yo tambien lei los 7 targets, `design.md` y los tres specs vigentes de cola, eventos y stock, y las lineas 340-440 de `ROADMAP.md`; con eso confirme los nombres de los requisitos MODIFIED, los valores citados en 5 hallazgos (SR:79, dQ:4, dQ:23, OL:80, CC:65) y los puntos de la puerta. El resto de los numeros de linea citados son los de los revisores, no se re-verificaron uno por uno.
