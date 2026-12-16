# Resolución de la revisión EGM, ronda 1

Cada ítem de `consolidated_review_report.md` quedó aplicado o descartado, con la razón escrita en el plan. Siglas de «Dónde»: P (`proposal.md`), D (`design.md`), T (`tasks.md`) y el nombre de cada spec.

Resumen: 3 Blocker, 42 Major y 28 Nit. Aplicados 65 enteros; aplicados en parte 3 (C26, C48, C58); descartados 5 (C25, C47, C50, C51, C55). Las tareas pasaron de 54 a 63.

| Ítem | Severidad | Resultado | Dónde | Qué cambió |
|---|---|---|---|---|
| C1 | Blocker | aplicado | D10; `order-desk`; T 4.5, 4.7, 6.2 | Con `onlyPaid` el grupo se ignora y solo filtra `PAID`; escenario nuevo «Dispatch asks for the attention group». |
| C2 | Blocker | aplicado | D8; T 9.1, 9.11 | `allowedDomainsFrom` pasa a `apps/shop/src/lib/allowed-domains.ts` y `eslint.config.mjs` suma un bloque de globales para `scripts/**/*.mjs`. |
| C3 | Blocker | aplicado | D11; T 6.4 | `createStatusCode` recibe `{ order: { status }, replayed }` y se prueba con un resultado del personal y uno público. |
| C4 | Major | aplicado | D3; `web-checkout`; T 5.3 | El SKU repetido se rechaza antes de delegar («Ese producto está repetido»); lo que sale del delegado en `lines[i].variantId` pasa a `lines[i].sku`. |
| C5 | Major | aplicado | D4, D7, D8, Risks; `web-checkout`, `shop-checkout`, `admin-orders`; T 3.1, 3.2, 8.4, 9.11, 10.2, 10.3 | La tienda toma el último valor de `X-Forwarded-For`; tope global de 200 pares (`WEB_HOLD_PAIRS_LIMIT`) con su mensaje y su línea en «Pedidos». |
| C6 | Major | aplicado | D7; `web-checkout`; T 2.3, 6.8 | Sin IP el pedido se acepta, cuenta en el cupo `web-order-no-ip` (200 por ventana) y deja un aviso en el registro. |
| C7 | Major | aplicado | D8; T 9.1 | `allowedDomains` nunca lleva `localhost`; sale de `SITE_URL` y falla al construir si es inválido. |
| C8 | Major | aplicado | Risks; D13; `shop-checkout`, `admin-orders` | Riesgo del teléfono ajeno escrito; el mensaje del tope no dice de quién son los pares; «Escríbele solo si ella te escribió primero». |
| C9 | Major | aplicado | D7; `web-checkout`; T 2.4, 6.5 | `GET /public/orders/:id` tiene el límite `web-order-read` (120 por minuto e IP). |
| C10 | Major | aplicado | Risks | El riesgo dice que el enlace no se puede revocar y queda en los registros del proxy, y qué lo mitiga. |
| C11 | Major | aplicado | D12, D14, Risks, Para los changes siguientes; P; `shop-catalog-pages`; T 9.10 | Pie «Usamos tu nombre y tu WhatsApp para atender tu pedido»; qué no se escribe en los registros; `customer-accounts` y `privacy-retention` nombrados. |
| C12 | Major | aplicado | D3, D13; `web-checkout`, `admin-orders`; T 5.3, 10.2 | El nombre se limpia de caracteres de control y de dirección; el chat usa `encodeURIComponent` y una regla para el nombre. |
| C13 | Major | aplicado | Anexo A; T | Anexo A con «Crea o modifica»; cada tarea lista sus archivos exactos, también los once literales de `OrderSettings`. |
| C14 | Major | aplicado | D12, D13; T 9.8, 10.3 | El refresco se describe sin citar un patrón que no existe: `visibilityState` y temporizador propios. |
| C15 | Major | aplicado | `admin-orders`; T 10.4 | El escenario fija la respuesta 202; escenarios nuevos para 200 y para 30 s. |
| C16 | Major | aplicado | `shop-product-inquiry`, `shop-catalog-pages`; T 9.9 | MODIFIED del botón de consulta: no se muestra sin talla y es principal con todo agotado; «Preguntar cuándo vuelve» con tilde. |
| C17 | Major | aplicado | D | Resumen arriba, contexto verificado en una lista corta, decisiones sin encabezados falsos. |
| C18 | Major | aplicado | D1 a D14 | Cada decisión tiene «Por qué» y «Alternativa descartada». |
| C19 | Major | aplicado | D «Términos» | Cada término se define una vez; las rutas parten de la raíz del repositorio. |
| C20 | Major | aplicado | D12; T 9.5, 9.6 | Tabla del resultado de confirmar por código HTTP y código de error. |
| C21 | Major | aplicado | D13; T 10.2 | Los nueve motivos de atención con su texto, apuntando a `order-values.ts`. |
| C22 | Major | aplicado | D5 | La vista pública se copia como ejemplo JSON en el design. |
| C23 | Major | aplicado | Resumen, Non-Goals, Risks, Migration Plan, D13; P; `admin-orders`; T 10.2 a 10.4 | Excepción temporal escrita, cerrada por `paid-order-hold`; la tienda no se abre al público antes; aviso y procedimiento para el pedido `EXPIRED` con el pago anotado. |
| C24 | Major | aplicado | D10; P; `order-desk`; T 4.4, 4.6 | Se quita la búsqueda por posición; de 1 a 4 dígitos es texto. |
| C25 | Major | descartado | D9 | Se mantienen dos puertos: uno describe líneas para cualquier respuesta y el otro filtra y pagina; juntarlos obligaría a la vista pública a cargar la lista. |
| C26 | Major | aplicado en parte | D12 | `check:proxy` se mantiene (decisión técnica de la corrección); la revisión manual queda como alternativa descartada; no se recortó nada porque cada comprobación cubre algo que el contenedor no corre. |
| C27 | Major | aplicado | D12 | `ultimo_pedido` se queda y se justifica: `/carrito` vacío ofrece «Ver tu pedido» y `customer-accounts` la usa. |
| C28 | Major | aplicado | D3 | Se mantiene el SKU como nombre de la variante y se justifica; exponer `variantId` queda como alternativa descartada. |
| C29 | Major | aplicado | P; T 11.4 | `ROADMAP.md` no se toca en esta ronda; la tarea 11.4 solo marca el avance de este plan al terminar de aplicarse. |
| C30 | Major | aplicado | D «Para los changes siguientes»; este archivo | Los riesgos que hereda `customer-accounts` quedan escritos, y la lista de abajo dice qué cambió. |
| C31 | Major | aplicado | T 9.2, 9.3, 9.10 | La vieja 8.2 se partió en tres tareas, con `readCart` completo. |
| C32 | Major | aplicado | `web-checkout`; T 6.4, 6.5, 6.6 | La vieja 5.4 se partió en tres; escenario nuevo «Body with the wrong shape» (400). |
| C33 | Major | aplicado | T 9.5, 9.6 | La vieja 8.4 se partió en dos, con cada concepto definido. |
| C34 | Major | aplicado | T 9.10 | La tarea tiene «Hace» y lista `discovery.test.ts`. |
| C35 | Major | aplicado | D7; T 2.2 | `throttlerOptions(config)` se extrae y se exporta para probarla. |
| C36 | Major | aplicado | D10; T 4.5 | Una sola firma, `seed(input)`, con su forma escrita en la tarea. |
| C37 | Major | aplicado | T 4.6 | La búsqueda del fake tiene «Hace» y nombra las tres formas. |
| C38 | Major | aplicado | T 10.5 | `createProduct` devuelve el SKU; `createWebOrder` llama a `http://localhost:10018/public/orders`. |
| C39 | Major | aplicado | D13; T 10.1 | Se mueven `ALLOWED`, `isSettings`, `isMedia` y `allowed`; tabla de permisos por rol y `readOnly` definido. |
| C40 | Major | aplicado | T 1.3 | Usa `newDataSource`, `restoreMigrations` y `db.undoLastMigration()`, y nombra cómo pasa `order-migrations` con `undoUntil`. |
| C41 | Major | aplicado | T | Las tareas copian firmas, textos y la ubicación de `seesAllOrders`, `formatBs` e `isOrderId`. |
| C42 | Major | aplicado | T 9.12, 10.6 | Archivos, herramienta y criterio medible; las medidas de la tienda se declaran manuales. |
| C43 | Major | aplicado | D13; `admin-orders`; T 10.4 | Texto de los 30 s y del 409, y el panel vuelve a leer el pedido tras el 409. |
| C44 | Major | aplicado | T 11.2 | La tarea da el texto de las notas de `docs/database.dbml`. |
| C45 | Major | aplicado | D12 | «En una pantalla de 360 px cada una mide 72 px de ancho». |
| C46 | Nit | aplicado | D1; `order-codes`; T 1.1 | `order-codes` dice que después de `ZZ-9999` sigue `AAA-0001`, con escenario; limitar a dos letras con un error queda descartado en D1. |
| C47 | Nit | descartado | D6 | Se mantiene `GetCheckoutRulesUseCase`: ARCHITECTURE §11 pide que el controlador llame a un caso de uso, y `/store-settings` es de otro módulo con otra caché. |
| C48 | Nit | aplicado en parte | D13; T 10.1 | Se quitó `orders:read`; se mantiene mover las reglas del proxy a `proxy-paths.ts`, porque `[...path].ts` es una ruta y no se puede probar sola. |
| C49 | Nit | aplicado | D2; T 1.4 | Basta `command.source === 'STAFF' ? null : …`; la constante queda descartada. |
| C50 | Nit | descartado | D5 | Se aceptan dos formas de foto: la pública da URL listas de la tienda y la del panel da `{ id, revision }` para `variantUrl`. |
| C51 | Nit | descartado | D12; `shop-checkout`; T 9.8 | Se mantiene el refresco con su razón (el 202 deja a la clienta sin botón de pago) y una regla de parada clara. |
| C52 | Nit | aplicado | D10, D13; P; `admin-orders`, `warehouse-admin`; T 10.4, 10.5 | Despacho ve los pagados con nombre, teléfono y «Abrir chat», sin confirmar ni cancelar; se corrige «sin acciones». |
| C53 | Nit | aplicado | Migration Plan; T 11.3 | La API no tiene dominio público, `TRUST_PROXY` lleva solo la tienda y el paso 5 es criterio de aceptación. |
| C54 | Nit | aplicado | D12; T 8.1, 9.4 | Cookies `carrito`, `carrito_aviso` y `ultimo_pedido` con `httpOnly`, `sameSite` y `secure` en `https`. |
| C55 | Nit | descartado | D10 | Se mantiene el orden del más nuevo al más viejo: Atención busca desde el chat y cada fila dice cuánto le queda. |
| C56 | Nit | aplicado | Risks | Riesgos nuevos: una sola instancia, búsqueda sin índices, el 409 que delata números y el pago tardío que vuelve a mostrar «Pagar». |
| C57 | Nit | aplicado | D7 | La regla del límite sin cuenta vive solo en D7 y cita `contexto_revisores.md`. |
| C58 | Nit | aplicado en parte | D «Context» | Los encabezados propios están en español; los de OpenSpec (`Context`, `Decisions`, `Risks / Trade-offs`…) quedan en inglés porque los exige el formato. |
| C59 | Nit | aplicado | D5; Anexo A | `toPublicOrderResponse` desaparece: la ruta devuelve `toPublicOrder` tal cual. |
| C60 | Nit | aplicado | D «Estado verificado del código», D8 | Se quitan las afirmaciones sin evidencia; el comportamiento de Astro cita `node.js:61,107` y el 403 se describe con precisión. |
| C61 | Nit | aplicado | D Goals | El objetivo del bot dice solo que las rutas quedan disponibles. |
| C62 | Nit | aplicado | D | Redacción menor corregida: `lineNo`, ubicaciones, valor del tope, quién actúa tras el pago tardío, plazo configurable, referencias concretas. |
| C63 | Nit | aplicado | D13 | El icono `receipt` y `ConfirmDialog` se marcan como nuevos. |
| C64 | Nit | aplicado | D12; `shop-checkout`; T 9.8 | Sigue con `RESERVING`, `RESERVED` y `CONFIRMING`; para con los estados finales; escenario nuevo. |
| C65 | Nit | aplicado | `order-desk`; D10 | El grupo por defecto solo vale sin `q`; el sobre y `contact` tienen nombre y la fila suma `number`. |
| C66 | Nit | aplicado | `admin-orders` | Parámetros `grupo` y `q`, pestaña «Todos» al buscar, relectura tras el 409, regla del nombre del chat. |
| C67 | Nit | aplicado | `shop-checkout`; T 8.2, 9.6 | «Una línea por cada línea del pedido», error genérico para 422 y 5xx, texto neutro de `REJECTED`, `hourCycle: 'h23'`. |
| C68 | Nit | aplicado | `web-checkout`, `shop-checkout` | Los escenarios dicen «con la cola y el despachador encendidos» y «de teléfonos distintos». |
| C69 | Nit | aplicado | `shop-product-inquiry`, `shop-catalog-pages` | «What is stored» dice «para medir»; la explicación sin reglas omite el tiempo, con escenario. |
| C70 | Nit | aplicado | D12; T 9.4 | `/carrito` lleva `noindex` y `no-store`. |
| C71 | Nit | aplicado | D12; T 9.11, 9.12 | `check:proxy` comprueba que la cookie del carrito no cambie ante un envío de otro sitio; las medidas manuales se declaran como tales. |
| C72 | Nit | aplicado | T | `as const`, el SKU en `skuCases`, columnas de `media_assets`, comandos en cada «Verifica», céntimos a decimal antes de `formatBs`, `dist` ausente, `photoUrl` sobre `variantUrl`, grep en 11.3 y cierre de las tareas de documentación. El punto de `git status` con `review/` ya no aplica: `review/` está versionado. |
| C73 | Nit | aplicado | T «Cómo se ejecutan estas tareas» | «El cierre de la tarea» con un solo sentido; `STOCK_QUEUE_WORKER` y `EVENT_DISPATCHER` explicados; pruebas nuevas marcadas; el tope 2 es el valor por defecto; seguimiento concreto. |

## Para `customer-accounts`

Piezas de este plan que cambiaron de nombre, de forma o desaparecieron:

- **Numeración de tareas.** La tienda pasó del grupo 8 a los grupos 8 y 9, el panel del 9 al 10 y la documentación del 10 al 11. Cualquier cita a una tarea de `web-order-flow` por número hay que revisarla.
- **`clientIp`.** Pasa a `clientIp(forwardedFor, socket)` en `apps/shop/src/lib/client-ip.ts`: toma el último valor de `X-Forwarded-For` y, sin cabecera, la dirección del socket, o `null`. `Astro.clientAddress` ya no se usa. `locals.clientIp` es `string | null`.
- **`allowedDomains`.** `allowedDomainsFrom` vive en `apps/shop/src/lib/allowed-domains.ts` (no `.mjs`) y nunca agrega `localhost`.
- **Throttlers.** `throttlerOptions(config)` se exporta desde `throttling.module.ts` y lista cinco: `login`, `cart-issue`, `web-order`, `web-order-no-ip` y `web-order-read`. `web-order-account` debe sumarse ahí. `WebOrderThrottlerGuard` cuenta en `web-order` (clave `web-order:<ip>`) solo si llega `X-Forwarded-For`; sin la cabecera cuenta en `web-order-no-ip` (clave `web-order:sin-ip`) y avisa en el registro.
- **`PublicOrderReadThrottlerGuard`** nuevo en `GET /public/orders/:id`; la tienda manda `X-Forwarded-For` también al leer el pedido (`getPublicOrder(id, clientIp)`).
- **Tope global de la web.** `CreateGuard.webHoldLimit`, `WebHoldLimitReachedError` (409 `WEB_HOLD_LIMIT_REACHED`), `OrderSettings.webHoldPairsLimit` y `WEB_HOLD_PAIRS_LIMIT`. Vale para todo pedido `WEB`, también el de una cuenta: decidir allí si la cuenta queda dentro del tope.
- **`PlaceWebOrderCommand`** tiene la forma de D3; el caso de uso limpia el nombre y rechaza el SKU repetido antes de registrar a la clienta.
- **`toPublicOrderResponse`** desaparece; la ruta devuelve `toPublicOrder(order, descriptions)` tal cual.
- **`createStatusCode`** recibe `{ order: { status }, replayed }`.
- **`OrderDeskReader`** suma `webHold()`; `DeskSearch` no tiene búsqueda por posición; `ListOrdersResult` suma `webHold` y los ítems suman `number` y `contact`.
- **`testLocals`** devuelve `{ ref, cartCount, clientIp }`; `setCookies` vive en `apps/shop/src/test/cookies.ts`.
- **`check:proxy`** hace tres comprobaciones (middleware, `X-Forwarded-For` falsificado y envío de otro sitio sin cambiar la cookie del carrito) y tiene su bloque en `apps/shop/eslint.config.mjs`.
- **`ultimo_pedido`** se queda, con `httpOnly`, `sameSite=lax`, `secure` en `https` y 7 días.
- **`orders:read`** del panel desaparece; solo existe `orders:write`. Las reglas del proxy del panel viven en `apps/admin/src/lib/proxy-paths.ts`.
- **Variables.** `WEB_ORDER_LIMIT` y `WEB_ORDER_WINDOW_SECONDS` siguen igual; se suma `WEB_HOLD_PAIRS_LIMIT`. `web-order-no-ip` (200) y `web-order-read` (120 por minuto) son constantes.

Requisitos que cambiaron en las specs que `customer-accounts` también modifica (sus `MODIFIED` deben copiarlos de nuevo):

- **`shop-cart`:** «The cart is always reachable» (escenario nuevo «One pair in the navigation») y «An empty cart guides back», con `ultimo_pedido` nombrado.
- **`shop-checkout`:** «One confirmation creates one order» (escenario nuevo «Key used with another cart»), «The client IP reaches the API» (último valor de `X-Forwarded-For`, escenarios «Invented IP» y «Unknown IP»), «After confirming she lands on her order» (`ultimo_pedido`), «Confirmation errors keep what she typed» (escenarios «Error on a line» y «API down»), el requisito nuevo «Limits are explained without naming anyone», «The order page shows what she ordered» y «The order page explains each state» (`REJECTED`, reloj de 24 horas), y «The order page refreshes itself» (escenario «Refresh stops on a final state»).
- **`web-checkout`:** «The shop places an order without a session» (cola y despachador encendidos, «Body with the wrong shape»), «A web order requires a name and a WhatsApp number» (limpieza del nombre), «Web order lines are given by SKU» (SKU repetido), «Anyone with the link can follow a web order» (404 sin leer reservas), «Web orders have their own limit per IP» (teléfonos distintos), «Web order settings are bounded» (suma `WEB_HOLD_PAIRS_LIMIT`) y los requisitos nuevos «Web orders respect a global hold limit», «Reading a web order has its own limit per IP» y «Web orders without the customer IP have their own quota».
- **`shop-catalog-pages`:** el texto del pie, «Preguntar cuándo vuelve» con tilde, la explicación sin reglas de compra y la consulta que no se muestra sin talla (escenario «No size chosen yet»).
