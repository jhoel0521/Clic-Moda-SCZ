# Informe consolidado: revisión EGM, ronda 1, de `web-order-flow`

## Abreviaturas

- `D:n` línea n de `openspec/changes/web-order-flow/design.md`; `T:n` línea n de `tasks.md`; `P:n` línea n de `proposal.md`; `R:n` línea n de `openspec/ROADMAP.md`.
- Specs delta del plan: `DS` (`specs/order-desk`), `AO` (`specs/admin-orders`), `SK` (`specs/shop-checkout`), `WC` (`specs/web-checkout`), `SC` (`specs/shop-cart`), `SCP` (`specs/shop-catalog-pages`), `SPI` (`specs/shop-product-inquiry`), `OC` (`specs/order-codes`). `DS:n` es la línea n de ese spec.
- Informes de esta ronda: `Z` (`zoom_out_report.md`), `CO` (`comprehension_report.md`), `CR` (`critic_report.md`), `IZ` (`intermediate_zoom_out_report.md`), `IR` (`implementation_readiness_report.md`), `CC` (`code_claims_report.md`), `SP` (`specs_consistency_report.md`). `Z3` es el tercer hallazgo de `Z` en el orden en que aparece en ese informe.
- Rutas de código relativas a la raíz del repositorio.

## 1. Resumen para quien decide

**`design.md`: listo tras correcciones.** La idea general se sostiene: el pedido web reutiliza entero el camino de `POST /orders`, el código sale del número y la vista pública se arma por lista blanca. La etapa 8 lo confirma. Hay un Blocker que nace en el design: con Despacho, D8 combina el grupo con `onlyPaid` y la lista sale siempre vacía (C1). Los Major se reparten en tres frentes. El primero son riesgos de seguridad y datos personales que el design no nombra o acepta sin mitigar: la IP falsificable, el límite único si falla la lectura de la IP, el teléfono ajeno, `GET /public/orders/:id` sin límite, el ciclo de vida de los datos personales y `localhost` en `allowedDomains`. El segundo son dos huecos de diseño: no se dice cómo distinguir «repetido» de «no disponible», y el patrón de sondeo citado no existe. El tercero es la forma: el documento baja demasiado al detalle, a varias decisiones les falta la alternativa descartada y el dueño no lo puede leer.

**Specs: listos tras correcciones.** Los `MODIFIED` copian entero el requisito anterior y la aritmética de los códigos es correcta (lo comprobaron dos revisores). Los specs comparten el Blocker C1 (`DS:28-37`). Tienen además dos Major: un escenario de `AO` que depende de la temporización (C15) y la regla del botón de consulta, que choca con el spec vigente de `shop-product-inquiry` (C16).

**`tasks.md`: no listo.** Dos tareas no pueden cerrar tal como están. El lint de la tienda rechaza los `.mjs` nuevos de 8.1 y 8.9 (C2), y `createStatusCode` no acepta el resultado del pedido web en 5.4 (C3). Hay además archivos que las tareas modifican sin listarlos, tres tareas demasiado grandes (8.2, 5.4 y 8.4) y varias tareas que dejan decisiones al subagente (2.2, 3.5, 3.6, 9.1 y 9.5).

**Conteo de ítems consolidados:** 3 Blocker, 42 Major y 28 Nit (73 en total). Se descartaron 3 hallazgos (sección 6).

**¿Se puede empezar a construir después de corregir los Blocker y los Major?** Sí, siempre que el dueño responda antes las preguntas de la sección 5, porque algunas cambian qué se construye.

## 2. Estado de los revisores

| Pasada | Revisor | Estado | Lo que no leyó |
| --- | --- | --- | --- |
| Etapa 5 | `egm-zoom-out` | completed | el resto de `tasks.md` (solo leyó 288 y 296), `specs/`, `openspec/specs/`, `config.yaml`, `ROADMAP.md`, los `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, `services/api/test`, `apps/*/src` (solo hizo grep en `services/api/src`) |
| Etapa 5 | `egm-inventive-catalyst` | completed | `proposal.md`, `tasks.md`, `specs/`, `config.yaml`, `ROADMAP.md`, los `AGENTS.md`, `ARCHITECTURE.md`, `.ux/` y todo el código |
| Etapa 6 | `egm-comprehension` | completed | nada fuera de sus dos documentos, como pide la etapa |
| Etapa 7 | `egm-design` | completed | `proposal.md`, `tasks.md`, nueve de los diez specs, `config.yaml`, `ROADMAP.md`, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, `apps/*/src`, `services/api/test`, `openspec/specs` |
| Etapa 7 | `egm-structural` | completed | todo salvo `design.md` y el contexto |
| Etapa 7 | `egm-style` | completed | todo salvo `design.md` y el contexto |
| Etapa 8 | `egm-zoom-out` | completed | `config.yaml`, los `AGENTS.md`, `ARCHITECTURE.md`, `proposal.md`, `tasks.md`, `specs/`, `openspec/specs/`, `.ux/`, todo el código y `customer-accounts` |
| Etapa 9 | `egm-implementation-readiness` | completed | `proposal.md`, `design.md`, nueve de los diez specs, `config.yaml`, `ROADMAP.md`, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/` |
| Etapa 9 | `egm-codebase-details` | completed | `proposal.md`, los specs, `config.yaml`, `ROADMAP.md`, `AGENTS.md`, `.ux/`, `design.md` salvo D8 y D9, `orders.module.ts`, `place-order.use-case.ts` (solo grep), `database.dbml`, `.env.example` |
| Etapa 9 | `egm-style` | completed | todo salvo `tasks.md` |
| Extra, código | `egm-codebase-details` | completed | `proposal.md`, `tasks.md`, `specs/`, el contexto, `ROADMAP.md`, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, `config.yaml`, `typeorm-orders.repository.ts`, `Order.place`, contratos y fakes de `orders/testing` (solo grep) |
| Extra, specs | `egm-design` | completed | `config.yaml`, `ROADMAP.md`, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, `services/api/test`, `apps/*/src` (salvo dos archivos), las líneas 527-596 del spec vigente de `order-lifecycle` y los demás specs vigentes |
| Extra, specs | `egm-structural` | completed | `config.yaml`, `ROADMAP.md`, los `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, `apps/*/src`, `services/api/test` y las líneas 81 en adelante del spec vigente de `warehouse-admin` |

Corrieron 13 ejecuciones. Todas terminaron y entregaron su informe: ninguna quedó `not run` y no hizo falta reintentar ninguna.

## 3. Verificación de los Blocker y los Major

Comprobé cada ítem yo mismo contra los documentos y el código.

| Ítem | Estado | Evidencia |
| --- | --- | --- |
| C1 | verificado | `D:181`: «`onlyPaid` suma `status = 'PAID'`» sobre `awaiting` = `status IN ('RESERVING','RESERVED','CONFIRMING')`. `DS:32-34` espera los `PAID` y `DS:29` dice «pida el grupo que pida». `T:111` y `T:200` exigen el escenario. |
| C2 | verificado | `apps/shop/eslint.config.mjs`: los globales de Node (`process`) solo se declaran para `*.config.{js,mjs,ts}`, y `js.configs.recommended` trae `no-undef`. `allowed-domains.mjs` y `scripts/check-proxy.mjs` no coinciden con ese patrón. El script `lint` es `eslint . && …` (`apps/shop/package.json:14`). |
| C3 | verificado | `services/api/src/orders/infrastructure/http/orders.dto.ts:49`: `createStatusCode(result: PlaceOrderResult)`. `T:153` devuelve `{ order: PublicOrderResult, replayed }` y `T:213` manda usar `createStatusCode`. |
| C4 | verificado | `order-request.ts:56-57` («La variante está repetida») y `place-order.use-case.ts:182-185` («La variante no existe o no está disponible») usan el mismo campo `lines[i].variantId`. `D:82` no dice cómo se distinguen. |
| C5 | verificado | `apps/shop/node_modules/astro/dist/core/app/node.js:61,107` toman `getFirstForwardedValue(x-forwarded-for)`, el valor de la izquierda. `D:292` acepta el riesgo, y `D:291` y `D:294` tratan el tope por teléfono como el freno. |
| C6 | verificado | `D:202-203`: si `clientIp` es `null`, no se manda `X-Forwarded-For`. `D:290` solo nombra el caso del proxy. |
| C7 | verificado | `D:221` dice «más `localhost` para el desarrollo», pero `T:274` lo agrega siempre. |
| C8 | verificado | `D:318`: «el número no está verificado». Ningún riesgo de `D:288-301` nombra el uso de un teléfono ajeno. |
| C9 | verificado | `D:104`: `GET :id` solo lleva `@Public()` y `no-store`, sin guard. |
| C10 | verificado en parte | `D:295` nombra que el enlace se comparte, pero no dice que no se puede revocar ni que queda en los registros del proxy. |
| C11 | verificado | `D:219` cambia el texto del pie. El design no fija plazo de conservación ni borrado. |
| C12 | verificado | `D:79` solo recorta el nombre y limita su largo. `D:231` lo usa en `chatLink`. |
| C13 | verificado en parte | `T:23` pide `InvalidOrderNumberError` en `order.errors.ts` y `T:30` corrige `orders.repository.port.ts`, y ninguno de los dos archivos está en «Archivos». En cambio, `T:73` (grep de `OrderSettings`, 15 archivos), `T:280` (`env.d.ts` y las pruebas), `T:322` (`footer.test.ts`) y `T:345` (`icons.ts`) sí cubren lo que `CC` daba por faltante. La tabla de `D:243-265` no marca qué se crea y qué se modifica. |
| C14 | verificado | En `apps/*/src` no aparece `visibilitychange`. `apps/admin/src/lib/stock.ts` solo exporta `waitForCommand` (línea 81) y funciones de un comando. |
| C15 | verificado | `AO:50` y `AO:52-54`: «Confirmando…» solo existe con 202. El escenario no fija la respuesta. |
| C16 | verificado en parte | `SCP` delta línea 63 resuelve el caso de todo agotado («Preguntar cuando vuelve» es la acción principal). Sigue abierto el caso sin talla: el spec vigente `openspec/specs/shop-product-inquiry/spec.md:21` dice «el botón está deshabilitado» y el delta no lo modifica. La tilde no coincide: `T:316` escribe «cuándo» y los specs «cuando». |
| C17 | verificado | `D:9-24` (16 viñetas sobre el código), `D:241`, `D:269` y `D:279` (`###` que no son decisiones), y los falsos encabezados en negrita de D8 y D10. |
| C18 | verificado | D2, D5, D6, D9 y D11 no tienen «Alternativa descartada». D1 (`D:51`), D3 (`D:87`), D7 (`D:146`) y D8 (`D:189`) sí la tienen. |
| C19 | verificado | Hay jerga sin explicar en `D:94`, `D:189`, `D:297` y `D:290`. «Línea» tiene cuatro sentidos (`D:7`, `D:144`, `D:219`) y «dirección» tres (`D:101`, `D:118`, `D:315`). Las rutas usan tres bases distintas (`D:9`, `D:13`, `D:21`). |
| C20 | verificado en parte | `orders.dto.ts:49-52` ya define el mapeo (202 en tránsito, 200 repetido, 201 nuevo), pero el design no lo escribe. `D:209` sí cubre el 201 `REJECTED`: redirige y conserva el carrito. Falta escribirlo como tabla. |
| C21 | verificado en parte | `services/api/src/orders/domain/value-objects/order-values.ts:35-45` tiene los nueve motivos. `D:231` y `T:353` no los listan ni apuntan a ese archivo. |
| C22 | verificado | `D:101`: «exactamente las claves del spec `web-checkout`», sin copiarlas. |
| C23 | verificado | `D:298-299` acepta el hueco. La regla del dueño está en `contexto_revisores.md:27`. `R:117` asigna el arreglo a `paid-order-hold`, que el design no nombra. |
| C24 | verificado | `D:154` y `D:181` definen la búsqueda por posición. `P:13` la incluye («posición en la serie»). |
| C25 | verificado | Hay dos puertos, `D:121-146` y `D:148-189`. Es un juicio de diseño, no un error de hecho. |
| C26 | verificado en parte | `D:223` y `T:327-335` existen tal como se describen. `openspec/changes/customer-accounts/proposal.md:7` usa `check:proxy`, `testLocals` y `setCookies`, así que quitarlos afecta al plan siguiente. |
| C27 | verificado en parte | La cookie está en `D:209` y `SC:77`. Pero `D:318` no le quita la cookie a este change: dice que `customer-accounts` la usa. `customer-accounts/proposal.md:7,22` y `customer-accounts/design.md:77,319` la reclaman. |
| C28 | verificado | `D:18`: el catálogo público no expone ids de variante. `D:80-87` agrega `variantIdsBySku`. |
| C29 | verificado en parte | Los hechos se confirman: `R:18` (cuentas fuera), `R:112` (tope solo del agente), `R:331` (`customer-accounts` estacionado), `R:364` (un solo change) y `R:37` (reunión del 2026-12-06). Pero `T:403-407` (10.4) ya pone al día el ROADMAP, solo que al final del change y no antes. El resultado de la reunión no está anotado en ningún documento leído. |
| C30 | verificado | `D:313-319` no lista los riesgos de C5, C8 y C11 como pendientes que hereda `customer-accounts`. |
| C31 | verificado | `T:280` toca unos 20 archivos con tres cambios distintos. `T:281` deja `readCart(<cookie>)` sin completar. |
| C32 | verificado | `T:211-216`: 3 archivos nuevos y unos 18 escenarios. El 400 de `lines` no tiene escenario. |
| C33 | verificado | `T:293-298`: formulario, script, normalización y 11 escenarios. |
| C34 | verificado | `apps/shop/src/pages/discovery.test.ts:43` prueba `/robots.txt` y no está en `T:322`. 8.8 no tiene «Hace». |
| C35 | verificado | `throttling.module.ts:25-35`: la fábrica es anónima dentro de `forRootAsync` y no se exporta. |
| C36 | verificado | `D:182` dice `seed(row, productNames)` y `T:110` dice `seed(input)` con otra forma. |
| C37 | verificado | `T:115-119` no tiene «Hace». `T:130` dice «las cuatro formas» sin nombrarlas. |
| C38 | verificado | `apps/admin/e2e/support/session.ts:20-26`: `createProduct` devuelve `{ categoryName }` y sus variantes no llevan SKU. `start-api.mjs:25` usa `PORT: '10018'`. `T:373` no da ninguno de los dos datos. |
| C39 | verificado | `apps/admin/src/pages/api/[...path].ts:5-14`: `allowed` usa `ALLOWED` e `isSettings`, y `T:345` solo mueve `isMedia` y `allowed`. `T:346` no da la tabla de permisos por rol. |
| C40 | verificado | `services/api/test/orders/order-migrations.e2e-spec.ts:3,138` usa `undoUntil` y `restoreMigrations`, mientras `T:38` cita `undoLastMigration`. |
| C41 | verificado en parte | `D:154` (`DeskSearch`), D3 (los cinco pasos) y D7 (`LINE_DESCRIPTIONS`) definen lo que falta. `seesAllOrders` existe en `orders.controller.ts:22` y `formatBs` en `apps/shop/src/lib/format.ts:2`. Las tareas remiten a esos lugares sin copiar el dato ni citar la sección exacta. |
| C42 | verificado | `T:337-340` y `T:378-381` no tienen «Archivos» ni un criterio que se pueda medir. |
| C43 | verificado en parte | `D:232` da el texto de los 30 s («Sigue confirmando; revisa en un momento»), pero `T:367` no lo copia. Ni el design ni la tarea dan el texto del 409. |
| C44 | verificado en parte | `D:239` dice qué notas cambian, pero no da su texto. |
| C45 | verificado | `D:215`: «de 72 px a 360 px». |

## 4. Ítems consolidados

Cada ítem conserva la severidad más alta que le dio un revisor. Las etiquetas «Minor-Major» y «Minor» de `egm-design` se leen como Major y Nit.

### Blocker

**C1. Blocker. Despacho con `group=awaiting` recibe una lista vacía.**
- Documento y líneas: `DS:28-37`, `D:181`, `T:111` y `T:200`.
- Qué falla: D8 combina el grupo `awaiting` con `status = 'PAID'`. Las dos condiciones nunca se cumplen juntas, así que la lista sale vacía. El escenario espera ver los pedidos `PAID`, y las tareas 3.5 y 5.2 lo exigen.
- Corrección: con `onlyPaid`, ignorar `group` y filtrar solo `status = 'PAID'`. Corregir D8, el fake y el requisito «Dispatch only lists paid orders». Sumar a 3.5 y 5.2 un caso con `group=attention`.
- Sale de: SP1.

**C2. Blocker. El lint de la tienda rechaza los `.mjs` nuevos.**
- Documento y líneas: `T:272-277` (8.1) y `T:327-335` (8.9).
- Qué falla: `no-undef` marca `process`, `console`, `fetch`, `setTimeout` y `URL` en `allowed-domains.mjs` y `scripts/check-proxy.mjs`. El hook del commit falla.
- Corrección: agregar a los archivos de 8.1 un bloque de `apps/shop/eslint.config.mjs` con los globales de Node para esos dos archivos, o escribir `allowed-domains` en `.ts`.
- Sale de: IR1.

**C3. Blocker. `createStatusCode` no acepta el resultado del pedido web.**
- Documento y líneas: `T:211-216` (5.4), `T:153` (4.3) y `D:104`.
- Qué falla: `createStatusCode` recibe un `PlaceOrderResult`, y `PlaceWebOrderUseCase` devuelve un `PublicOrderResult`. No compila.
- Corrección: en 5.4, modificar `orders.dto.ts` para que `createStatusCode` reciba `{ order: { status: OrderStatus }; replayed: boolean }`, y probarlo.
- Sale de: IR2.

### Major

**C4. Major. No se decide cómo distinguir «repetido» de «no disponible».**
- Documento y líneas: `D:82` y `D:87`.
- Qué falla: el delegado usa el mismo campo para los dos errores, y solo cambia el texto del mensaje.
- Corrección: detectar los SKU repetidos en `PlaceWebOrderUseCase` antes de delegar (así desaparece también la traducción de esos errores), o comparar contra constantes de mensaje exportadas.
- Sale de: CO2, CC2 y Z13.

**C5. Major. La IP del límite se puede falsificar, y nada frena apartar stock con teléfonos inventados.**
- Documento y líneas: `D:117-118`, `D:221`, `D:291-294`.
- Qué falla: Astro toma el valor de la izquierda de `X-Forwarded-For`, que manda la clienta. Rotando IP y teléfono se pueden apartar todos los pares de un producto, y también agotar el cupo de la IP de otra persona.
- Corrección:
  - tomar la IP del extremo derecho o de una cabecera que ponga el proxy, y probarlo en `check:proxy`;
  - poner un tope global de pedidos `WEB` abiertos o de pares retenidos por SKU, y mostrar un contador a Atención;
  - nombrar el riesgo en Risks.
  - El tope global es una regla nueva: ver la sección 5.
- Sale de: CR1.

**C6. Major. Si falla la lectura de la IP, el límite pasa a ser uno solo para toda la tienda.**
- Documento y líneas: `D:202-203` y `D:290`.
- Corrección: registrar un aviso cada vez que se envía sin IP, alertar los 429 y decidir si una IP nula falla cerrado o cuenta aparte.
- Sale de: CR2.

**C7. Major. `localhost` entra en `allowedDomains` también en producción.**
- Documento y líneas: `D:221` y `T:274`.
- Qué falla: el design dice que es solo para desarrollo y la tarea lo agrega siempre.
- Corrección: agregar `localhost` solo fuera de producción, y declarar que la tienda no publica ningún puerto fuera del proxy.
- Sale de: CO5 y CR19.

**C8. Major. Un tercero puede agotar el cupo de pares de un teléfono ajeno.**
- Documento y líneas: `D:81`, `D:291`, `D:294` y `WC` («A web order requires a name and a WhatsApp number»).
- Corrección: nombrar el riesgo en Risks. Además:
  - que el mensaje de tope no diga de quién son los pares;
  - que Atención escriba solo cuando la clienta inició el chat;
  - opcional: un cupo por teléfono y por hora.
- Sale de: CR3.

**C9. Major. `GET /public/orders/:id` no tiene límite de uso.**
- Documento y líneas: `D:104` y `D:211`.
- Corrección: un throttler propio y generoso, y que un id inexistente responda 404 sin leer las reservas.
- Sale de: CR5.

**C10. Major. El enlace secreto queda en los registros y no se puede revocar.**
- Documento y líneas: `D:106`, `D:210` y `D:295`.
- Corrección: documentarlo y pedir que los registros no guarden la ruta completa de `/pedido/`. Anotar también que el código correlativo deja ver el volumen de ventas.
- Sale de: CR6.

**C11. Major. Los datos personales no tienen plazo de conservación, y el pie promete más de lo que se cumple.**
- Documento y líneas: `D:219` y `D:294-295`.
- Corrección: fijar una regla de conservación, aunque sea manual, o escribir un texto de pie que no prometa de más. Decir qué no se escribe en los registros.
- Sale de: CR7.

**C12. Major. El nombre es texto libre y termina en el panel y en `wa.me`.**
- Documento y líneas: `D:79`, `D:181` y `D:231`.
- Corrección: quitar los caracteres de control y los bidireccionales, juntar los saltos de línea, usar `encodeURIComponent` en `chatLink` y agregar una prueba.
- Sale de: CR8.

**C13. Major. Hay archivos que las tareas modifican y no listan, o que dejan a un `grep`.**
- Documento y líneas: `T:21-33`, `T:73`, `T:82`, `T:206` y la tabla `D:243-265`.
- Corrección:
  - sumar `order.errors.ts` a 1.1 y `orders.repository.port.ts` a 1.2;
  - nombrar las rutas exactas en 2.3, en 3.1 (`fakes.spec.ts` y `typeorm-orders.e2e-spec.ts`) y en 5.3 (`public-catalog.e2e-spec.ts`);
  - agregar a la tabla del design una columna Crear/Modificar.
- Sale de: CC3 e IR3.

**C14. Major. El patrón de sondeo de `src/lib/stock.ts` con `visibilitychange` no existe.**
- Documento y líneas: `D:232`.
- Corrección: describir el sondeo de `OrdersBoard.tsx` con sus propias palabras: cada 15 s, solo con la pestaña visible, y que se reanuda al volver a la pestaña.
- Sale de: CC1.

**C15. Major. «Confirm a reserved order» depende de cuánto tarde la API.**
- Documento y líneas: `AO:50-54`, `T:367` y `T:374`.
- Corrección: el WHEN dice «la API responde 202 y después `PAID`», y se suma un escenario con 200 directo. El requisito lleva el tope de 30 s y su texto. En 9.5, Playwright solo exige «Pagado».
- Sale de: SP2.

**C16. Major. La regla del botón de consulta choca con el spec vigente.**
- Documento y líneas: `SCP` delta línea 63, spec vigente `shop-product-inquiry:19-25` y `T:316`.
- Corrección: un `MODIFIED` de «The inquiry button…» que copie sus 5 escenarios y elija qué pasa sin talla: la consulta deshabilitada o oculta. Unificar «cuando» y «cuándo».
- Sale de: SP3 y SP13.

**C17. Major. El design baja al detalle de implementación y su estructura confunde.**
- Documento y líneas: `D:3-24`, `D:150-225`, `D:241-286`, `D:313-325`.
- Qué falla: firmas, SQL, notas de las pruebas de Astro y el inventario del código ocupan el design. Las tablas y el recorrido son `###` como las decisiones. Hay falsos encabezados en negrita. Falta un planteamiento propio del problema.
- Corrección:
  - un `## Context` corto con el problema;
  - `### Términos` y `### Estado verificado del código` separados;
  - el recorrido subido a `## Arquitectura propuesta`, antes de las decisiones;
  - las tablas como anexos `##`;
  - `####` en lugar de negritas;
  - «Diferencias con el roadmap» junto a los objetivos, más una sección de preguntas abiertas;
  - el detalle fino de implementación pasado a `tasks.md`.
- Sale de: Z2, CR10, CR11, CR26 y CR29.

**C18. Major. Varias decisiones no tienen alternativa descartada.**
- Documento y líneas: D2, D5, D6, D9, D10 (salvo el proxy), D11 y D12.
- Corrección: dar a cada una «Por qué» y «Alternativa descartada», como D1 y D3.
- Sale de: CR9.

**C19. Major. El dueño no puede leer el design, y los términos cambian de sentido.**
- Documento y líneas: `D:7`, `D:9-24`, `D:101`, `D:112`, `D:118`, `D:144`, `D:219`, `D:315`, y las rutas de `D:9-21` y `D:267`.
- Corrección:
  - un resumen inicial de 6 a 8 líneas sin código;
  - explicar la jerga;
  - «recorrido de venta» para la secuencia de pasos y «línea del pedido» para cada producto;
  - «URL», «IP» y «dirección de entrega» en lugar de «dirección»;
  - «pares» en el texto y `units` solo como nombre del campo;
  - una sola base para las rutas;
  - «pedido web» y «pedido del personal» como nombres fijos.
- Sale de: CR12, CR13, CR14, CR15, CR18 y CR39.

**C20. Major. Falta una tabla del resultado de confirmar y de sus códigos HTTP.**
- Documento y líneas: `D:99-105` y `D:209`.
- Corrección: una tabla que diga, para cada código HTTP y estado, qué pasa con la cookie, el carrito y a dónde se redirige. Usar el mapeo de `createStatusCode`: 201 nuevo, 200 repetido, 202 en tránsito.
- Sale de: CO3 y CO7.

**C21. Major. Los nueve motivos de atención no se listan.**
- Documento y líneas: `D:231` y `T:353`.
- Corrección: listarlos con su texto o apuntar a `ATTENTION_REASONS` (`order-values.ts:35-45`) y al spec que los define.
- Sale de: CO4 e IR33.

**C22. Major. El design no se puede leer sin los specs.**
- Documento y líneas: `D:5`, `D:101`, y `T:5` y siguientes.
- Corrección: copiar en el design las claves permitidas de la vista pública, con un ejemplo JSON. En las tareas, una frase o un enlace por cada escenario crítico.
- Sale de: CO1.

**C23. Major. Un pedido con el pago anotado puede vencer, y no hay proceso para el pago que se cobró sin stock.**
- Documento y líneas: `D:232` y `D:298-299`.
- Qué falla: contradice la regla del dueño. Además, «pagado» se usa para un pago anotado, y el design no nombra `paid-order-hold`.
- Corrección: ver la sección 5. Mientras tanto:
  - escribirlo como una excepción explícita a la regla del dueño;
  - nombrar `paid-order-hold` (`R:117`);
  - dar un procedimiento y un aviso destacado para los pedidos `EXPIRED` con pago anotado.
- Sale de: Z1, CR4, CR17 e IZ4.

**C24. Major. La búsqueda por posición sobra.**
- Documento y líneas: `D:154` y `D:181`.
- Corrección: quitar `kind: 'position'`. La propuesta la incluye (`P:13`), así que la decisión es del dueño: ver la sección 5.
- Sale de: Z3.

**C25. Major. Hay dos puertos de lectura casi sobre las mismas tablas.**
- Documento y líneas: `D:121-189`.
- Corrección: un solo puerto con `list` y `describe`, o que `list` traiga ya las líneas descritas. Si se mantienen los dos, justificarlo.
- Sale de: Z4.

**C26. Major. La maquinaria para la IP y el origen detrás del proxy es cara.**
- Documento y líneas: `D:116-118` y `D:221-223`.
- Qué falla: `check:proxy` y sus ayudas cuestan mucho para lo que prueban.
- Corrección: mantener `allowedDomains`, y recortar `check:proxy` o reemplazarlo por la comprobación del paso 5 del Migration Plan. Ojo: `customer-accounts` usa `check:proxy`, `testLocals` y `setCookies`; ver la sección 5.
- Sale de: Z5.

**C27. Major. La cookie `ultimo_pedido` no la pidió el dueño.**
- Documento y líneas: `D:209`, `SC:77`, `T:288` y `T:296`.
- Corrección: quitarla o justificarla. `customer-accounts` la usa para reclamar el último pedido; ver la sección 5.
- Sale de: Z6 e IZ6.

**C28. Major. Resolver por SKU agrega un paso entero; exponer `variantId` sería más simple.**
- Documento y líneas: `D:18` y `D:63-97`.
- Corrección: exponer `variantId` en el catálogo público, lo que cambia sus specs, o mantener el SKU y justificarlo. Es una decisión: ver la sección 5.
- Sale de: Z7.

**C29. Major. El ROADMAP no refleja este change ni `customer-accounts`, ni registra la reunión.**
- Documento y líneas: `R:18`, `R:37`, `R:86-88`, `R:98`, `R:112`, `R:138`, `R:264-265`, `R:331`, `R:364`, `D:321-325` y `T:403-407`.
- Corrección: decidir si el ROADMAP se pone al día antes de aplicar o en la tarea 10.4, que ya existe. Anotar el resultado de la reunión del 2026-12-06. Ver la sección 5.
- Sale de: IZ1 e IZ2.

**C30. Major. `customer-accounts` va a heredar riesgos abiertos.**
- Documento y líneas: `D:313-319`.
- Corrección: cerrar aquí C5, C8 y C11, o listarlos como pendientes heredados.
- Sale de: IZ3.

**C31. Major. La tarea 8.2 es demasiado grande.**
- Documento y líneas: `T:279-284`.
- Corrección: partirla en 8.2a (IP de la clienta y `locals`) y 8.2b (carrito en la navegación). Pedir un `grep` de las pruebas que pintan páginas. Escribir la expresión de `readCart` y la forma en singular, «Carrito, 1 par».
- Sale de: IR4.

**C32. Major. La tarea 5.4 es demasiado grande y tiene huecos.**
- Documento y líneas: `T:211-216`.
- Corrección: partirla en 5.4a, 5.4b y 5.4c. Fijar el cuerpo de la petición, `deliveryMode` y el campo `ref`, y dar el escenario del 400.
- Sale de: IR5.

**C33. Major. La tarea 8.4 es demasiado grande y usa conceptos sin definir.**
- Documento y líneas: `T:288` y `T:293-298`.
- Corrección: partirla. Nombrar `carrito_aviso`, definir `ultimo_pedido`, aclarar que la normalización es del teléfono (`toE164Bo`) y remitir los errores a `SK`.
- Sale de: IR6.

**C34. Major. La tarea 8.8 no lista la prueba de `robots.txt` ni tiene «Hace».**
- Documento y líneas: `T:321-325`.
- Corrección: escribir el texto del pie y los `Disallow` en `buildRobots`. Probarlos en `sitemap.test.ts` o sumar `discovery.test.ts` a los archivos.
- Sale de: IR7.

**C35. Major. En 2.2 no se puede probar la fábrica del módulo.**
- Documento y líneas: `T:65-70`.
- Corrección: exportar `throttlerOptions(config)` y probarla, y copiar las pruebas que ya existen del guard.
- Sale de: IR8.

**C36. Major. La firma de `seed` del fake choca entre 3.5 y D8.**
- Documento y líneas: `T:108-113` y `D:182`.
- Corrección: dejar una sola firma en los dos documentos.
- Sale de: IR9.

**C37. Major. La tarea 3.6 no dice cómo busca el fake.**
- Documento y líneas: `T:115-119` y `T:130`.
- Corrección: copiar las reglas de búsqueda o citar «D8, Búsqueda». Decir que `seedDeskOrder` lo crea la tarea 3.7. Nombrar las cuatro formas de búsqueda.
- Sale de: IR10.

**C38. Major. A la tarea 9.5 le faltan datos para correr.**
- Documento y líneas: `T:372-376`.
- Corrección: dar `http://localhost:10018`, cómo se lee el SKU del producto creado y cómo se levanta el entorno de flujos.
- Sale de: IR11.

**C39. Major. La tarea 9.1 deja piezas fuera y no define los permisos.**
- Documento y líneas: `T:344-349`.
- Corrección: mover también `ALLOWED` e `isSettings`. Dar la tabla de rol por permiso y decir qué es `readOnly`.
- Sale de: IR12.

**C40. Major. La tarea 1.3 cita un helper que el ejemplo no usa.**
- Documento y líneas: `T:38`.
- Corrección: nombrar `newDataSource`, `undoUntil` y `restoreMigrations`, usar `db.undoLastMigration()` una vez y exigir `restoreMigrations` en `afterAll`.
- Sale de: IR13.

**C41. Major. Las tareas remiten firmas y nombres al design sin escribirlos.**
- Documento y líneas: `T:81-84`, `T:88-89`, `T:103-104`, `T:153-154`, `T:191`, `T:199`, `T:256-259`.
- Corrección: copiar en cada tarea la firma, el tipo o la lista que necesita, o citar la sección exacta. En 7.2, fijar la zona horaria (`America/La_Paz`) y decir que `formatBs` ya existe.
- Sale de: IR14.

**C42. Major. Los criterios de las tareas 8.10 y 9.6 no se pueden comprobar.**
- Documento y líneas: `T:337-340` y `T:378-381`.
- Corrección: nombrar la herramienta y el criterio medible, o decir que esas comprobaciones las hace el dueño.
- Sale de: IR15.

**C43. Major. La tarea 9.4 no dice qué pasa a los 30 s ni qué dice el 409.**
- Documento y líneas: `T:367`.
- Corrección: copiar el texto de los 30 s que da D11 y remitir el 409 a un escenario de `AO`. El panel vuelve a leer el pedido tras el 409 (ver C66).
- Sale de: IR16.

**C44. Major. La tarea 10.2 no da el texto de las notas.**
- Documento y líneas: `T:393-394`.
- Corrección: dar el texto literal, o decir que se redacta a partir de D12.
- Sale de: IR17.

**C45. Major. «De 72 px a 360 px» es ambiguo.**
- Documento y líneas: `D:215`.
- Corrección: «cada pestaña mide 72 px de ancho en una pantalla de 360 px».
- Sale de: CR16 y CO12.

### Nit

| Ítem | Documento y líneas | Qué falla y corrección | Sale de |
| --- | --- | --- | --- |
| C46 | `D:47-53`, `D:296`, `OC:10`, `OC:33` | Los códigos de tres letras son especulativos y no están en el spec. Limitar a dos letras con un error de dominio, o decir en `OC` qué pasa después de `ZZ-9999`. | Z8, SP19 |
| C47 | `D:108-112` | Un caso de uso solo para devolver tres números. Usar un controlador directo, o ponerlos en la ruta de ajustes que ya existe. | Z9 |
| C48 | `D:229-230` | Se refactoriza el proxy del panel solo para poder probarlo, y `orders:read` no restringe nada. Probar `allowed` donde está y usar solo `orders:write`. | Z10 |
| C49 | `D:59` | `PAIR_CAPPED_SOURCES` e `isPairCapped` para una sola condición. Basta la condición o una constante. | Z11 |
| C50 | `D:101`, `D:193` | La foto tiene dos formas distintas. Usar una sola, o aceptar la diferencia de forma explícita. | Z12 |
| C51 | `D:211` | El sondeo en vivo de la página de la clienta no lo pidió el dueño. Ya existe «Actualizar estado». | Z14 |
| C52 | `D:185-187`, `D:233`, `AO:102`, `P:16`, `R:153` | Despacho: alcance, contacto y «Abrir chat» frente a «sin acciones». Ver la sección 5. | Z15, IZ5, CR23, SP17 |
| C53 | `D:118`, `D:290`, `D:305-309` | Falta decir que la API no tiene dominio público y que `TRUST_PROXY` es estrecho. El paso 5 del Migration Plan debería ser criterio de aceptación. | CR20, CR25 |
| C54 | `D:199`, `D:209` | La cookie `carrito` no declara `httpOnly`, `sameSite` ni `Secure`. | CR22 |
| C55 | `D:181` | «Esperando pago» ordena del más nuevo al más viejo, y los que vencen primero quedan al final. | CR24 |
| C56 | `D:288-301`, `SK:67-69`, `SK:101-103` | Faltan riesgos: escalabilidad, enumeración del enlace, el 409 que delata teléfonos y el pago tardío que vuelve a mostrar «Pagar». | CR27, SP16 |
| C57 | `D:119`, `D:237`, `D:291`, `D:318` | La regla del límite sin cuenta se repite con fórmulas distintas, y la decisión del dueño no cita su fuente. | CR28, CR36 |
| C58 | `D:3-303` | Los encabezados mezclan inglés y español. | CR30 |
| C59 | `D:259` | `toPublicOrderResponse` aparece en la tabla y en ninguna decisión. | CR31 |
| C60 | `D:22`, `D:189`, `D:223`, `D:296-297` | Hay afirmaciones sin evidencia: la cifra de ventas, «instantáneo», «comprobado ejecutándolo» y el 403 sin `Sec-Fetch-Site`, que es impreciso. | CR32, CC6, CC8 |
| C61 | `D:29` | El objetivo del bot promete más de lo que el change entrega. | CR33 |
| C62 | `D:11`, `D:13`, `D:85`, `D:94`, `D:101-103`, `D:154`, `D:193`, `D:199`, `D:209`, `D:221`, `D:232`, `D:284`, `D:294` | Redacción menor: el `…` de la línea 11, falta `lineNo`, nombres sin ubicar, el valor del tope, la frase del 409, quién actúa tras el pago tardío, «30 minutos por defecto», referencias vagas, «Sin N+1» y «0 da una posición imposible». | CO8, CO9, CO10, CC7, CR34, CR35, CR37, CR38, CR40 |
| C63 | `D:229`, `D:232` | El icono `receipt` y `ConfirmDialog` no existen todavía. El design no lo dice; las tareas 9.1 y 9.4 sí los crean. | CC4, CC5 |
| C64 | `T:309`, `D:211` | La regla de parada del sondeo es ambigua y no dice qué pasa con `CONFIRMING`. | CO11, IR32 |
| C65 | `DS:10`, `DS:93`, `DS:103-104`, `OC:48` | `awaiting` vale «si no llega ninguno y no hay `q`». Nombrar el sobre de la lista y `contact`, y sumar `number` a la fila. | SP4, SP11 |
| C66 | `AO:10`, `AO:31-36`, `AO:60-62`, `AO:83-88` | Nombrar los parámetros `grupo` y `q`, y decir qué pestaña queda activa al buscar. Tras un 409, volver a leer el pedido. Dar una regla para el nombre en «Abrir chat». | SP5, SP9, SP18 |
| C67 | `SK:64-65`, `SK:87`, `SK:97-102`, `SK:129-133`, `D:205` | «Una línea por línea del pedido». Un 422 o 5xx genérico. Texto neutro para `REJECTED`. `hourCycle: 'h23'` en `holdUntil`. | SP6, SP10, SP15, SP20 |
| C68 | `WC:12-22`, `WC:124-126`, `SK:60-62` | Decir «con la cola y el despachador encendidos» y «de teléfonos distintos». | SP7, SP8 |
| C69 | `SPI:8-10`, `SCP:49-58` | «What is stored» se limita a lo que se mide. Qué dice la explicación si no hay reglas de compra. | SP12, SP21 |
| C70 | `SC:79-88`, D10 | D10 no dice que `/carrito` lleva `noindex` y `no-store`. | SP14 |
| C71 | `SC:95`, `SCP:42-47`, `T:327-340`, `D:22` | Medidas que solo se revisan a mano. `check:proxy` no comprueba que la cookie del carrito no cambie. SP23 decía que Astro no se pudo verificar porque `apps/shop/node_modules` faltaba; sí está instalado, y lo comprobé en `node.js:61,107` (ver C5), así que esa parte ya no queda pendiente. | SP22, SP23 |
| C72 | `T:29`, `T:83`, `T:95`, `T:141-178`, `T:256-305`, `T:273`, `T:327-334`, `T:353`, `T:400`, `T:8`, `T:410-411` | Detalles técnicos de las tareas: `as const`, el SKU en `skuCases`, las columnas de `media_assets`, Verifica sin comando, `formatBs` con centavos, el import del `.mjs`, `dist` ausente, `photoUrl`, 10.3, el cierre de las tareas de documentación y `git status` con `review/`. | IR18-IR27 |
| C73 | `T:8`, `T:11`, `T:13`, `T:177`, `T:183`, `T:200`, `T:214`, `T:237`, `T:316`, `T:373`, `T:405`, `T:416` | Redacción de las tareas: «cierre» con tres sentidos, las reglas generales, `contact`, nombres de prueba que parecen escenarios, `STOCK_QUEUE_WORKER` y `EVENT_DISPATCHER` sin explicar (`T:214`), líneas vagas de 10.4 y el tope 2 frente al 3. | CO13, IR28-IR31, IR34, IR35 |

## 5. Para el dueño

Estos hallazgos piden cambiar una regla o una decisión del dueño. Van como preguntas.

1. **Pedido pagado que vence (C23).** Su regla dice que un pedido pagado no vence y que su par no se vuelve a vender. El plan deja, hasta `paid-order-hold`, un hueco: un pago anotado puede terminar en `EXPIRED`, y una clienta puede pagar sin que quede stock. ¿Acepta el hueco por escrito hasta ese change, o quiere en este change una medida mínima, como alargar la reserva al tomar el pedido (pieza de `admin-orders-crm`)?
2. **Límite por IP y abuso sin cuenta (C5, C6 y C8).** Usted decidió 20 pedidos cada 10 minutos por IP, solo para quien compra sin cuenta. Los revisores muestran tres huecos:
   - la IP se puede falsificar;
   - si falla la lectura de la IP, una sola cuenta frena toda la tienda;
   - cualquiera puede ocupar el cupo de un teléfono ajeno.

   ¿Quiere sumar un tope global de pares `WEB` apartados sin pago? ¿Prefiere que, si falla la IP, el pedido se rechace con un mensaje claro en lugar de compartir el cupo?
3. **Cookie `ultimo_pedido` (C27).** Los revisores proponen quitarla de este change porque usted no la pidió. `customer-accounts` la usa para reclamar el último pedido del navegador. ¿Se queda en este change, o pasa a `customer-accounts`?
4. **`check:proxy` y sus ayudas (C26).** Proponen reemplazarlo por una comprobación manual al desplegar. `customer-accounts` también usa `check:proxy`, `testLocals` y `setCookies`. ¿Se mantiene la prueba automática?
5. **Búsqueda por posición (C24).** La propuesta incluye buscar por «posición en la serie» (`P:13`), es decir, escribir `12` y encontrar `A-0012`, `B-0012`, etc. Un revisor propone quitarla porque `a12` ya funciona. ¿La quiere?
6. **Catálogo con id de variante (C28).** ¿Acepta que el catálogo público muestre el id de cada variante, para no tener que resolver por SKU? Cambia los specs del catálogo.
7. **Despacho (C52).** ¿Despacho necesita ver el teléfono y el botón «Abrir chat»? La propuesta dice «sin acciones» (`P:16`).
8. **Texto del pie y conservación de datos (C11).** ¿Fija un plazo para borrar el nombre y el teléfono de quien nunca pagó? Si no, el pie tiene que decir menos que «solo se usan para tu pedido».
9. **ROADMAP y reunión (C29).** ¿Qué se decidió en la reunión del 2026-12-06? ¿El ROADMAP se pone al día antes de construir, o en la tarea 10.4 como está previsto?

## 6. Hallazgos descartados

| Hallazgo | Razón | Evidencia |
| --- | --- | --- |
| CR21 (Minor): una repetición por clave podría devolver un pedido `STAFF` o `AGENT` como pedido web | Falso. La huella de idempotencia incluye el origen: un pedido web con la misma clave que otro origen no coincide y no se repite. | `services/api/src/orders/application/support/order-request.ts:119` (`source: command.source` dentro de `requestHashOf`) y `place-order.use-case.ts:89` (`findByIdempotencyKey(key, requestHashOf(command))`) |
| CO6 (Major): no se dice quién sirve las fotos `/m/…` en la tienda | Falso como hueco. La tienda ya sirve `/m/` y el design cita esas URLs públicas como algo que ya existe. | `apps/shop/src/pages/m/` y `apps/shop/src/lib/media-proxy.ts`; `D:18` |
| CO14 (Nit): la regla de commits sin `Co-Authored-By` choca con las pautas del entorno | No es un defecto del plan. Es una regla del dueño del repositorio, y manda sobre la pauta del entorno. | `T:8` fija la regla dentro del plan. |

## 7. Matriz de trazabilidad

| Informe | Hallazgo | Ítem |
| --- | --- | --- |
| Z | Z1 pedido pagado que vence | C23 |
| Z | Z2 altura del documento | C17 |
| Z | Z3 búsqueda por posición | C24 |
| Z | Z4 dos puertos de lectura | C25 |
| Z | Z5 maquinaria del proxy | C26 |
| Z | Z6 cookie `ultimo_pedido` | C27 |
| Z | Z7 SKU frente a `variantId` | C28 |
| Z | Z8 códigos de tres letras | C46 |
| Z | Z9 caso de uso de reglas | C47 |
| Z | Z10 refactor del proxy y `orders:read` | C48 |
| Z | Z11 `isPairCapped` | C49 |
| Z | Z12 dos formas de foto | C50 |
| Z | Z13 traducción `variantId` → `sku` | C4 |
| Z | Z14 sondeo en vivo | C51 |
| Z | Z15 Despacho en lista y panel | C52 |
| CO | CO1 dependencia de los specs | C22 |
| CO | CO2 repetido frente a no disponible | C4 |
| CO | CO3 tabla de resultados de confirmar | C20 |
| CO | CO4 nueve motivos | C21 |
| CO | CO5 `localhost` en `allowedDomains` | C7 |
| CO | CO6 quién sirve `/m/` | descartado |
| CO | CO7 códigos de `POST /public/orders` | C20 |
| CO | CO8 `…` en la línea 11 | C62 |
| CO | CO9 nombres sin ubicar | C62 |
| CO | CO10 valor del tope | C62 |
| CO | CO11 parada del sondeo | C64 |
| CO | CO12 72 px / 360 px | C45 |
| CO | CO13 variables sin explicar | C73 |
| CO | CO14 regla de commits | descartado |
| CR | CR1 IP falsificable | C5 |
| CR | CR2 IP nula | C6 |
| CR | CR3 teléfono ajeno | C8 |
| CR | CR4 pago sin stock | C23 |
| CR | CR5 `GET` público sin límite | C9 |
| CR | CR6 enlace en registros | C10 |
| CR | CR7 ciclo de vida de los datos | C11 |
| CR | CR8 nombre como texto libre | C12 |
| CR | CR9 vista de conjunto y alternativas | C18 |
| CR | CR10 jerarquía de encabezados | C17 |
| CR | CR11 Context mezclado | C17 |
| CR | CR12 legibilidad para el dueño | C19 |
| CR | CR13 «línea» | C19 |
| CR | CR14 «dirección» | C19 |
| CR | CR15 pares y unidades | C19 |
| CR | CR16 72 px / 360 px | C45 |
| CR | CR17 «pagado» que vence | C23 |
| CR | CR18 tres bases de rutas | C19 |
| CR | CR19 `localhost` | C7 |
| CR | CR20 API sin dominio público | C53 |
| CR | CR21 repetición sin origen | descartado |
| CR | CR22 cookies | C54 |
| CR | CR23 Despacho recibe el contacto | C52 |
| CR | CR24 orden de «Esperando pago» | C55 |
| CR | CR25 despliegue por etapas | C53 |
| CR | CR26 falsos encabezados | C17 |
| CR | CR27 riesgos parciales | C56 |
| CR | CR28 duplicaciones | C57 |
| CR | CR29 orden de las secciones finales | C17 |
| CR | CR30 idioma de los encabezados | C58 |
| CR | CR31 `toPublicOrderResponse` | C59 |
| CR | CR32 afirmaciones sin evidencia | C60 |
| CR | CR33 el bot sobrepromete | C61 |
| CR | CR34 frase del 409 | C62 |
| CR | CR35 quién actúa tras el pago tardío | C62 |
| CR | CR36 «cupo propio» | C57 |
| CR | CR37 30 minutos fijos | C62 |
| CR | CR38 referencias vagas | C62 |
| CR | CR39 nombres cambiantes | C19 |
| CR | CR40 menores de forma | C62 |
| IZ | IZ1 ROADMAP desactualizado | C29 |
| IZ | IZ2 calendario y reunión | C29 |
| IZ | IZ3 pendientes heredados | C30 |
| IZ | IZ4 `paid-order-hold` | C23 |
| IZ | IZ5 Despacho y paso 7 | C52 |
| IZ | IZ6 `ultimo_pedido` y orden de los planes | C27 |
| CC | CC1 `visibilitychange` | C14 |
| CC | CC2 repetido frente a no disponible | C4 |
| CC | CC3 lista de archivos incompleta | C13 |
| CC | CC4 icono `receipt` | C63 |
| CC | CC5 `ConfirmDialog` | C63 |
| CC | CC6 403 sin `Sec-Fetch-Site` | C60 |
| CC | CC7 `lineNo` | C62 |
| CC | CC8 «comprobado ejecutándolo» | C60 |
| SP | SP1 Despacho con `awaiting` | C1 |
| SP | SP2 «Confirm a reserved order» | C15 |
| SP | SP3 botón de consulta | C16 |
| SP | SP4 `DS:10` frente a `DS:93` | C65 |
| SP | SP5 parámetros y pestaña activa | C66 |
| SP | SP6 «una línea por par» | C67 |
| SP | SP7 201 sin cola encendida | C68 |
| SP | SP8 7 pedidos de un teléfono | C68 |
| SP | SP9 nombre en «Abrir chat» | C66 |
| SP | SP10 errores al confirmar | C67 |
| SP | SP11 sobre de la lista y `number` | C65 |
| SP | SP12 «What is stored» | C69 |
| SP | SP13 «cuando» / «cuándo» | C16 |
| SP | SP14 `noindex` de `/carrito` en D10 | C70 |
| SP | SP15 `holdUntil` de 12 horas | C67 |
| SP | SP16 riesgos del 409 y del pago tardío | C56 |
| SP | SP17 Despacho y «Abrir chat» | C52 |
| SP | SP18 el panel tras un 409 | C66 |
| SP | SP19 códigos después de `ZZ-9999` | C46 |
| SP | SP20 `REJECTED` como «sin stock» | C67 |
| SP | SP21 explicación sin reglas | C69 |
| SP | SP22 escenarios sin prueba automática | C71 |
| SP | SP23 Astro sin verificar | C71 |
| IR | IR1 lint de los `.mjs` | C2 |
| IR | IR2 `createStatusCode` | C3 |
| IR | IR3 archivos no listados | C13 |
| IR | IR4 8.2 grande | C31 |
| IR | IR5 5.4 grande | C32 |
| IR | IR6 8.4 grande | C33 |
| IR | IR7 8.8 y `robots.txt` | C34 |
| IR | IR8 fábrica de 2.2 | C35 |
| IR | IR9 `seed` de 3.5 frente a D8 | C36 |
| IR | IR10 búsqueda del fake en 3.6 | C37 |
| IR | IR11 datos de 9.5 | C38 |
| IR | IR12 9.1 `allowed` y permisos | C39 |
| IR | IR13 helper de 1.3 | C40 |
| IR | IR14 firmas remitidas al design | C41 |
| IR | IR15 criterios de 8.10 y 9.6 | C42 |
| IR | IR16 9.4 a los 30 s y 409 | C43 |
| IR | IR17 notas de 10.2 | C44 |
| IR | IR18 `as const` | C72 |
| IR | IR19 import del `.mjs` | C72 |
| IR | IR20 `dist` ausente | C72 |
| IR | IR21 10.3 | C72 |
| IR | IR22 cierre de documentación y `git status` | C72 |
| IR | IR23 columnas de `media_assets` | C72 |
| IR | IR24 SKU en `skuCases` | C72 |
| IR | IR25 Verifica sin comando | C72 |
| IR | IR26 `formatBs` con centavos | C72 |
| IR | IR27 `photoUrl` | C72 |
| IR | IR28 «cierre» con tres sentidos | C73 |
| IR | IR29 redacción de las reglas generales | C73 |
| IR | IR30 `contact` | C73 |
| IR | IR31 nombres de prueba | C73 |
| IR | IR32 parada del sondeo de 8.6 | C64 |
| IR | IR33 nueve motivos | C21 |
| IR | IR34 líneas vagas de 10.4 | C73 |
| IR | IR35 tope 2 frente a 3 | C73 |
