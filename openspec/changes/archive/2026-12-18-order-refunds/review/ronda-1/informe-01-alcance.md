LEÍDO: `instrucciones.md`, `proposal.md`, `design.md`, `tasks.md`, `specs/order-refunds/spec.md`, y de `specs/` solo las líneas de `admin-orders` y `order-desk` que cito. No leí las otras ocho specs. Del código miré `apps/admin/src/components/ui/` y `OrdersBoard.tsx`. No comprobé qué hay en producción.

VEREDICTO: El núcleo (estados DUE/DONE/VOID, 4 rutas, bloque en la página del pedido) resuelve el problema, y ninguna decisión del plan contradice lo que dijo el dueño. Pero el plan trae más de lo que cinco personas necesitan (migración de datos que no existen, reingreso por evento propio, candados de concurrencia) y le falta una cosa para el uso diario: que el dinero pendiente se vea sin entrar a una pestaña.

### [Mayor] Nada avisa del dinero por devolver fuera de la pestaña
- Dónde: `specs/admin-orders/spec.md:6`, `specs/order-desk/spec.md:31`, `design.md:322` (la fila), `design.md:218-236`
- Qué falla: la meta del cambio es que no se pierda de vista el dinero por devolver. El número `refundsDue` solo se ve dentro de «Pedidos». «Pedidos» abre en «Esperando pago» (`admin-orders/spec.md:6`) y el menú no lleva ningún número. Una devolución de una clienta que no manda su QR queda en una pestaña que nadie abre. Es la misma falla de hoy («depende de que alguien se acuerde»), con una pestaña más. En `OrdersBoard.tsx` solo veo el badge por fila (`:301`). No comprobé si el menú ya tiene algún contador.
- Prueba: `proposal.md:5` («depende de que alguien se acuerde»); `admin-orders/spec.md:6`
- Arreglo: añadir al requisito del menú «Pedidos» un número o punto cuando `refundsDue > 0`, con `refundsDue` que ya trae `GET /orders`. Es una línea de spec y de UI, sin dato nuevo. Si no se quiere, que «Pedidos» abra en «Por devolver» cuando `refundsDue > 0`.

### [Mayor] La migración de pedidos anteriores probablemente no sirve para `RETURNED`
- Dónde: `design.md:210`, `design.md:212`, `design.md:325`, `specs/order-refunds/spec.md:233-239`, `tasks.md:38-39`, `tasks.md:146`
- Qué falla: «Cerrar con devolución» es de `dispatch-board`, que está sin probar (`proposal.md:26`) y se publica junto con este cambio (`proposal.md:7`). Si es así, en producción no hay ningún `RETURNED`. El respaldo de `RETURN` sería código muerto, y también la reversa y las pruebas que lo cubren. Si en cambio sí hay `RETURNED` reales, casi seguro ya se devolvió su dinero. La migración los pondría todos «Por devolver» y llenaría la pestaña de falsos pendientes. Alguien tendría que quitarlos uno por uno con una nota (D9, `design.md:325`). El número de la pestaña dejaría de significar algo justo en el primer día. Algo parecido puede pasar con `CANCELLED_WITH_PAYMENT`: no comprobé cuántos hay.
- Prueba: `proposal.md:26`; `design.md:7` («ya existen» dentro del código de `dispatch-board`)
- Arreglo: pedir al dueño la cuenta real de pedidos `RETURNED`, `CANCELLED` y `REJECTED` con pago. Si son cero o pocos, borrar el respaldo de `RETURN` (y el requisito «Orders closed before this change owe their money», o dejarlo solo para `UNUSED`). Cargar a mano las pocas que haya. Con esto se acorta 2.1, 9.2 y la reversa.

### [Mayor] Candados de concurrencia sobredimensionados para cinco personas
- Dónde: `design.md:99-112`, `design.md:145`, `design.md:329`, `specs/order-refunds/spec.md:118-127`, `148-168`, `tasks.md:78-80`
- Qué falla: el cliente elige el `no` de cada devolución y tiene que ser «el siguiente». El corregir lleva `at` comparada «al milisegundo». Registrar y abrir tienen cada uno una matriz de `SAME` y `REFUND_CONFLICT`. Hay una prueba de 20 rondas por cinco pares. Con cinco personas, que además hablan por el mismo chat, esto son tres requisitos y un grupo de pruebas para una carrera que el propio plan acepta como riesgo en D9 («Dos personas la registran» y «Risks», `design.md:329`). El costo diario también existe: un corregir con `at` vieja da 409 y obliga a recargar y repetir en el celular.
- Prueba: `design.md:329` («Evitarlo del todo pediría reservar la devolución antes de pagar»); `design.md:99`
- Arreglo: conservar solo lo que protege dinero. Eso es el 409 del segundo registro de una `DONE` (`spec:149`) y la idempotencia de abrir por `no`. Quitar `at` de reopen: reabrir una `DONE` ya `DUE` responde 200 sin cambios. Dejar `3.7` en dos pares: registrar con registrar, y abrir `PAIRS` con cerrar.

### [Mayor] El reingreso por evento propio cuesta un módulo entero para dejar de usar Inventario a mano
- Dónde: `design.md:171-178`, `design.md:160`, `tasks.md:84-86`, `specs/order-refunds/spec.md:196-213`, `proposal.md:25`
- Qué falla: abrir una `PAIRS` con `restock` publica `order.pairs_returned`, con otro `OrderEventReader`, otro camino del suscriptor, una clave nueva de 55 caracteres y un `state` por línea (`APPLIED`, `PENDING`, `FAILED`). El plan mismo reconoce que quitar la devolución no descuenta el stock, así que el sistema ya delega la parte difícil a una persona. «El par vuelve solo al inventario» es una decisión del plan (`proposal.md:25`), no del dueño. Para un par devuelto por una clienta, el equipo ya sabe hacer un ingreso en Inventario. El otro caso, el par que «no aparece», no debería ingresar nada.
- Prueba: `design.md:178`; `design.md:160`
- Arreglo: decisión para el dueño. Si no le importa el ingreso automático, dejar `restock` fuera, avisar «sube el stock en Inventario» en la ventana y quitar `4.1`, el evento, la clave y `lines[].state`. Si se mantiene, no hay nada que cambiar: es el mayor costo evitable del plan.

### [Menor] «Mis pedidos» no necesita las devoluciones
- Dónde: `proposal.md:53`, `design.md:135`, `tasks.md:49` («una tercera consulta fija»), `tasks.md:75`
- Qué falla: la clienta ya ve su devolución en la página del pedido (D8). Meterla también en `customer-order-history`, con su lector, su tercera consulta SQL y su prueba, suma una superficie más a la privacidad (`order-results-whitelist`). A ella le basta una línea en la lista que remita al pedido.
- Prueba: `design.md:135`, `design.md:288-299`
- Arreglo: quitar `customer-order-history` y la tercera consulta de `sql-account-orders.reader.ts`. En «Mis pedidos» dejar el texto que ya existe del paso, y que el detalle del dinero salga solo en la página del pedido.

### [Menor] `radio-group.tsx` nuevo y cambio al estándar para dos usos
- Dónde: `design.md:13`, `design.md:257`, `tasks.md:94-96`
- Qué falla: el plan dice que no existe un control para elegir entre pocas opciones y crea `ui/radio-group.tsx`, con su prueba, su muestra en `componentes.astro` y cambios en `.ux/standard/components.md` y `CHANGELOG.md`. En `apps/admin/src/components/ui/` ya hay `select.tsx`, `option.tsx`, `switch.tsx` y `tabs.tsx`. No comprobé si `option.tsx` es una opción tipo tarjeta que sirva para esto. El dueño pidió armonía antes que tamaños mínimos: añadir un componente al estándar de UX por una ventana de tres medios es un cambio global para un caso.
- Prueba: `design.md:13`; lista de `components/ui/`
- Arreglo: comprobar primero si `option.tsx` o `tabs.tsx` sirve para QR / Transferencia / Efectivo. Solo si no, crear el componente.

Dos cosas más, que no son hallazgos.
- Los motivos `RETURN` y `UNUSED` (`design.md:92`) cambian solo el texto, porque ambos son «el total». Se podrían derivar del estado del pedido y quitar un valor del `CHECK`. Es un ahorro pequeño.
- D8 promete a la clienta «te lo devolvemos completo» (`design.md:80`), pero el equipo puede registrar menos con una rebaja (`spec:130`). No lo cuento como falla, porque la nota y el texto de «Te devolvimos Bs X» lo cubren.
