# Goldfish Review Report

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\orders-reservations\design.md` (líneas 1-673, segunda ronda)

Notación: D:n = línea de `design.md`; T:n = `tasks.md`; OL = `specs/order-lifecycle/spec.md`; SR = `specs/stock-reservations/spec.md`; R:n = `ROADMAP.md`.

## Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-zoom-out` | completed (lectura incompleta, ver el final) |

Veredicto del revisor: listo tras una corrección. La reescritura resolvió casi todo lo de la ronda 1, pero trae un Blocker nuevo (A1) y un Major (A2). El Blocker es una contradicción entre el rango del TTL y la validación de arranque, que impide la prueba de la puerta de 60 s.

## 1. Estado de los puntos de la ronda 1

Estados: resuelto, parcial, no resuelto. Total: 41 resueltos, 3 parciales (M17, M21, M24), 0 no resueltos. Cuatro puntos (M21, M22, M24, M26) se verificaron solo en parte porque el revisor no leyó todos los cuerpos de los specs; ver el final.

### Blockers

| Id | Estado | Líneas que lo muestran |
| --- | --- | --- |
| B1 | resuelto | Reglas de línea (a)/(b) D:233-238; «línea no vendida» D:207; avance monótono D:208; índice único D:99 y D:463; D:319-321; OL:146-156, 443-456 |
| B2 | resuelto | CONFIRMING regla 2 `SALE_NOT_APPLIED` D:257; D:113; OL:253-274, 555-556, 569-571 |
| B3 | resuelto | `holder_ref`/`line_no` D:62; `request_hash` D:63; cierre previo con nulos D:100; D:460-462; T:164 |
| B4 | resuelto | Tarea única 5.6 (T:429-453): puerto, adaptador, fake, caso de uso, contrato y `throwing-deciders` |
| B5 | resuelto | Tareas 0.1-0.4 (T:40-87); D:20 y D:379 (`startApp({env,overrides,beforeInit})`). El camino con TTL=1 está roto, ver A1 |
| B6 | resuelto (descartado con razón escrita) | `onApplicationBootstrap` sigue síncrono: D:20, D:379, T 3.1 (T:223-226) |
| B7 | resuelto | `configureHttp` D:408; T 1.2 (T:109-123); e2e por IP en T 13.2 (T:1010) |

### Majors

| Id | Estado | Líneas que lo muestran |
| --- | --- | --- |
| M1 | resuelto | `SELL` con sentencia propia D:76 y D:14; contrato D:593 |
| M2 | resuelto (descartado en parte con razón escrita) | Generaciones sin límite en vez de 3: D:101, D:128-138, D:613; D:144; SR:158-179. Complejidad: ver N5 |
| M3 | resuelto (descartado con razón escrita) | `enqueueAll` atómico D:71; plazo propio de 120 s D:253, D:343; OL:219-228 |
| M4 | resuelto (descartado con razón escrita) | Se sustituye la matriz por conciliar con el estado real: D:211, D:358 |
| M5 | resuelto | Opción A D:309-315; descarte de la opción B (pool) razonado en D:618 |
| M6 | resuelto | `modify(id, fn, now)` con `FOR UPDATE`, publicación por el `manager`: D:323, D:513 |
| M7 | resuelto | D:395-397, D:653; OL:348-373 |
| M8 | resuelto | D:630-636 |
| M9 | resuelto | Firmas D:65-69, D:497-525; D:491-495; D:451; D:54 y D:556 |
| M10 | resuelto | Reloj a `shared` D:525; contrato D:601; T 1.3 |
| M11 | resuelto | `advisory-locks` D:398; `TRUST_PROXY` D:408, D:487; throttler D:407; T 13.1 |
| M12 | resuelto | D:203; D:362-373; OL:625-670 |
| M13 | resuelto | D:100; OL:551-553; T 12.4 (T:973) |
| M14 | resuelto (descartado con razón escrita) | D:654, D:664-669; `proposal.md` L46-47 |
| M15 | resuelto | D:345-354; OL:577-594 |
| M16 | resuelto | `published.sql.ts` D:405; T 1.5 |
| M17 | parcial | Resuelto: D:380, D:409, D:377, D:376, D:386, D:641. Falta: `OrdersModule` no exporta nada (A2) |
| M18 | resuelto (descartado con razón escrita) | D:334, D:325, D:339, D:640 |
| M19 | resuelto | T 14.8 (T:1140); D:375; OL:672-677 |
| M20 | resuelto | D:98, D:111; SR:116, 123, 210 |
| M21 | parcial (verificado solo en parte) | OL cubre casi cada fila de D:243-257 y D:294-307; cart-codes y stock-reservations no leídos en su cuerpo |
| M22 | resuelto en estructura | Hay MODIFIED en movement-types, product-catalog, stock-command-queue, stock-events y warehouse-stock (por títulos; cuerpos no leídos) |
| M23 | resuelto | OL usa literales entre comillas |
| M24 | parcial (no verificado) | Requisitos nuevos en `stock-command-queue` (L84-121); cuerpo no leído |
| M25 | resuelto | OL:424-445 |
| M26 | resuelto en OL | Valores (120 s, 20 pedidos, 100) y vía de prueba en cada escenario; cart-codes no leído |
| M27 | resuelto | T:6, T:8 |
| M28 | resuelto (con un Nit) | Tareas partidas; 5.6, 12.4 y 14.9 siguen grandes frente al máximo de 2 h de `config.yaml` L64 |
| M29 | resuelto | «Depende de» por tarea; dependencias hacia adelante anotadas T:45, T:67. Ver A1 en T 4.6 |
| M30 | resuelto | T 11.2 (T:879) |
| M31 | resuelto | T 6.4 (T:573-584) |
| M32 | resuelto | T 5.11 (T:507-528) |
| M33 | resuelto | T 6.3 (T:561-571), T 11.9 (T:930-938) |
| M34 | resuelto | Tabla «Cobertura» T:1213-1321 |
| M35 | resuelto | T 14.9 (T:1149), T 15.x |
| M36 | resuelto | T 2.2 (T:204-207) |
| M37 | resuelto | T 2.1 (T:158-171) |

## 2. Diseño contra el roadmap

Resumen de los 24 elementos: 16 construidos como están escritos, 7 construidos distinto y con la razón dicha en «Diferencias con el roadmap», 0 construidos distinto sin decirlo, 1 no construido (dicho como fuera de alcance).

### «Código del carrito» (R:96-104)

| Bullet | Resultado |
| --- | --- |
| Código corto, no adivinable, 24 h (R:98) | Como está escrito: D:406 (40 bits), D:484 |
| Leerlo no lo gasta; se consume al apartar (R:99) | Distinto, dicho: se consume al crear el pedido, D:657 |
| Precio y disponibilidad recalculados al leer (R:100) | Como está escrito: D:409 |
| Límite por IP, tamaño máximo, purga (R:101) | Como está escrito: D:405-411. La purga ocurre al emitir, sin temporizador, y no figura en «Diferencias» (Nit) |
| `ref` aparte, en carrito y pedido (R:102) | Como está escrito: D:412 |
| Código inexistente, vencido o usado (R:103) | Como está escrito: errores 409 por clase, D:451 |
| Demo: el botón abre el simulador (R:104) | No construido, dicho como fuera de alcance: D:658 |

### «Reservas» (R:106-116)

| Bullet | Resultado |
| --- | --- |
| Fila por reserva con vencimiento del servidor (R:108) | Como está escrito |
| 30 min configurable (R:109) | Como está escrito: D:475 |
| Congelar a mano, tope de 24 h (R:110) | Distinto, dicho: D:654, D:655 |
| Prórroga de 30 min con aviso (R:111) | Distinto, dicho: D:654 |
| Tope de 2 pares; carrito entero (R:112) | Distinto, dicho: tope solo para `AGENT`, D:653; carrito entero D:399 |
| Pago sobre reserva vencida (R:113) | Distinto, dicho: D:656 |
| Reserva y respuesta en la misma petición (R:114) | Distinto, dicho: D:652. Omite que tras 5 s responde 202 (D:369-373) |
| Barrido con periodo menor que 60 s (R:115) | Como está escrito: D:126, D:478 |
| Cuatro estados y transiciones (R:116) | Distinto, dicho: siete estados D:651. Transiciones añadidas sin decirlo: cancelar desde `EXPIRED` y `RESERVING` (D:287, D:305) y `EXPIRED`→`PAID` (D:246). Nit |

«Preparado» y «entregado» no se construyen; el roadmap los difiere al piloto (R:116).

### Puerta de salida del Bloque 1 (R:382-389)

| Punto | Resultado |
| --- | --- |
| 50 reservas del último par | Como está escrito; medible: T 14.1 (T:1061-1071) |
| Par devuelto en ≤60 s con el barrido activo | Construido, pero no medible por A1 (T 14.2, T:1075) |
| Tercer par del teléfono; carrito entero | Como está escrito: T 14.3; tope solo `AGENT` en D:653 |
| Código consumido, doble lectura, precio alterado | Como está escrito: T 14.4 |
| Confirmar dos veces: un pago, existencia descontada una vez | Como está escrito: T 14.5 (pasa por `CONFIRMING`, D:651) |
| Pago tardío: aparta o abre un caso | Como está escrito: T 14.6; «caso» es `attentionReason` más evento (D:345), dicho |
| 100 % de pedidos conservan el `ref` | Como está escrito: T 14.7 |
| Contrato por puerto y `pnpm check:full` | Como está escrito: T 14.9 y T 15.6; los 11 puertos de D:589-601 coinciden con OL:730 |

### Lo que los bloques siguientes necesitan y el change no expone ni asigna

- **Bloque 2, agente:** `OrdersModule` no exporta ningún caso de uso (A2). El agente debe llamar a `PlaceOrderUseCase`, `ReadCartUseCase`, `GetOrderUseCase`, `ListOpenOrdersByCustomerUseCase` y `ConfirmPayment` dentro del proceso (D:376), pero D:54 y T 11.9 (T:932) solo exportan `inventory` y `customers`. D:638-643 no lo asigna.
- **Bloque 2, canal:** nada guarda de qué conversación salió un pedido. Es del canal, pero no está anotado.
- **Bloque 3, tienda:** reenviar `X-Forwarded-For` y fijar `TRUST_PROXY` en producción dependen de `production-deploy` (D:408); D:642 no lo menciona (Nit).
- **Bloque 4, panel:** falta anotar que `freezeAll` toma su plazo solo de `RESERVATION_SETTINGS` (D:120) y que una `FROZEN` vigente «no mueve su plazo» (D:111); el congelamiento manual de 24 h tendrá que cambiar ambas reglas. D:640 asigna el tope de 24 h pero no ese cambio. D:640 asigna el índice de la lista pero no la consulta de listado, que `proposal.md` L49 difiere al bloque 4.

## 3. Hallazgos nuevos

### A1. `RESERVATION_TTL_SECONDS=1` no puede arrancar; el punto de 60 s de la puerta no se puede medir - Severity: Blocker
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** D:142, D:343, D:475, D:481, D:489; T:53, T:93, T:100, T:338, T:598, T:993, T:1075, T:1320; SR:131, SR:139, SR:182
* **Discrepancy Description**: D12 exige `ORDER_RESERVING_TIMEOUT_SECONDS < RESERVATION_TTL_SECONDS` o la API no arranca (D:489; T:93). El mínimo de `ORDER_RESERVING_TIMEOUT_SECONDS` es 5 (D:481; T:100), así que el TTL mínimo efectivo es 6, pero el rango declarado del TTL es 1 a 86400 (D:475; SR:182). `startApp({env})` hace `envSchema.parse` (T:53) con el `.superRefine` de T 1.1, así que toda prueba con TTL=1 lanza antes de compilar el módulo. Afectadas: T 4.6, T 6.6, T 12.7, T 14.2 (la puerta de 60 s), SR:131 y SR:139. D:142 dice que la puerta usa TTL=1, y esa misma línea dice que las pruebas que vencen un pedido ya apartado usan el reloj inyectado; T 12.7 lo contradice, y D:343 repite que bajar el TTL no lo dispara.
* **Rationale & Recommendation**: Elegir una: (a) subir el mínimo del TTL a 6 en D12, SR:182 y T 1.1 y dar a esas pruebas TTL=6 con `ORDER_RESERVING_TIMEOUT_SECONDS=5`; (b) bajar el mínimo de `ORDER_RESERVING_TIMEOUT_SECONDS` a 1 y usar TTL=2. Con TTL=6, T 14.2 sigue midiendo el peor caso, porque la medida corre desde `expiresAt`.

### A2. `OrdersModule` no exporta nada - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** D:54, D:376, D:561-564, D:638-643; T:617, T:932
* **Discrepancy Description**: T 11.9 solo registra proveedores. D:54 enumera exportaciones de otros dos módulos y ninguna de `orders`; la «Ubicación» de `orders` (D:561-564) tampoco. El agente del bloque 2 no podrá llamar a los casos de uso de pedidos. Deja M17 en parcial.
* **Rationale & Recommendation**: Declarar la lista de exportaciones de `OrdersModule` en D1 y en T 11.9, con una comprobación `Reflect.getMetadata('exports', …)` como en T:617.

### N1. Encabezado cortado en el barrido - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** D:130-131
* **Discrepancy Description**: El encabezado «`SweepDueReservationsUseCase`:» queda cortado por el párrafo «Estado del vencimiento»; la lista numerada empieza después.
* **Rationale & Recommendation**: Reordenar.

### N2. Dos numeraciones de las reglas de `RESERVING` - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** D:248-253, D:299, D:339; OL:158, OL:193
* **Discrepancy Description**: La tabla tiene 6 reglas; OL las nombra «Primera… Cuarta»; D:299 y D:339 dicen «regla 5» y «regla 3». No se puede mapear una numeración con la otra.
* **Rationale & Recommendation**: Usar una sola numeración.

### N3. T 11.10 no dice qué timeout hereda - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** T:943
* **Discrepancy Description**: El caso con el barrido encendido espera `RESERVING_TIMEOUT` con `status_since` 10 s atrás; con el valor por defecto de 120 s la aserción no pasa, y no dice si hereda `ORDER_RESERVING_TIMEOUT_SECONDS=5`.
* **Rationale & Recommendation**: Fijar el valor en la tarea.

### N4. El índice parcial no sirve a `findForReconciliation` - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** D:467, D:516, D:343
* **Discrepancy Description**: El índice `(id) WHERE status <> 'PAID'` no sirve al filtro `status_since`; cada pasada recorre todos los pedidos cancelados, rechazados y vencidos antiguos, sin purga. El cursor vive en memoria.
* **Rationale & Recommendation**: Corregir ahora, aunque el volumen es pequeño.

### N5. `NOT_DUE` añade complejidad que el propio diseño no justifica - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** D:101, D:140
* **Discrepancy Description**: D:140 admite que `NOT_DUE` solo ocurre si el reloj del procesador va atrás del barrido, pero alimenta las generaciones 1-3 más 10 minutos. Las generaciones se justifican por `PROCESSING_FAILED` (D:101).
* **Rationale & Recommendation**: Quitar `NOT_DUE` del mecanismo y dejar solo `failed()` y `deferExpiry`.

### N6. Detalle de implementación en el diseño - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** D:394, D:375, D:20
* **Discrepancy Description**: El `INSERT … ON CONFLICT … RETURNING id`, la fórmula del p95 y el detalle de `startApp` siguen en el diseño. Es el N9 de la ronda 1, no resuelto.
* **Rationale & Recommendation**: Moverlos a las tareas.

### N7. «Diferencias con el roadmap» incompleta - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** D:651-656, D:287, D:305, D:246
* **Discrepancy Description**: No menciona que tras 5 s responde 202 ni las transiciones extra de cancelar desde `EXPIRED` y `RESERVING` ni `EXPIRED`→`PAID`. Tampoco la purga al emitir (R:101).
* **Rationale & Recommendation**: Añadirlas a la sección.

Desglose de hallazgos nuevos: 1 Blocker, 1 Major, 7 Nits.

## 4. Comprobaciones de código

- `NS_ENQUEUE` y `NS_PROCESS` siguen en `services/api/src/inventory/infrastructure/persistence/inventory.rows.ts:108-109` (D:16, T 1.4).
- `CANDIDATES` ordena por `seq` y filtra `available_at` después (`typeorm-stock-processing.adapter.ts:33-36`), como describen D:12 y D:100.
- La migración `1794400000003-CreateStockCommands.ts:28` fija `CK_stock_commands_quantity >= 0`, compatible con las unidades de `RELEASE`/`EXPIRE`.
- `envSchema` no se usa con `.shape`, `.extend`, `.pick` ni `.partial` fuera de `parse`, así que añadir `.superRefine` (T:93) no rompe otros usos.
- Las demás afirmaciones del diseño sobre código (D:9-28) no se volvieron a comprobar; la ronda 1 las verificó.

## 5. Archivos leídos por el revisor

Leídos completos:
- `openspec/changes/orders-reservations/design.md` (L1-673)
- `openspec/changes/orders-reservations/review/ronda-1/consolidated_review_report.md`
- `openspec/changes/orders-reservations/proposal.md`
- `openspec/config.yaml`
- `openspec/changes/orders-reservations/specs/order-lifecycle/spec.md` (L1-735)

Leídos en parte:
- `openspec/ROADMAP.md`: L83-157 y L365-484 (las secciones pedidas).
- `tasks.md`: L1-228; L429-453; L507-529; L561-598; L877-882; L930-945; L970-978; L1007-1012; L1057-1156; L1213-1321; L1620-1644; el resto por grep de encabezados y de «Depende de».
- `specs/stock-reservations/spec.md`: L120-199 más grep de títulos.
- `specs/cart-codes/spec.md`: solo títulos de requisito.
- Deltas de `stock-command-queue`, `stock-events`, `warehouse-stock`, `movement-types` y `product-catalog`: solo existencia y títulos.

No leídos:
- `services/api/ARCHITECTURE.md`
- `specs/customer-registry/spec.md`
- Cuerpo de `cart-codes/spec.md`
- `specs/stock-reservations/spec.md` L1-119 y L199-fin

Por eso M21, M22, M24 y M26 están verificados solo en parte. Conviene una pasada sobre `cart-codes/spec.md`, `stock-reservations/spec.md` y los deltas antes de cerrar la ronda.
