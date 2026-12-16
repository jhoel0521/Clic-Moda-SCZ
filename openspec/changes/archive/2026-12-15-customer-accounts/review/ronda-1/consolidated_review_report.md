# Informe consolidado: revisión EGM, ronda 1, de `customer-accounts`

Fecha: 2026-12-08. Carpeta: `openspec/changes/customer-accounts/review/ronda-1/`.

## Abreviaturas

- `D:n`: línea n de `openspec/changes/customer-accounts/design.md`.
- `T:n`: línea n de `openspec/changes/customer-accounts/tasks.md`. `T x.y`: la tarea x.y.
- `P:n`: línea n de `openspec/changes/customer-accounts/proposal.md`.
- `S:<capacidad>:n`: línea n de `openspec/changes/customer-accounts/specs/<capacidad>/spec.md`.
- `WOF-D:n`, `WOF-T:n`, `WOF-S:<capacidad>:n`: lo mismo en `openspec/changes/web-order-flow/`.
- `R:n`: línea n de `openspec/ROADMAP.md`.
- Informes: `ZO5` = `zoom_out_report.md`, `CO6` = `comprehension_report.md`, `CR7` = `critic_report.md`, `IZ8` = `intermediate_zoom_out_report.md`, `IR9` = `implementation_readiness_report.md`, `CC` = `code_claims_report.md`, `SP` = `specs_consistency_report.md`.

## 1. Resumen para quien decide

**`design.md`: listo tras correcciones.** La idea de fondo se sostiene y ningún revisor la tumbó: un contexto `accounts` aparte del personal, la configuración del paquete en un módulo de composición, la marca `@CustomerRoute` con la e2e que recorre todas las rutas, el número sin verificar que no trae pedidos ajenos y la reutilización del paquete para sesiones, hash y Google. De 56 afirmaciones sobre el código y el paquete, 52 son ciertas. Pero el design tiene huecos que hay que cerrar antes de construir:
- el plan de abuso no cierra: con cuentas gratis, una IP puede hacer hasta 200 pedidos cada 10 minutos, y la entrada solo cuenta por número;
- no hay regla de privacidad ni de borrado antes de abrir el registro;
- no se dice qué pasa si falla el enlace del pedido a la cuenta;
- faltan la respuesta del regreso de Google, la salida del enlace de contraseña y la tabla de errores;
- dos huecos de datos (`PublishedProduct` sin `id` y la vista pública sin `lineNo`, `sku` y `totalCents`);
- trae funciones que el dueño no pidió: conectar Google, crear contraseña en una cuenta de Google y el `PATCH` del teléfono después del pedido.

**Specs: listos tras correcciones.** Los cuatro `MODIFIED` copian entero el requisito anterior y no hay contradicciones de números ni de rutas con el design. Faltan reglas que el design sí trae o necesita:
- origen de los formularios de cuenta;
- IP de la clienta;
- cambio de la cookie al rotar la sesión;
- regla de `volver` que deja pasar `/%09/…`;
- reglas de juntar carritos que chocan con «agregar»;
- un despublicado que ocupa la lista sin poder quitarse;
- definición de «ruta del personal».

Además, unos 40 escenarios de borde.

**`tasks.md`: no listo.** Tres tareas no se pueden ejecutar tal como están:
- 1.3 pide modificar una entidad ORM de `orders` que no existe;
- 6.1 pide ampliar un fake y un contrato del lector del catálogo que no existen;
- ninguna tarea amplía el `stubApi` de la tienda para las rutas de cuenta, y las pruebas de 10.2 a 10.9 dependen de él.

Hay 13 Major más de ejecución: dependencias sin declarar, archivos sin nombre, condicionales y una prueba que no puede fallar.

**Conteo de ítems consolidados:** 3 Blocker, 51 Major, 35 Nit (89 en total). Hay 9 preguntas para el dueño en la sección 5.

**¿Se puede empezar a construir después de corregir los Blocker y los Major?** Sí, siempre que antes el dueño responda las preguntas de la sección 5: varias correcciones dependen de lo que él decida.

## 2. Estado de los revisores

| Pasada | Revisor | Estado | Lo que no leyó |
| --- | --- | --- | --- |
| Etapa 5 | `egm-zoom-out` | completed | `config.yaml`, `ROADMAP.md`, `AGENTS.md`, `ARCHITECTURE.md`, specs, `.ux/`, `test/`, tienda, panel, `web-order-flow`; `tasks.md` solo por búsqueda |
| Etapa 5 | `egm-inventive-catalyst` | completed | `tasks.md`, specs, roadmap, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, todo el código, `web-order-flow`, el paquete |
| Etapa 6 | `egm-comprehension` | completed | Nada fuera de `design.md` y `tasks.md`, por encargo |
| Etapa 7 | `egm-design` | completed | `tasks.md`, specs, roadmap, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, código, `web-order-flow`, el paquete |
| Etapa 7 | `egm-structural` | completed | Todo el contexto: solo leyó `design.md`, el estándar y su persona |
| Etapa 7 | `egm-style` | completed | Specs, roadmap, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, código, `web-order-flow`, el paquete; `tasks.md` hasta la línea 439 |
| Etapa 8 | `egm-zoom-out` | completed | `contexto_revisores.md`, `tasks.md`, specs, `.ux/`, código, el paquete; `web-order-flow` solo por búsqueda |
| Etapa 9 | `egm-implementation-readiness` | completed | `contexto_revisores.md`, `proposal.md`, specs, roadmap, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`; no comprobó que los escenarios citados existan |
| Etapa 9 | `egm-codebase-details` | completed | `design.md` (solo búsquedas), `proposal.md`, specs, roadmap, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/standard`, design y specs de `web-order-flow` |
| Etapa 9 | `egm-style` | completed | Contexto, `proposal.md`, specs, roadmap, `.ux/`, código, `web-order-flow`, el paquete |
| Extra, código | `egm-codebase-details` | completed | `contexto_revisores.md`, `config.yaml`, `AGENTS.md`, `ARCHITECTURE.md`, `proposal.md`, `tasks.md`, specs, `.ux/`, parte del código |
| Extra, specs | `egm-design` | completed | `tasks.md`, roadmap, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, código de la API y del panel, el paquete, otros deltas de `web-order-flow` |
| Extra, specs | `egm-structural` | completed | `tasks.md`, roadmap, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, código de la API y del panel, el paquete |

Los 13 revisores terminaron. Ninguno tuvo que repetirse. Varios no leyeron todo el contexto que se les pasó; lo cubren las pasadas que sí lo leyeron (`CC` y `IR9` contra el código, `SP` contra los specs) y la verificación de la sección 3.

## 3. Verificación de los Blocker y los Major

| Ítem | Estado | Evidencia |
| --- | --- | --- |
| C1 | verificado | `services/api/src/orders/infrastructure/persistence/` solo tiene `order.rows.ts`, `sql-catalog-pricing.ts`, `typeorm-carts.repository.ts` y `typeorm-orders.repository.ts`; ningún `@Entity(` en `src/orders`. `T:58` pide «la entidad ORM de `orders`». |
| C2 | verificado | `services/api/src/catalog/testing/` tiene contratos de categorías, productos y variantes, ninguno de `PublicCatalogReader`; la búsqueda de `PublicCatalogReader` en `src/catalog/testing` y `test/catalog` no da nada. `T:291` y `T:297-298`. |
| C3 | verificado | `apps/shop/src/test/api-stub.ts:36-42` responde solo a `/store-settings` y `/public/catalog*`, el resto da 404. `WOF-T:264` lo amplía para reglas y pedidos; ninguna tarea de este plan lo amplía (búsqueda de `api-stub` en `tasks.md`: 0). |
| C4 | verificado | `D:56`, `D:155-158`, `D:179`, `D:341`, `D:347`; el pedido del dueño en `contexto_revisores.md:30-31` es entrar con número y contraseña o con Google. |
| C5 | verificado | `D:360`. |
| C6 | verificado | `public-catalog.reader.port.ts:14-27`: `PublishedProduct` sin `id`. `D:260-265` no lo dice; `T:296` sí («`PublishedProduct` suma `id`»). |
| C7 | verificado | `D:60`, `D:191-215` (tabla, repositorio, contrato). Es una alternativa, no un defecto: ver sección 5. |
| C8 | verificado | `D:237-247`, `D:289-298`: tres throttlers y nueve variables nuevas. |
| C9 | verificado | `D:221-223` cubre el `false` de `link`, no una excepción; `T:433` prueba el error del delegado, no el de `link`. |
| C10 | verificado | SQL en `D:205`, `D:222`; texto en `D:382`; cabeceras en `D:371-374`. |
| C11 | verificado | `D:242-243` (20 registros por IP, 10 pedidos por cuenta); `D:431-435` no hace la cuenta. |
| C12 | verificado | `D:241`: por número, y por IP solo sin número; `D:447` habla de «intentos fallidos». |
| C13 | verificado | `D:472` (pregunta abierta), `D:454-462` sin condición; `D:58-60` sin limpieza. |
| C14 | verificado | `D:155` cambia el teléfono sin `currentPassword`; `D:197` emite contra `accountId`; `D:204-208` no compara el teléfono. |
| C15 | verificado | `D:156` (sin contraseña exige solo teléfono); la tabla `D:239-243` no limita `PUT password`. |
| C16 | verificado en parte | `D:251` y `D:312` no dicen de dónde sale la IP, pero `web-order-flow` la define: `WOF-D:15` (`TRUST_PROXY`), `WOF-D:202-203` (`clientIp`) y `WOF-D:292-293` (la IP falsificada es un riesgo aceptado). Falta citarlo, más el requisito en specs (`S:shop-account-pages:133-142`). |
| C17 | verificado | `D:306`: la regla solo mira `//` y `/\` al inicio. |
| C18 | verificado en parte | `D:341` nombra `checkOrigin` solo para conectar Google. Pero `checkOrigin` de Astro está activo en toda la tienda (`WOF-D:22`, `WOF-D:221`), así que los formularios de cuenta sí estarían protegidos. Falta: escribir la regla para los `POST` de cuenta (`WOF-S:shop-checkout:134-135` lista solo agregar, cambiar, quitar y confirmar) y una prueba. |
| C19 | verificado | `D:146` (422 «Ese número ya tiene cuenta») frente a `D:153`; no está en Riesgos. |
| C20 | verificado | `D:357` solo cubre el 401; nada sobre `AccountUnavailableError` en las páginas ni sobre dos dispositivos. |
| C21 | verificado | `D:3-45` empieza en hechos del código y en la solución. |
| C22 | verificado | Solo `D:71`, `D:89`, `D:137`, `D:444`, `D:445` tienen alternativa descartada. |
| C23 | verificado | `D:59` (tope global de 100), `D:340` (`GET` que guarda la transacción). |
| C24 | verificado | `D:174`: «responden JSON `{ url }`» vale para las dos rutas; `D:344` usa «si venía de conectar» sin señal. |
| C25 | verificado | `D:103` usa `??`; `D:292` da «vacía» como valor por defecto; `oidc.client.js:105` lanza con emisor vacío (según `CC`). |
| C26 | verificado | `T:76-78`: `PasswordRequiresPhoneError` en el grupo de `NotFoundError`, `WishlistFullError` sin base. |
| C27 | verificado en parte | `T:8` da el nombre de cada spec por prefijo, pero no la ruta, y las tareas citan escenarios solo por título. |
| C28 | verificado en parte | `T:5` lista muchas piezas de `web-order-flow`; faltan `stubApi`, `checkOrigin`, `ultimo_pedido`, `order-status.ts`. `D:5` no enlaza el design de `web-order-flow`. |
| C29 | verificado | `D:209` (204 sin cookie) y `D:350` («`POST` usa el enlace») sin destino. |
| C30 | verificado | `authentication.storage.js:226` lanza solo si `refusesInMemory()`, que exige `NODE_ENV=production` (`:254-256`); `D:87` lo afirma sin esa condición. |
| C31 | verificado | `WOF-S:web-checkout:78` exige `lineNo`, `sku` y `totalCents`; `D:227` trae por línea solo `variantId`, `units`, `priceCents`, `status`. |
| C32 | verificado | `S:shop-cart:27` («con las reglas de agregar: … gana la cantidad mayor») y `:33-35` sin números; `D:315`. |
| C33 | verificado | `R:18` («Cuentas con Google… favoritos» fuera de alcance), `R:331` («se estaciona»); `web-order-flow` aparece 0 veces en `ROADMAP.md`; `T 12.3` es la penúltima tarea. |
| C34 | verificado | `S:shop-account-pages:86-95` no exige reemplazar la cookie; `D:157` rota la sesión. |
| C35 | verificado | `S:shop-checkout:33-35` («guarda este pedido») frente a `P:113` («Reclamar pedidos más viejos que el último del navegador: no hay botón»). |
| C36 | verificado | `S:customer-wishlist:10` (tope 100), `:29` (quitar un despublicado no cambia nada), `:43` (se queda guardado). |
| C37 | verificado | `S:customer-saved-cart:10` sin mínimo; `D:358` vacía los dos carritos al confirmar. |
| C38 | verificado | `S:staff-auth:9-15`: «cada ruta del personal» y «cada ruta de clienta» sin definir. |
| C39 | verificado | `S:shop-account-pages:134`: «solo si el navegador trae la cookie». |
| C40 | verificado | `S:shop-account-pages:108-109` pone «Quitar» en cada tarjeta; `openspec/specs/shop-catalog-pages/spec.md:152` («un solo objetivo táctil») y `:189`. |
| C41 | verificado | Según `SP`: `S:admin-customer-accounts:14` sin zona y `:29-33` sin escenarios. No revisé el archivo línea por línea. |
| C42 | verificado | `S:customer-wishlist:43` («del último guardado al primero», «sin una consulta por producto») sin escenario, según `SP`. |
| C43 | verificado | `T:137`. |
| C44 | verificado | `testing/index.d.ts` del paquete (según `IR9`); `T:184` no dice cómo correr los casos. |
| C45 | verificado | `T:265`: depende de 2.8, 3.1 y 3.2; `T:153` (2.8 depende de 2.1). |
| C46 | verificado en parte | `T:302`; que `toCard` y `resolvePhotos` vivan en `to-public.ts` lo dicen `CC` e `IR9`, que lo leyeron. |
| C47 | verificado | `T:348` (crea `customer-oidc.controller.ts`), `T:356` («créala en esta tarea», no está en «Archivos»); `D:165` pone esas rutas en `CustomerAuthController`. |
| C48 | verificado en parte | `T:388-392`: los grupos se definen por exclusión, así que «una ruta no cae en ninguno» no puede pasar. Falso en parte: la tarea no dice «401 para todas»; cita SA «Staff token on customer routes», que ya separa obligatorias y opcionales (`S:staff-auth:13-15`). Sigue faltando la regla para `:id`, `:slug` y el cuerpo. |
| C49 | verificado | `T:410` y `T:418` no siembran la cuenta; `D:63` crea `FK_orders_account`. |
| C50 | verificado | `T:424`, `T:438`, `T:448`. |
| C51 | verificado | `T:477`. |
| C52 | verificado | `T:34` frente a 10.2-10.9, que no corren `ux-check`. |
| C53 | verificado | `T:595-597`. |
| C54 | verificado | `package.json:51` define `secrets:scan`; `T:648` usa `pnpm secretlint`. |

## 4. Ítems consolidados

### Blocker

**C1. Blocker. `tasks.md` 1.3 (`T:58`).**
- Qué falla: pide modificar «la entidad ORM de `orders`», que no existe. `orders` usa SQL a mano (`order.rows.ts`, `typeorm-orders.repository.ts`). La regla de `T:35` obliga a parar.
- Corrección: quitar esa parte y dejar migración y dbml, o nombrar el archivo y el cambio exactos (por ejemplo `ORDER_COLUMNS` y `OrderRow`).
- Informes: IR9.

**C2. Blocker. `tasks.md` 6.1 (`T:290-299`).**
- Qué falla: el fake y el contrato de `PublicCatalogReader` no existen (solo `StubReader` dentro de `public-catalog.use-cases.spec.ts:40`). La lista de archivos es un `grep` y «la e2e del contrato del lector» no existe.
- Corrección: partir en dos tareas. La primera crea el fake, el contrato, su spec y la e2e del lector con rutas exactas, y pasa `StubReader` al fake. La segunda suma los dos métodos.
- Informes: IR9.

**C3. Blocker. `tasks.md` 10.2, 10.3, 10.6, 10.9 (`T:518`, `T:528`, `T:559`, `T:579`).**
- Qué falla: `stubApi` no responde a las rutas de cuenta y ninguna tarea lo amplía.
- Corrección: una tarea (o 9.2) amplía `apps/shop/src/test/api-stub.ts` con los campos de cuenta de `ApiWorld`, `Set-Cookie` y el registro de peticiones. 10.2 a 10.9 dependen de ella.
- Informes: IR9.

### Major: alcance y simplificación (`design.md`)

**C4. Major. `D:56`, `D:141-142`, `D:155-158`, `D:177-180`, `D:341`, `D:345`, `D:347`.**
- Qué falla: conectar Google a una cuenta con número y crear contraseña en una de Google no los pidió el dueño. Arrastran:
  - el flujo `link`, `LinkIdentityUseCase` y el 403;
  - el CHECK y el índice parcial;
  - `PasswordRequiresPhoneError`;
  - el borrado de identidades en D8;
  - varios ataques (C14, C15, C66).
- Corrección: pregunta al dueño (sección 5). Si no las quiere, una cuenta es «con contraseña» o «solo Google». Si las quiere, como tarea final aparte o change posterior.
- Informes: ZO5, IZ8.

**C5. Major. `D:359-360`.**
- Qué falla: el `PATCH /customer/me` con espera de 2 s después del pedido no lo pidió nadie y añade un camino de fallo a la compra.
- Corrección: quitarlo; el teléfono se edita en «Mis datos». Pregunta al dueño.
- Informes: ZO5, IZ8.

**C6. Major. `D:260-265`, `D:406`, `D:419` (D11).**
- Qué falla:
  - el design no dice que `PublishedProduct` gana `id`, y sin él `cards` no puede devolver un mapa por id (`public-catalog.reader.port.ts:14-27`);
  - además, suma dos casos de uso y dos métodos cuando `findBySlug` existe.
- Corrección: escribir en D11 que `PublishedProduct` suma `id` (cambio al contrato del lector); reutilizar `findBySlug` y dejar un solo método nuevo; quitar `FindPublishedProductIdUseCase` si sobra.
- Informes: ZO5, CC (H2), IZ8.

**C7. Major. `D:60`, `D:191-215`, `D:413` (D8).**
- Qué falla: tabla, repositorio, fake, contrato y carrera para un enlace de 60 minutos.
- Corrección: token sin estado con HMAC sobre `accountId`, vencimiento y `passwordHash`. Se pierde `created_by` en base de datos y hace falta un secreto nuevo. El revisor de la etapa 8 mantendría la tabla. Pregunta al dueño.
- Informes: ZO5, IZ8.

**C8. Major. `D:235-251`, `D:289-298` (D10, D13).**
- Qué falla: tres throttlers, dos guards y nueve variables. Nadie pidió ajustarlos sin desplegar.
- Corrección: un throttler de autenticación y la clave por cuenta con los valores de pedido que ya existen, o constantes fijas. Tiene que seguir cubriendo C11, C12 y C23.
- Informes: ZO5, IZ8.

**C9. Major. `D:221-224` (D9); `T 8.5`.**
- Qué falla: si `link` lanza después de crear el pedido, la clienta recibe 500 con el stock apartado, y nada lo reintenta.
- Corrección: elegir y escribir una de dos:
  - (a) atrapar, registrar sin datos personales y responder el pedido;
  - (b) dejar el 500 y decir que la repetición idempotente vuelve a enlazar.

  La otra opción del revisor es pasar `accountId` hasta la inserción. Prueba en 8.5.
- Informes: ZO5, CR7, IZ8.

**C10. Major. `D:35`, `D:196`, `D:205-210`, `D:222`, `D:260`, `D:326-334`, `D:360`, `D:371-374`, `D:382`.**
- Qué falla: SQL, tamaños, textos y cabeceras en el design; tres fuentes que se pueden contradecir.
- Corrección: dejar la decisión y su razón en el design y llevar el detalle a specs o tareas, con el cuidado de que el subagente no tenga que adivinar.
- Informes: ZO5, IZ8.

### Major: seguridad, abuso, datos personales y dinero (`design.md`)

**C11. Major. `D:243`, `D:431-435`.**
- Qué falla: con cuentas gratis y sin verificar, una IP llega a 200 pedidos cada 10 minutos; el tope por teléfono no frena porque el teléfono es libre. El riesgo es acaparar stock. No hay forma de suspender una cuenta.
- Corrección: escribir el techo real y elegir un freno: techo por IP más alto también para cuentas, tope de pares activos por cuenta, o antigüedad mínima. Opcional: `disabled_at`. Toca una regla del dueño (sección 5).
- Informes: CR7, IZ8.

**C12. Major. `D:141`, `D:148-153`, `D:241`, `D:447`.**
- Qué falla: la entrada solo cuenta por número. Una IP prueba una contraseña común contra miles de números y cada intento corre scrypt. No se sabe cómo cuenta un texto que no es E.164. «Intentos» frente a «intentos fallidos».
- Corrección:
  - contador por IP además del de número;
  - un número no E.164 cuenta por IP;
  - normalizar igual que el caso de uso;
  - fijar qué intentos cuentan.
- Informes: CR7, IZ8.

**C13. Major. `D:58-60`, `D:99`, `D:454-462`, `D:468`, `D:472`.**
- Qué falla: se guardan nombre, teléfono sin verificar, `subject` de Google y `user-agent` sin borrado, retención, limpieza de filas vencidas ni aviso de privacidad. El Migration Plan despliega sin condición.
- Corrección: condición en el Migration Plan (registro o Google apagados) con responsable y fecha; quién borra una cuenta y cómo; limpieza de filas o confirmar que el paquete la hace; aviso de privacidad en Open Questions. Pregunta al dueño.
- Informes: ZO5, CR7, IZ8.

**C14. Major. `D:155`, `D:191-215`.**
- Qué falla: un enlace de contraseña sigue vivo si se cambia el teléfono de la cuenta, y el teléfono se cambia sin `currentPassword`. Quien ocupó el número puede dejar a la dueña sin entrar.
- Corrección: borrar los enlaces sin usar al cambiar el teléfono (o guardar el teléfono en el enlace y compararlo en `consume`); pedir `currentPassword` para cambiar el teléfono. Casos en PR, 2.8 y 2.9.
- Informes: CR7.

**C15. Major. `D:155-158`, `D:436-441`.**
- Qué falla: con una sesión robada, una cuenta de Google recibe contraseña y teléfono ajenos y la dueña queda fuera. `PUT password` deja probar `currentPassword` sin límite.
- Corrección: límite por cuenta en `PUT password`. Para Google: volver a pasar por Google al crear la contraseña, o aceptarlo en Riesgos.
- Informes: CR7, IZ8.

**C16. Major. `D:251`, `D:312`; `S:shop-account-pages:133-142`, `S:customer-accounts:129`.**
- Qué falla: no se dice de dónde sale la IP de la clienta ni qué pasa sin ella, y ningún spec exige reenviarla en las llamadas de cuenta.
- Corrección: citar `WOF-D:202-203` y `WOF-D:292-293`. Requisito «The client IP reaches the account API» con escenario.
- Informes: CR7, SP, IZ8.

**C17. Major. `D:306`; `S:shop-account-pages:46-55`; `S:shop-catalog-pages`.**
- Qué falla: `safeReturn` deja pasar `/%09/otro.sitio`, que el navegador lee como `//otro.sitio`. `POST /cuenta/deseos` también usa `volver`.
- Corrección: rechazar caracteres de control y `\` en cualquier posición (o `new URL` con mismo origen), aplicarlo a todo destino y añadir los escenarios.
- Informes: CR7, SP, IZ8.

**C18. Major. `D:31`, `D:341`; `S:shop-account-pages`; `WOF-S:shop-checkout:134-135`.**
- Qué falla: la regla de origen solo se escribe para conectar Google. `checkOrigin` de Astro ya protege toda la tienda (`WOF-D:22`), pero ni el design ni los specs lo dicen para los `POST` de cuenta, y nada lo prueba.
- Corrección: declarar que todo `POST` de `/cuenta/*` y `/p/*` pasa por `checkOrigin` (citando `web-order-flow`) y añadir el escenario «Cross-site sign-out → 403».
- Informes: CR7, SP, IZ8.

**C19. Major. `D:146`, `D:153`, `D:155-156`, `D:195`, `D:429`.**
- Qué falla: el 422 «Ese número ya tiene cuenta» revela qué números son clientas (dato personal). No está en Riesgos.
- Corrección: aceptarlo en Riesgos con razón y mitigación, o cambiar el mensaje. Pregunta al dueño.
- Informes: ZO5, CR7.

**C20. Major. `D:280-283`, `D:355-360`, `D:443-445`.**
- Qué falla: no se dice qué hace la tienda con la API caída (salvo el 401 del carrito), ni con una escritura que la cookie aceptó y el `PUT` no. Dos dispositivos se pisan el carrito sin decirlo.
- Corrección: tabla «falla → comportamiento»; política de doble escritura; «último gana» aceptado por escrito o con condición sobre `updated_at`.
- Informes: ZO5, CR7.

**C23. Major. `D:59`, `D:173-176`, `D:242`, `D:340`.**
- Qué falla: el tope global de 100 entradas de Google pendientes se agota con pocas IPs, y la entrada por `GET` deja que otra página pise `cuenta_google`.
- Corrección: tope por IP o global más alto; limpieza; pasar `entrar/google.astro` a `POST` con `checkOrigin`, o aceptarlo por escrito.
- Informes: CR7, IZ8.

### Major: completitud y exactitud del design

**C21. Major. `D:3-45`.**
- Qué falla: falta el planteamiento del problema.
- Corrección: 3 a 5 líneas al inicio de `Context` o un enlace a `proposal.md`.
- Informes: CR7, IZ8.

**C22. Major. D2, D4, D7, D8, D12.**
- Qué falla: sin alternativa descartada (verificar el número, JWT, redirección, correo o SMS, filas en vez de `jsonb`, 30 días, límite por IP con cuenta).
- Corrección: una línea de alternativa y motivo en cada una.
- Informes: CR7, IZ8.

**C24. Major. `D:173-176`, `D:339-345`.**
- Qué falla: no se define qué responde `callback` ni con qué dato sabe la tienda que la clienta venía a conectar.
- Corrección: cuerpo exacto de `callback` y la señal (por ejemplo `linked: boolean`).
- Informes: CO6, IZ8.

**C25. Major. `D:103`, `D:292`; `T 1.1`.**
- Qué falla: `GOOGLE_ISSUER ?? …` no cubre la cadena vacía y el paquete lanza con emisor vacío.
- Corrección: el esquema convierte vacío en `undefined` (también en las credenciales), o `||`.
- Informes: CO6, CC (F2), IZ8.

**C26. Major. `T:75-78`; D6, D8, D11.**
- Qué falla: la clase base y el código HTTP de cada error son ambiguos (`PasswordRequiresPhoneError` como `NotFoundError`, `WishlistFullError` sin base).
- Corrección: tabla «error, clase base, HTTP, mensaje» en el design y una línea por error en 2.1.
- Informes: CO6, IR9.

**C27. Major. `T:8` y las tareas que citan escenarios.**
- Qué falla: los escenarios se citan por título sin la ruta del spec.
- Corrección: ruta del spec de cada prefijo en `T:8`, o una frase por escenario.
- Informes: CO6.

**C28. Major. `D:5`, `D:77`, `D:316-321`, `D:351`; `T:5`.**
- Qué falla: piezas de `web-order-flow` sin definir ni enlazar:
  - `ultimo_pedido` y la cookie del carrito;
  - los roles;
  - `addLine` y `checkout-rules.ts`;
  - `checkOrigin` y `stubApi`.

  La lista de `T:5` está incompleta.
- Corrección: tabla «Heredado de `web-order-flow`» (nombre, archivo, qué hace) o un enlace a su design; completar `T:5`.
- Informes: CO6, IR9.

**C29. Major. `D:209`, `D:350`; `T 10.6`.**
- Qué falla: no se dice qué pasa en la tienda después de usar el enlace de contraseña: si hay sesión, adónde va y qué aviso ve.
- Corrección: escribir destino, aviso y si se entra a mano.
- Informes: CO6, IZ8.

**C30. Major. `D:87`.**
- Qué falla: el paquete solo comprueba los almacenes al arrancar en producción. En las e2e, un almacén sin registrar cae en memoria sin avisar.
- Corrección: decir «solo en producción» y añadir a la tarea del almacén una prueba que lea `AuthenticationStorage` y compruebe que `sessions` y `oidcStates` son los de TypeORM.
- Informes: CC (F1).

**C31. Major. `D:227-229`.**
- Qué falla: la fila de `AccountOrdersReader` no trae `lineNo` ni `sku`, y no se dice de dónde sale `totalCents`, que la vista pública exige (`WOF-S:web-checkout:78`).
- Corrección: añadir `lineNo` y `sku` a las líneas y `totalCents` como suma de `units × priceCents`.
- Informes: CC (H1).

**C32. Major. `D:315`; `S:shop-cart:27`, `S:shop-cart:33-35`.**
- Qué falla:
  - «aplica `addLine` (gana la cantidad mayor)» no cuadra con `addLine` de `web-order-flow`, que suma 1;
  - «Over the limit» no da números, orden ni texto;
  - las reglas ilegibles contradicen el «MUST quedar fuera»;
  - no hay salida si falla guardar al entrar.
- Corrección: definir qué función se llama y cómo `outcome` llena `dropped`; «topes de agregar» aparte de «gana la mayor»; orden (primero la cuenta); ejemplo con números y texto; escenarios de reglas nulas y de fallo.
- Informes: CC (N1), SP.

**C33. Major. `R:18`, `R:259-269`, `R:331`; `D:483`; `T 12.3`.**
- Qué falla:
  - el roadmap sigue sacando las cuentas;
  - no menciona `web-order-flow`;
  - este change no figura en ningún bloque;
  - la edición del roadmap va al final, así que el change contradice el documento rector mientras se construye.
- Corrección: sumar los dos changes a «Frentes y changes» con su puerta y adelantar la edición del roadmap a una tarea inicial. Condición en `proposal.md`: no empezar sin la puerta de `web-order-flow`. Dónde va en el orden lo decide el dueño (sección 5).
- Informes: IZ8.

### Major: specs

**C34. Major. `S:shop-account-pages:86-95`, `S:customer-accounts:102-111`; `T 10.4`.**
- Qué falla: al cambiar la contraseña, la API rota la sesión y el spec no exige que la tienda guarde la cookie nueva. La clienta quedaría fuera.
- Corrección: «MUST reemplazar la cookie `cuenta` por la nueva» y un escenario; nombrarlo en 10.4.
- Informes: SP, CR7, IR9.

**C35. Major. `S:shop-checkout:29-35`, `S:customer-order-history:17`, `S:shop-account-pages:58`; `P:113`.**
- Qué falla: «Crea tu cuenta y guarda este pedido» no se cumple si el pedido no es el `ultimo_pedido` del navegador, y choca con `P:113`.
- Corrección: que `volver=/pedido/<id>` reclame ese id, o cambiar el texto a «guarda tus pedidos» con un escenario del pedido viejo. Pregunta al dueño.
- Informes: SP.

**C36. Major. `S:customer-wishlist:10`, `:29`, `:43`; `D:256`, `D:268`.**
- Qué falla: un despublicado guardado cuenta para el tope y no se puede quitar.
- Corrección: que el tope cuente solo los publicados, o que `DELETE` borre también un no publicado; escenario «lista llena con un despublicado».
- Informes: SP.

**C37. Major. `S:customer-saved-cart:10`, `:21`; `S:shop-cart:5-22`; `D:358`.**
- Qué falla: no se dice si `lines: []` vale, ni qué pasa con una clave `price`, ni hay escenario de vaciar el carrito de la cuenta al confirmar.
- Corrección: escenarios «vaciar», «clave extra» y «al confirmar se vacían los dos».
- Informes: SP.

**C38. Major. `S:staff-auth:9-15`.**
- Qué falla: «cada ruta del personal» y «cada ruta de clienta» incluyen rutas públicas que no responden 401.
- Corrección: definirlas:
  - del personal: sin `@Public()` ni `@CustomerRoute`;
  - de clienta con sesión obligatoria: `@CustomerRoute()` sin `optional`;
  - de sesión opcional: las demás de clienta.

  Nombrar `POST /customer-accounts/reset-links`.
- Informes: SP.

**C39. Major. `S:shop-account-pages:134`.**
- Qué falla: «llamar a la API solo si el navegador trae la cookie» choca con entrar, crear y nueva clave.
- Corrección: «solo las rutas que exigen sesión».
- Informes: SP.

**C40. Major. `S:shop-account-pages:108-113`; `openspec/specs/shop-catalog-pages/spec.md:152`, `:189`.**
- Qué falla: «Quitar de mi lista» dentro de cada tarjeta choca con «un solo objetivo táctil» y «una sola acción».
- Corrección: el botón va fuera del enlace de la tarjeta (44 px, 8 px de separación) con escenario, o aclarar que la regla vale solo en el catálogo.
- Informes: SP.

**C41. Major. `S:admin-customer-accounts:14`, `:29-33`.**
- Qué falla: el proxy, Gerente y Atención, y el número mal escrito no tienen escenario; «HH:MM» sin zona.
- Corrección: los tres escenarios y la hora de Bolivia (`America/La_Paz`).
- Informes: SP.

**C42. Major. `S:customer-wishlist:35-51`; `S:customer-order-history:32`.**
- Qué falla: `GET /customer/wishlist/<slug>` no define su respuesta con un slug inexistente, despublicado o no guardado. El orden y el «sin una consulta por producto o pedido» no tienen escenario.
- Corrección: escenarios de `{ saved: false }`, del despublicado y del orden; uno que cuente consultas, o pasar esa frase al design.
- Informes: SP.

### Major: tareas

**C43. Major. `T:137` (2.7).**
- Qué falla: ayuda SQL condicional («o el archivo…, si no existe…») y en la carpeta de `orders`.
- Corrección: archivo fijo (por ejemplo crear `test/accounts/accounts-sql.ts`), con firma y lo que inserta.
- Informes: IR9.

**C44. Major. `T:184` (3.3).**
- Qué falla: `authenticationStoreContract` devuelve casos y la tarea no dice cómo correrlos ni de dónde importarlo.
- Corrección: el bucle `it(c.name, c.run)` en funciones de 25 líneas, importando de `@nestjs/authentication/testing`.
- Informes: IR9.

**C45. Major. `T:265` (5.4).**
- Qué falla: le falta la dependencia de 2.2.
- Corrección: «Depende de: 2.2, 2.8, 3.1 y 3.2».
- Informes: IR9.

**C46. Major. `T:302` (6.2).**
- Qué falla: condicional ya resuelto: `toCard` y `resolvePhotos` están en `to-public.ts`.
- Corrección: quitar el «si…» y decir que se reutilizan.
- Informes: IR9.

**C47. Major. `T:348`, `T:356` (7.4); `D:162-165` y la tabla de ubicación.**
- Qué falla: `customer-google-off.e2e-spec.ts` no está en «Archivos», y el controlador de Google de 7.4 no es el de D6.
- Corrección: añadir el archivo; alinear D6 y la tabla con 7.4.
- Informes: IR9.

**C48. Major. `T:387-393` (7.8).**
- Qué falla: «una ruta no cae en ningún grupo» no puede fallar, y no hay regla para `:id`, `:slug` ni el cuerpo.
- Corrección: que falle si una ruta tiene `@Public()` y `CUSTOMER_ROUTE` a la vez, o si una ruta del personal no tiene `@Roles` ni está declarada como solo autenticada; regla de parámetros y cuerpo.
- Informes: IR9.

**C49. Major. `T:407-421` (8.2, 8.3).**
- Qué falla: el contrato contra Postgres no siembra la cuenta y choca con `FK_orders_account`.
- Corrección: `make()` de Postgres inserta primero la fila en `customer_accounts`.
- Informes: IR9.

**C50. Major. `T:424`, `T:438`, `T:448` (8.4, 8.6).**
- Qué falla: archivos sin nombre.
- Corrección: nombrar estas rutas:
  - `orders/application/support/public-order.ts` y su spec;
  - `test/orders/public-orders-limit.e2e-spec.ts`;
  - la spec del guard;
  - las tres e2e de `public-orders-*`.
- Informes: IR9.

**C51. Major. `T:477` (9.2).**
- Qué falla: no fija los nombres de las funciones del cliente, de los que dependen 9.4 y 10.x.
- Corrección: enumerarlos con su firma.
- Informes: IR9.

**C52. Major. `T:34` frente a 10.2-10.9.**
- Qué falla: la regla dice que cada tarea que cierra una pantalla corre `ux-check`, y solo lo hacen 10.11 y 11.2.
- Corrección: cambiar la regla o sumar el paso a cada tarea.
- Informes: IR9.

**C53. Major. `T:595-598` (10.11).**
- Qué falla: sin «Archivos», sin límite de escritura y con una medición a mano sin umbral.
- Corrección: limitar a los archivos de los grupos 9 y 10; ruta fija del informe; medidas con umbral o una prueba de Playwright; qué hacer si un hallazgo pide cambiar el diseño.
- Informes: IR9.

**C54. Major. `T:648` (12.2).**
- Qué falla: `pnpm secretlint` no es el script del repo.
- Corrección: `pnpm secrets:scan`.
- Informes: IR9.

### Nit

**`design.md`:**
- **C55.** `D:84` y `D:93`: firma de `buildCustomerAuthenticationOptions` distinta; unificar en `(settings, clock)`. Informes: CO6, CR7, IZ8.
- **C56.** `D:239-243`: la columna «Lo cuenta» confunde; renombrarla a «Guard». Informes: CO6, IZ8.
- **C57.** `D:316-321`, `D:320`, `T 9.4`: el paso 4 de `finishSignIn` es ambiguo y las firmas difieren. Escribir «guarda el `slug` con `PUT /customer/wishlist/<slug>` y borra la cookie» e igualar las firmas. Informes: CO6, CR7.
- **C58.** `T 4.4`: `SessionService.list` aparece solo en la tarea; nombrarlo en D6 o quitarlo. Informes: CO6.
- **C59.** `D:272`: «una sola lectura» contradice `D:260`; quitarla o reescribirla. Informes: CR7, IZ8.
- **C60.** Redacción (`D:5`, `D:59`, `D:133`, `D:137`, `D:160`, `D:382`, `D:418`, `D:483`):
  - `D:5`: dividir el encabezado de `Context` según de dónde sale cada hecho;
  - `D:59` y `D:382`: partir las frases largas;
  - `D:133`: «una e2e con dos comprobaciones»;
  - `D:160`: quitar el relleno;
  - `D:160` y `D:418`: nombrar las pruebas por archivo y no por número de tarea;
  - `D:137` y `D:483`: enlazar el change estacionado y la decisión del dueño.

  Informes: CR7.
- **C61.** Estructura (`D:302-374`, `D:386-425`, `D:475-483`, D11): crear un H2 «Anexos»; partir D14; listar en D11 las rutas y los controladores de lista y carrito. Informes: CR7, IZ8.
- **C62.** `D:169`: `google` tiene dos sentidos; usar `hasGoogle` en la cuenta. Informes: CR7, IZ8.
- **C63.** `D:198`, `D:382`: la respuesta de `reset-links` lleva el token y le falta `no-store`; la hora no tiene zona. Informes: CR7, IZ8.
- **C64.** `D:225`, `D:319`, `D:362`; `S:customer-order-history:16-17`:
  - quien tiene el id de un pedido sin cuenta puede reclamarlo;
  - `ultimo_pedido` sobrevive al cierre de sesión en un teléfono compartido.

  Nombrarlo en Riesgos, o limitar el reclamo o borrar la cookie al salir. Informes: CR7, SP, IZ8.
- **C65.** `D:56`, `D:155-156`: solo el registro traduce la violación del índice único; traducirla también en `update` y al fijar la contraseña. Informes: CR7.
- **C66.** `D:103`, `D:292-293`; `S:customer-accounts:139-148`; `S:web-checkout:27`: configuración insegura en producción.
  - Exigir `SHOP_PUBLIC_URL` en producción.
  - Fijar el emisor de Google en producción.
  - Sumar `WEB_ORDER_ACCOUNT_LIMIT` a la configuración con su escenario.
  - Excluir `GOOGLE_CLIENT_*` de «MUST tener un valor por defecto».

  Informes: CR7, SP.
- **C67.** `D:79`, `D:193`, `D:207-213`, `D:446`: falta el procedimiento del equipo antes de crear un enlace. Riesgos sin nombrar: números prepago reciclados y Atención con acceso a cualquier cuenta con contraseña. El reset borra los Google sin avisar a la clienta. Informes: CR7.
- **C68.** Otros modos de fallo (`D:97-98`, `D:143-154`, `D:223`, `D:226`, `D:310-312`, `D:345`, `D:360`, `D:365-367`, `D:443`, `D:454`):
  - registro a medias;
  - copiar el `Set-Cookie` de toda llamada de cuenta;
  - `page` sin validar;
  - llave idempotente adivinable;
  - teléfono guardado sin aviso;
  - una mitigación que no mitiga;
  - `Vary` en el detalle;
  - el índice sobre `orders`;
  - sin límite en carrito, reclamo y `PATCH`;
  - `idleTtl` igual a `absoluteTtl`;
  - borrar las cookies de Google en los errores.

  Informes: CR7.
- **C69.** `D:57`, `D:65-67`: dos migraciones y una tabla genérica de identidades. Unir las migraciones o escribir la razón de separarlas. Informes: ZO5, IZ8.
- **C70.** `D:256-259`: el `FOR UPDATE` para el tope de 100 no hace falta. Informes: ZO5, IZ8.
- **C71.** `D:308-332`: las cookies `deseo_pendiente` y `cuenta_aviso` sobran. Quitar la primera y pasar la segunda a `?aviso=`. Informes: ZO5, IZ8.
- **C72.** `D:336-351`: `/cuenta` como resumen con enlaces, sin estado propio. Informes: ZO5, IZ8.
- **C73.** `D:59`, `D:117-135`, `D:408-423`: la separación del personal es pesada pero está justificada; pasar `maxPending` a tareas. Informes: ZO5, IZ8.
- **C74.** `D:355-358`: el carrito con sesión lee la API en cada visita. Dar una prueba propia al camino «la API falla, sigue con la cookie». Informes: ZO5.
- **C75.** Afirmaciones sobre el código (`D:31`, `D:58`, `D:141`, `D:187`, `D:241`):
  - `AccountPhone` debe lanzar `FieldValidationError`;
  - el emisor de prueba necesita `iss`, `aud`, `exp`, `iat` y el mismo `issuer`;
  - los almacenes omiten los opcionales, no devuelven `null`;
  - nombrar la función de normalización;
  - asegurar con una prueba el `fetch` de Node 26.

  Informes: CC.

**Specs:**
- **C76.** Escenarios de borde que faltan (lista completa en `SP`):
  - una contraseña corta no gasta el enlace;
  - el 422 de `phone` al crear el enlace;
  - una cookie desconocida es «sin sesión»;
  - estado de Google vencido;
  - pedido hecho con el token del personal;
  - reclamos de un pedido `STAFF`, inexistente o inválido, y `page` fuera de rango;
  - crear contraseña con éxito y con número ocupado;
  - datos inválidos en «Mis datos»;
  - cupos por IP;
  - conectar Google con éxito y paginación;
  - cómo recuperar la contraseña y la acción principal;
  - `Referrer-Policy`.

  Informes: SP.
- **C77.** `S:customer-accounts:29`, `S:customer-password-recovery:32`, `S:shop-catalog-pages:19-31`: requisitos que no se pueden probar como están escritos. Informes: SP.
- **C78.** `S:customer-accounts:118`: «sin sesión» frente a 401; separar las rutas opcionales de las obligatorias. Informes: SP.
- **C79.** `S:customer-accounts:40`, `S:shop-account-pages:80`, `S:shop-checkout:6`, `:16-18`, `S:admin-customer-accounts`: falta qué pasa con una cuenta de Google sin nombre. Partir «Form with the account data» en dos. Informes: SP.
- **C80.** `S:shop-catalog-pages:18-32`: el detalle con sesión no tiene escenarios de cabecera, de «sin cookie no llama» ni de las respuestas 422 y 404. Informes: SP.
- **C81.** `S:customer-order-history:32`: el paréntesis de claves omite `id` y `createdAt`. Informes: SP.
- **C82.** `S:customer-password-recovery:53-58` y `S:shop-account-pages:115-124` dicen lo mismo; dejar uno. Informes: SP.
- **C83.** Redacción menor:
  - «misma forma» y no «mismos límites»;
  - «400» y no «error»;
  - unificar «intentos»;
  - aclarar «un pedido nuevo» y la repetición sin sesión;
  - decir que el WhatsApp de «Mis datos» se normaliza.

  Informes: SP.
- **C84.** Los cuatro `MODIFIED` dependen de archivar `web-order-flow`; anotarlo en la tarea de cierre o de archivado. Informes: SP.

**Tareas:**
- **C85.** `T:262`: «`ClockPort`… por inyección de valores» sin tokens. Informes: IR9.
- **C86.** `T:10`, `T:19`: las etiquetas de capa y los prefijos de commit no cuadran con 4.1, 7.3, 7.5, 7.8 y 8.8. Informes: IR9.
- **C87.** Detalles de la API:
  - 1.2: prueba de `down`;
  - 1.4: las pruebas de `throttling`;
  - 4.3: el paréntesis y `maxPending`;
  - 7.1: clave del throttler y «7.2» en vez de «la tarea de Mis datos»;
  - 7.2: código de `PUT password`;
  - 7.7: código de cada ruta.

  Informes: IR9.
- **C88.** Detalles de la tienda: el «5 enlaces» de 10.1; `checkOrigin` y `google: true` en 10.3; los tres formularios de 10.4. Informes: IR9.
- **C89.** Cierre, documentación y orden:
  - la e2e lenta de 1.3;
  - el `lint` de 12.1;
  - la dependencia de 12.3 y su verificación;
  - «la última tarea» en `D:483`;
  - «Hace» y «Archivos» en 10.8, 10.11 y 12.4;
  - `git status` de 12.4;
  - `.env.example` en 1.1 o en 12.2;
  - las casillas en worktrees paralelos;
  - el tamaño de 7.4 y 10.7.

  Informes: IR9.

## 5. Para el dueño

Estas preguntas piden cambiar o fijar una decisión del dueño. No son defectos del plan.

1. **(C4)** Pediste entrar con número y contraseña o con Google. ¿Quieres además conectar Google a una cuenta con número, y crear contraseña en una cuenta de Google? Si no, el plan se achica y desaparecen tres riesgos (C14, C15, C65). Opciones:
   - (a) no, cada cuenta es de un tipo;
   - (b) sí, en este change;
   - (c) sí, pero en un change posterior.
2. **(C5)** Cuando una clienta con cuenta de Google y sin WhatsApp hace un pedido, ¿se guarda su número en la cuenta sola? Opciones: (a) no, lo edita en «Mis datos»; (b) sí, como está.
3. **(C11)** Tu regla dice que el límite por IP vale solo para quien compra sin cuenta. Con cuentas gratis y sin verificar, una IP puede hacer hasta 200 pedidos cada 10 minutos y apartar stock. Opciones:
   - (a) un techo por IP más alto que cuente también a las cuentas;
   - (b) un tope de pares apartados por cuenta;
   - (c) que una cuenta nueva cuente por IP durante sus primeras horas;
   - (d) aceptarlo como está.
4. **(C13)** ¿Se abre el registro al público antes de decidir quién borra una cuenta, cuánto se guarda y el aviso de privacidad? Opciones: (a) no, el registro queda apagado hasta decidirlo (con responsable y fecha); (b) sí, se decide después.
5. **(C19)** El registro responde «Ese número ya tiene cuenta», lo que deja saber qué números son clientas. Opciones: (a) aceptarlo, porque ayuda a la dueña del número a pedir ayuda; (b) un mensaje genérico.
6. **(C7)** Para el enlace de contraseña hay dos opciones: (a) la tabla actual, que guarda quién lo creó; (b) un token sin tabla, más simple, que deja ese registro solo en el log y pide un secreto nuevo.
7. **(C8)** ¿Quieres poder cambiar los límites de entrada, registro y pedidos por cuenta sin tocar código? Opciones: (a) sí, con variables; (b) no, con valores fijos.
8. **(C35)** La invitación de la página del pedido dice «guarda este pedido». Opciones: (a) que crear la cuenta desde esa página guarde ese pedido aunque no sea el último del navegador; (b) cambiar el texto a «guarda tus pedidos».
9. **(C33)** ¿Dónde entran `web-order-flow` y `customer-accounts` en el orden del roadmap? Por ejemplo, después del bloque 3 o dentro del piloto.

## 6. Hallazgos descartados

Ningún hallazgo resultó falso por completo. Estos se descartan en parte o del todo:

- **`IR9` (`egm-style`, M3): «la tarea 7.8 dice 401 para todas las rutas de clienta».** Falso en esa parte. `T:392` cita SA «Staff token on customer routes», y `S:staff-auth:13-15` ya separa las rutas obligatorias (401) de las opcionales (sin sesión). Lo que sigue en pie, la regla de parámetros, va en C48.
- **`CR7` (`egm-structural`, 10): «la protección contra otros sitios queda anulada en todas las llamadas de la tienda».** Falso en esa parte. `checkOrigin` de Astro está activo en toda la tienda (`WOF-D:22`, `WOF-D:221`) y protege los `POST` de formulario antes de que la tienda llame a la API. Lo que sigue en pie, escribirlo y probarlo, va en C18.
- **`CR7` (`egm-style`, M5) e `IZ8`: «no se define de dónde sale `clientIp`».** Falso en esa parte. `web-order-flow` lo define (`WOF-D:15`, `WOF-D:202-203`) y acepta la IP falsificada como riesgo (`WOF-D:292-293`). Lo que sigue en pie, citarlo y exigirlo en los specs, va en C16.
- **`IR9` (`egm-implementation-readiness`, Nit 10, y `egm-style`, Nit 22): «el cierre prohíbe `Co-Authored-By` y choca con la atribución del entorno».** Descartado como defecto del plan. Prohibir `Co-Authored-By` y los enlaces de sesión es una regla explícita del dueño para este repositorio, y `T:19` la aplica bien. No hace falta cambiar el plan.

## 7. Matriz de trazabilidad

| Informe | Hallazgo del revisor | Ítem |
| --- | --- | --- |
| ZO5 | zoom-out 1 / catalyst 1: conectar Google y crear contraseña | C4 |
| ZO5 | zoom-out 2: `PATCH` después del pedido | C5 |
| ZO5 | zoom-out 3: lista de deseos en `catalog` | C6 |
| ZO5 | catalyst 2: recuperación con tabla | C7 |
| ZO5 | catalyst 3 / zoom-out 6: throttlers y variables | C8 |
| ZO5 | catalyst 4: `link` no atómico | C9 |
| ZO5 | zoom-out 4 / catalyst 9: altura del documento | C10 |
| ZO5 | catalyst 8: enumeración | C19 |
| ZO5 | catalyst «qué falta»: borrado con dueño y fecha | C13 |
| ZO5 | catalyst 5: cookies y pasos | C71 |
| ZO5 | zoom-out 5 / catalyst 6: migraciones e identidades | C69 |
| ZO5 | catalyst 7: `FOR UPDATE` | C70 |
| ZO5 | zoom-out 7: `/cuenta` | C72 |
| ZO5 | zoom-out 8: separación y `maxPending` | C73 |
| ZO5 | catalyst 10: carrito y API | C74 |
| CO6 | 1: respuesta de `callback` | C24 |
| CO6 | 2: `GOOGLE_ISSUER` vacío | C25 |
| CO6 | 3: errores y HTTP | C26 |
| CO6 | 4: escenarios opacos | C27 |
| CO6 | 5: piezas heredadas | C28 |
| CO6 | 6: después del enlace | C29 |
| CO6 | 7: firma | C55 |
| CO6 | 8: columna «Lo cuenta» | C56 |
| CO6 | 9: `finishSignIn` | C57 |
| CO6 | 10: referencias vagas en tareas | C85, C50, C51, C41 |
| CO6 | 11: `SessionService.list` | C58 |
| CR7 | design M1 / structural 9 / style M2: tope por IP con cuentas | C11 |
| CR7 | design M2 / structural 7 / style M3: entrada por número | C12 |
| CR7 | design M3, Nit 17 / structural 11, 12 / style M8: privacidad | C13 |
| CR7 | design M4 / style M7: `link` no atómico | C9 |
| CR7 | style M1 / structural 15 / design Nit 5: enlace y cambio de teléfono | C14 |
| CR7 | style M4: sesión robada y `PUT password` | C15 |
| CR7 | style M5 / design M2 (IP) / structural 17 (IP): origen de la IP | C16 |
| CR7 | structural 6: `safeReturn` | C17 |
| CR7 | structural 10: regla de origen | C18 |
| CR7 | structural 8 / style M6 / design Nit 4: enumeración | C19 |
| CR7 | structural 13 / design Nit 11: API caída | C20 |
| CR7 | structural 1: problema | C21 |
| CR7 | structural 2: alternativas | C22 |
| CR7 | design M5: Google pendientes | C23 |
| CR7 | design Nit 1 / style N2: firma | C55 |
| CR7 | structural 5 / style N3 / design Nit 15: línea 272 | C59 |
| CR7 | structural 3, 5 / style N1, N5, N6: redacción | C60, C57 |
| CR7 | structural 4, 5 / design Nit 20: estructura | C61 |
| CR7 | style N4: `google` | C62 |
| CR7 | style N7: `no-store` y zona | C63 |
| CR7 | structural 16 / style N8 / design Nit 8: reclamo por id | C64 |
| CR7 | structural 14: carrera de teléfono | C65 |
| CR7 | design Nit 2, 3: configuración en producción | C66 |
| CR7 | design Nit 6, 7: procedimiento del equipo | C67 |
| CR7 | design Nit 9, 10, 12, 13, 14, 16, 18, 19 / structural 17: otros fallos | C68 |
| CR7 | design Nit 10: copiar `Set-Cookie` | C68, C34 |
| IZ8 | 1: alcance | C4 |
| IZ8 | 2: `PATCH` | C5 |
| IZ8 | 3: maquinaria | C6, C7, C8 |
| IZ8 | 4: abuso y seguridad | C9, C11, C12, C15, C16, C17, C18, C23 |
| IZ8 | 5: privacidad | C13 |
| IZ8 | 6: altura | C10 |
| IZ8 | 7: contexto y comprensión | C21, C24, C25, C26, C29 |
| IZ8 | 8: roadmap | C33 |
| IZ8 | 9: Nits | C55, C56, C59, C62, C63, C69, C70, C71, C72, C73, C61, C19, C64, C66, C20, C67, C22 |
| IR9 | implementation-readiness B1 / codebase B3 / style Nit 10: entidad ORM | C1 |
| IR9 | implementation-readiness B2, M3 / codebase B1 / style Nit 10: fake del lector | C2 |
| IR9 | codebase B2: `stubApi` | C3 |
| IR9 | style M1: errores | C26 |
| IR9 | implementation-readiness M4 / codebase M4 / style Nit 10: ayuda SQL | C43 |
| IR9 | implementation-readiness M5: contrato del paquete | C44 |
| IR9 | codebase M2: dependencia de 5.4 | C45 |
| IR9 | codebase M5: 6.2 | C46 |
| IR9 | codebase M1 / style M8, M9: 7.4 | C47 |
| IR9 | style M2, M3: 7.8 | C48 (M3 en parte descartado, sección 6) |
| IR9 | style M7: 8.2 y 8.3 | C49 |
| IR9 | codebase M3 / style Nit 10: 8.4 y 8.6 | C50 |
| IR9 | style M4: 9.2 | C51 |
| IR9 | style M5: `ux-check` | C52 |
| IR9 | implementation-readiness M7 / codebase M6 / style M6: 10.11 | C53 |
| IR9 | implementation-readiness M6 / codebase N1 / style Nit 21: `secretlint` | C54 |
| IR9 | style Nit 10 (`ClockPort`) | C85 |
| IR9 | style Nit 11: «Antes de empezar» | C28 |
| IR9 | style Nit 12: etiquetas | C86 |
| IR9 | style Nit 13, 14, 15 / codebase N2, N3: detalles de la API | C87 |
| IR9 | style Nit 16, 17, 18: detalles de la tienda | C88, C34 |
| IR9 | implementation-readiness Nit 8, 9, 11 / codebase N4, N5, N6 / style Nit 19, 20, 21: cierre | C89 |
| IR9 | implementation-readiness Nit 10 / style Nit 22: `Co-Authored-By` | descartado (sección 6) |
| CC | F1: almacenes solo en producción | C30 |
| CC | F2: `GOOGLE_ISSUER` vacío | C25 |
| CC | H1: `publicOrderFrom` | C31 |
| CC | H2: `PublishedProduct` sin `id` | C6 |
| CC | N1: `mergeCarts` y `addLine` | C32 |
| CC | N2 y Nits menores: `fetch`, `AccountPhone`, emisor, opcionales, normalización | C75 |
| SP | design M1: `volver` | C17 |
| SP | design M2: formularios de cuenta | C18 |
| SP | design M3: IP de la clienta | C16 |
| SP | design M4: cookie al cambiar contraseña | C34 |
| SP | design M5: invitación | C35 |
| SP | design M6 / structural M3: juntar carritos | C32 |
| SP | structural M1: despublicado en la lista | C36 |
| SP | structural M2 / design Nit 8: carrito vacío y vaciar al confirmar | C37 |
| SP | structural M4 / design Nit 12 (staff-auth): conjuntos de rutas | C38 |
| SP | structural M5 / design Nit 11: «solo con cookie» | C39 |
| SP | structural M6: una acción por tarjeta | C40 |
| SP | structural M7 / design Nit 12 (panel): panel | C41 |
| SP | structural M8 / design Nit 2, Nit 12 (lista): `GET` por slug y orden | C42 |
| SP | design Nit 1 / structural Nit: escenarios de borde | C76 |
| SP | design Nit 5 / structural Nit: no probables | C77 |
| SP | design Nit 3: cookie y 401 | C78 |
| SP | design Nit 4 / structural Nit: cuenta sin nombre | C79 |
| SP | design Nit 6 / structural Nit: configuración | C66 |
| SP | design Nit 7 / structural Nit: detalle con sesión | C80 |
| SP | design Nit 9 / structural Nit: paréntesis | C81 |
| SP | design Nit 10 / structural Nit: duplicados | C82 |
| SP | design Nit 12 / structural Nit: `ultimo_pedido` compartido | C64 |
| SP | design Nit 12 / structural Nit: redacción menor | C83 |
| SP | structural Nit: `MODIFIED` y archivado | C84 |
