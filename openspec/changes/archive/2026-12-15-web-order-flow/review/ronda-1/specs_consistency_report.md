# Goldfish Review Report

**Target:** `openspec/changes/web-order-flow/specs/*/spec.md` (los 10 specs delta, enteros, leídos como un conjunto)

Pasada extra, specs. Preguntas: ¿los escenarios se pueden construir y probar tal como están? ¿Algún requisito contradice a sus escenarios, a `design.md`, a `proposal.md` o a un spec vigente? ¿Cada `MODIFIED` copia el requisito anterior entero?

Abreviaturas: `DS` = `specs/order-desk/spec.md`; `AO` = `specs/admin-orders/spec.md`; `SK` = `specs/shop-checkout/spec.md`; `WC` = `specs/web-checkout/spec.md`; `SCP` = `specs/shop-catalog-pages/spec.md`; `SPI` = `specs/shop-product-inquiry/spec.md`; `OC` = `specs/order-codes/spec.md`.

Cuando dos revisores dieron severidades distintas al mismo hallazgo, el título lleva la más alta y la línea «Reviewer Lens» dice la de cada uno.

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-design` | completed | Enteros: los 10 specs delta, `proposal.md`, `design.md`, `tasks.md`, `contexto_revisores.md`, specs vigentes `shop-catalog-pages`, `shop-product-inquiry` y `warehouse-admin`, estándar y persona. En parte: `openspec/specs/order-lifecycle/spec.md` (le faltan las líneas 527-596), `env.schema.ts`, `place-order.use-case.ts`, `order-request.ts`, `customer-directory.port.ts`, `customer-registry` y `staff-auth` (solo grep). No leídos: `config.yaml`, `ROADMAP.md`, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, `services/api/test`, `apps/*/src` (salvo `InquiryCta.astro` y `product-page.test.ts`), el resto de specs vigentes. |
| `egm-structural` | completed | Enteros: los 10 specs delta, `proposal.md`, `design.md`, `tasks.md`, `contexto_revisores.md`, specs vigentes `order-lifecycle`, `shop-catalog-pages` y `shop-product-inquiry`, estándar y persona. En parte: `openspec/specs/warehouse-admin/spec.md` (líneas 1-80, donde está el requisito modificado); grep en `env.schema.ts`, `order.errors.ts`, `register-customer.use-case.ts`, adaptadores del directorio y el resto de `openspec/specs/`. No leídos: `config.yaml`, `ROADMAP.md`, los `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, `apps/*/src`, `services/api/test`. |

## Comprobaciones que pasaron

- Los dos revisores compararon cada `MODIFIED` con el spec vigente: `order-lifecycle` (los tres requisitos, con el `RENAMED` antes del `MODIFIED`), `shop-catalog-pages` (cinco requisitos), `shop-product-inquiry` y `warehouse-admin` copian todos sus escenarios anteriores.
- Los dos recalcularon los códigos de `order-codes` (79992 → `H-9999`, 79993 → `J-0001`, 239976 → `Z-9999`, 239977 → `AA-0001`, 249976 → `AB-0001`, 10000 → `B-0001`, 19998 → `B-9999`): correctos.
- Valores por defecto `{ maxPairs 2, maxLines 10, holdSeconds 1800 }` coinciden con `env.schema.ts`; `PAIR_LIMIT_EXCEEDED` es 409; `customer-registry` respalda que se conserve el nombre conocido.
- Formato de encabezados correcto; cada requisito tiene al menos un escenario.

## Prioritized Findings (Blockers -> Major -> Nits)

### Despacho con `group=awaiting`: el escenario y el design se contradicen - Severity: Blocker
* **Reviewer Lens:** `egm-design` (Blocker), `egm-structural` (Major)
* **Affected Scope:** `DS` líneas 28-37 («Dispatch asks for awaiting orders»); `design.md` D8 línea 181; `tasks.md` 3.5 (línea 111) y 5.2 (línea 200)
* **Discrepancy Description**: D8 define `awaiting` como `status IN ('RESERVING','RESERVED','CONFIRMING')` y dice que `onlyPaid` «suma `status = 'PAID'`». Es un AND y da siempre vacío. El escenario espera la lista de los `PAID`. Las tareas 3.5 y 5.2 exigen ese escenario: quien sigue el design falla la prueba, y la regla de `tasks.md` línea 13 lo obliga a parar.
* **Rationale & Recommendation**: Con `onlyPaid` se ignora `group` y el filtro es solo `status = 'PAID'` («pida el grupo que pida»). Corregir D8, `InMemoryOrderDeskReader` y el requisito «Dispatch only lists paid orders»; ajustar 3.5 y 5.2 y sumar un caso con `group=attention` para Despacho.

### «Confirm a reserved order» depende de la temporización - Severity: Major
* **Reviewer Lens:** `egm-design` (Major), `egm-structural` (Major)
* **Affected Scope:** `AO` líneas 50-54; `tasks.md` 9.4 y 9.5
* **Discrepancy Description**: El escenario exige ver «Confirmando…» y luego «Pagado», pero «Confirmando…» solo aparece con 202. Con la cola encendida la API espera hasta 5 s y suele responder 200 `PAID`. En Playwright (9.5) el escenario es inestable. El requisito de la línea 50 dice «hasta que el pedido deje `RESERVING` y `CONFIRMING`» (debe ser «deje de estar en `RESERVING` o `CONFIRMING`») y le falta el tope de 30 s y el texto «Sigue confirmando; revisa en un momento» de D11.
* **Rationale & Recommendation**: Cambiar el WHEN a «la API responde 202 y después `PAID`» y sumar un escenario con 200 directo. Llevar al requisito el tope de 30 s y su texto. En 9.5, Playwright solo exige «Pagado».

### El botón de consulta tiene dos reglas que se pisan - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `SCP` delta línea 63; spec vigente `shop-product-inquiry` («No size chosen», «Sold out»); `apps/shop/src/pages/product-page.test.ts` línea 152; `tasks.md` 8.7
* **Discrepancy Description**: El delta dice que sin talla la acción principal es «Elige tu talla» y «Consultar por WhatsApp» es secundaria. El spec vigente, que el change no modifica, dice que sin talla el botón de consulta está deshabilitado con un texto, y que con todo agotado dice «Preguntar cuando vuelve». No queda dicho qué se pinta junto a «Elige tu talla» ni si «Preguntar cuando vuelve» es principal o secundaria. Además la prueba actual usa «Preguntar cuándo vuelve» con tilde.
* **Rationale & Recommendation**: Sumar a `shop-product-inquiry` un `MODIFIED` de «The inquiry button…» que copie sus 5 escenarios y diga: con todo agotado, «Preguntar cuando vuelve» es la principal y no hay botón de agregar; sin talla, la secundaria se muestra deshabilitada con su texto o se oculta (elegir una). Unificar la ortografía.

### `DS` línea 10 contradice a la línea 93 - Severity: Nit
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** `DS` líneas 10 y 93
* **Discrepancy Description**: La línea 10 dice que `awaiting` es el grupo si no llega ninguno; la 93 y D8 dicen que con `q` y sin `group` se busca en todos.
* **Rationale & Recommendation**: Línea 10: «si no llega ninguno y no hay `q`».

### Parámetros de la URL y pestaña activa durante una búsqueda - Severity: Nit
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** `AO` líneas 10 y 31-36
* **Discrepancy Description**: No se nombran `grupo` y `q` (D11 y 9.3 sí). No se dice qué pestaña aparece activa al buscar sin grupo ni que el panel no manda `group` al buscar.
* **Rationale & Recommendation**: Nombrar `grupo` y `q` en el requisito y sumar un escenario: con búsqueda y sin pestaña elegida, ninguna pestaña activa o «Todos».

### «Una línea por par pedido» - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `SK` línea 102
* **Discrepancy Description**: Los escenarios (104-110) y D10 usan una línea por línea del pedido, con «(2 pares)».
* **Rationale & Recommendation**: «Una línea por línea del pedido».

### Escenarios que dicen 201 sin decir que la cola está encendida - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `WC` líneas 12-22; `SK` «Order without stock» (60-62)
* **Discrepancy Description**: En las e2e por defecto crear responde 202 (`ORDER_SETTLE_WAIT_MS=0`).
* **Rationale & Recommendation**: Agregar «con la cola y el despachador encendidos», como hace el spec vigente de `order-lifecycle`.

### Límite por IP con «7 pedidos válidos» de un solo teléfono - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `WC` líneas 124-126
* **Discrepancy Description**: Con un teléfono, el tope de 2 pares frena antes de 6.
* **Rationale & Recommendation**: «De teléfonos distintos» (5.6 ya lo hace).

### «Abrir chat» sin regla para el nombre - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `AO` líneas 83-88
* **Discrepancy Description**: No dice qué hacer si `customer.name` es nulo (pedidos `STAFF`) ni si el nombre es el de la clienta o el de quien recibe.
* **Rationale & Recommendation**: Fijar una regla: quien recibe, si falta la clienta, y sin nombre «Hola, te escribimos por tu pedido A-0012».

### Errores al confirmar incompletos - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `SK` líneas 64-65 (y 36)
* **Discrepancy Description**: Faltan en la lista el 409 `ORDER_IDEMPOTENCY_CONFLICT`, el 422 en `lines` (D5) y el 422 en `deliveryMode` o `ref`.
* **Rationale & Recommendation**: Una línea genérica: «otro 422 o 5xx se muestra en palabras y conserva lo escrito».

### El sobre de la lista y la forma del contacto no se nombran; falta `number` en la fila - Severity: Nit
* **Reviewer Lens:** `egm-structural` (sobre), `egm-design` (`number`)
* **Affected Scope:** `DS` líneas 103-104; `OC` línea 48
* **Discrepancy Description**: No se nombran `items`, `total`, `page`, `pageSize` ni `contact`. `OC` dice que las respuestas del personal llevan `code` junto al `number`, pero la fila de la lista no incluye `number`.
* **Rationale & Recommendation**: Nombrarlos en el spec y sumar `number` a la fila, o quitar «listar» de la frase de `OC`.

### «What is stored» dice que solo se guarda el código - Severity: Nit
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** `SPI` delta líneas 8-10
* **Discrepancy Description**: Con carrito y `ultimo_pedido` el navegador guarda también esas cookies (una con el id del pedido).
* **Rationale & Recommendation**: «Lo único que se recuerda para medir es ese código», o nombrar las dos cookies.

### «Preguntar cuando vuelve» frente a «Preguntar cuándo vuelve» - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `SCP` línea 36; `tasks.md` 8.7
* **Discrepancy Description**: Una prueba de texto exacto fallaría.
* **Rationale & Recommendation**: Unificar.

### `noindex` y `no-store` de `/carrito` no están en D10 - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `specs/shop-cart/spec.md` líneas 79-88; `design.md` D10
* **Discrepancy Description**: D10 lo dice para `/pedido/<id>`, no para `/carrito`; solo 8.3 lo menciona.
* **Rationale & Recommendation**: Sumarlo a D10.

### `holdUntil` puede dar formato de 12 horas - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `SK` líneas 129-133; `design.md` línea 205
* **Discrepancy Description**: `Intl.DateTimeFormat('es-BO', { hour: '2-digit', minute: '2-digit' })` puede dar «03:40 p. m.» según el ICU de Node.
* **Rationale & Recommendation**: Agregar `hourCycle: 'h23'`.

### Riesgos no nombrados: 409 que revela teléfonos y pago tardío que vuelve a «Pagar» - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `SK` líneas 67-69 y 101-103; `design.md` Risks
* **Discrepancy Description**: El 409 `PAIR_LIMIT_EXCEEDED` anónimo deja averiguar qué teléfonos tienen 2 pares apartados (lo frena el límite por IP). Un pedido que vuelve a `RESERVED` por pago tardío muestra «Pagar por WhatsApp» porque la vista pública no expone `PAYMENT_TO_CONFIRM`.
* **Rationale & Recommendation**: Una línea en Risks para cada uno.

### Despacho «sin acciones» frente a «Abrir chat» - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `AO` línea 102; `proposal.md` línea 16; `specs/warehouse-admin/spec.md` línea 22
* **Discrepancy Description**: `AO` da a Despacho «Abrir chat»; la propuesta dice «sin acciones».
* **Rationale & Recommendation**: Decir «sin acciones que cambien el pedido» o quitar «Abrir chat» a Despacho. Decisión del dueño.

### Qué hace el panel tras un 409 - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `AO` líneas 60-62; `design.md` D11; `tasks.md` 9.4
* **Discrepancy Description**: El escenario dice «muestra su estado actual» y el 409 no trae el pedido.
* **Rationale & Recommendation**: Añadir «vuelve a leer `GET /orders/:id`» a D11 y 9.4.

### Códigos después de `ZZ-9999` no están en el spec - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `OC` líneas 10 y 33; `design.md` D1; `tasks.md` 1.1
* **Discrepancy Description**: El spec termina en `ZZ`; design y tarea definen tres letras después.
* **Rationale & Recommendation**: Una frase en el spec: «después de `ZZ-9999` el código sigue con tres letras y no se lee como código».

### «Sin stock» para cualquier `REJECTED` - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `SK` líneas 87 y 97-99
* **Discrepancy Description**: `REJECTED` también puede venir de `PROCESSING_FAILED` o `LINE_ALREADY_HELD`.
* **Rationale & Recommendation**: Texto neutro («No pudimos apartar tus pares, no se te cobró nada») o aceptar la simplificación por escrito.

### Explicación del cierre sin reglas de compra - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `SCP` delta líneas 49-58; `design.md` D10
* **Discrepancy Description**: Si `checkoutRules()` da `null`, no hay escenario ni texto.
* **Rationale & Recommendation**: «Sin reglas, la explicación omite el tiempo».

### Escenarios de la tienda sin prueba automática - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `specs/shop-cart/spec.md` línea 95; `SCP` líneas 42-43 y 47; `tasks.md` 8.9 y 8.10
* **Discrepancy Description**: Las medidas a 360/390 px solo se revisan a ojo (la tienda no tiene Playwright). «Cross-site → el carrito no cambia» no lo comprueba 8.9.
* **Rationale & Recommendation**: Decir en 8.10 que son revisión manual y sumar a `check:proxy` que la cookie del carrito no cambia.

### Comportamiento de Astro sin verificar - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `design.md` líneas 22 y 221
* **Discrepancy Description**: `apps/shop/node_modules` no estaba instalado para el revisor; lo cubre `check:proxy` (8.9).
* **Rationale & Recommendation**: Sin cambio; queda a cargo de 8.9.

## Notas sin severidad

- `egm-structural`: el spec vigente `shop-catalog-pages` ya tenía una inconsistencia previa (en un lugar la talla agotada no se muestra; en otro se muestra desactivada con «Agotada»). No es de este change.
