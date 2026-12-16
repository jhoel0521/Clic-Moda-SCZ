# Goldfish Review Report

**Target:** `openspec/changes/web-order-flow/design.md` (archivo entero, 325 líneas)

Etapa 5, vista general. Pregunta: ¿el plan resuelve lo que pidió el dueño con el menor trabajo posible? ¿Qué sobra, qué falta y qué alternativa más simple existe?

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-zoom-out` | completed | Enteros: `design.md`, `proposal.md`, `contexto_revisores.md`, persona y estándar. En parte (solo Grep): `services/api/src`, `tasks.md` (líneas 288 y 296). No leídos: el resto de `tasks.md`, `specs/`, `openspec/specs/`, `config.yaml`, `ROADMAP.md`, los `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, `services/api/test`, `apps/shop/src`, `apps/admin/src`. |
| `egm-inventive-catalyst` | completed | Enteros: `design.md`, `contexto_revisores.md`, persona y estándar. No leídos: `proposal.md`, `tasks.md`, `specs/`, `config.yaml`, `ROADMAP.md`, los `AGENTS.md`, `ARCHITECTURE.md`, `.ux/` y todo el código. |

Ninguno de los dos encontró Blockers.

## Prioritized Findings (Blockers -> Major -> Nits)

### El pedido pagado puede vencer y eso rompe una regla del dueño - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** `design.md` líneas 298-299
* **Discrepancy Description**: El dueño dijo que un pedido pagado no vence nunca y que su par no se vuelve a vender. El design lo deja como riesgo conocido («Se corrige en un change posterior»): la clienta puede pagar y ver «Venció el apartado».
* **Rationale & Recommendation**: Que el dueño decida sabiéndolo. Si acepta el hueco, el plan lo dice como excepción explícita a su regla y no como riesgo. Alternativa: una tarea mínima en este change para que confirmar el pago de un `RESERVED` congele o extienda la reserva.

### Altura equivocada: el design baja a firmas, regex, SQL y notas de pruebas - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (Major), `egm-inventive-catalyst` (Nit)
* **Affected Scope:** `design.md` líneas 9-24 («Estado verificado», en especial 22 y 24), D8 (150-183), D10 (197-223)
* **Discrepancy Description**: El design fija funciones puras con firma (`toE164Bo`, `clientIp(read)`, `earliestActiveExpiry`, `publicPhoto`), expresiones regulares, nombres de cookie, tiempos, el SQL de los filtros, el formato `Intl` y cómo se arma el contenedor de pruebas de Astro. Es detalle de tarea y envejece mal.
* **Rationale & Recommendation**: Dejar en el design puertos, flujo de datos, decisiones con su alternativa descartada y riesgos. Mover firmas finas, SQL y notas de `experimental_AstroContainer` a `tasks.md` o a un anexo.

### Sobra la búsqueda por posición - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `design.md` D8 línea 154 y D1
* **Discrepancy Description**: El dueño pidió buscar por código y `a12` ya lo cubre `OrderCode.parse`. Un número suelto de 1 a 4 dígitos que coincide con la posición en todas las series es ambiguo y suma una rama al clasificador, al SQL, al fake y al contrato.
* **Rationale & Recommendation**: Quitar `kind: 'position'`. Un número de 1 a 4 dígitos se trata como teléfono parcial o como texto.

### Dos puertos de lectura casi sobre las mismas tablas - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `design.md` D7 (121-146) y D8 (148-189)
* **Discrepancy Description**: `LineDescriptionsPort` y `OrderDeskReader`, cada uno con adaptador SQL, fake y contrato doble, más `DescribeOrderLinesUseCase`: seis piezas de prueba para leer casi las mismas tablas.
* **Rationale & Recommendation**: Un solo puerto de lectura con `list(filter)` y `describe(variantIds)`, o que `list` devuelva ya las líneas descritas en su `json_agg` y `describe` quede para el detalle y la vista pública. Si se mantienen dos puertos, justificarlo con una razón distinta al precedente.

### Mucha maquinaria para la IP y el origen detrás del proxy; `check:proxy` sobra - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`, `egm-inventive-catalyst`
* **Affected Scope:** `design.md` D6 (116-118) y D10 (221-223)
* **Discrepancy Description**: `allowedDomains` desde `SITE_URL`, `ARG` en el Dockerfile, `client-ip.ts`, `locals.clientIp`, `X-Forwarded-For` reenviado, `TRUST_PROXY`, `testLocals`, `setCookies` y el script `check:proxy` con una API falsa y tres comprobaciones. Es la parte más cara y frágil del change.
* **Rationale & Recommendation**: Mantener `allowedDomains` (sin él hay 403 en producción). Quitar `check:proxy` o reducirlo a la comprobación manual del paso 5 del Migration Plan más una prueba unitaria de la configuración `security`. Coste aceptado: la falla del cableado se vería en el despliegue. Valorar con el dueño si el tope por teléfono y un límite por IP más laxo bastan para el volumen real.

### La cookie `ultimo_pedido` no la pidió el dueño - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `design.md` línea 209 (y 318); `tasks.md` líneas 288 y 296
* **Discrepancy Description**: Cookie de 7 días con el id del pedido (el enlace secreto) y estado vacío «Ver tu pedido». El propio design (línea 318) asigna «el último pedido de ese navegador» a `customer-accounts`.
* **Rationale & Recommendation**: Quitar la cookie y el estado vacío de este change, o justificar por qué la clienta que cierra la pestaña la necesita. El código y el chat de WhatsApp ya le sirven si pierde el enlace.

### El SKU como nombre de la variante agrega un paso entero - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** `design.md` D3 (63-97, en especial 80-87) y línea 209
* **Discrepancy Description**: Como el catálogo público no expone el id de variante, hay que sumar `variantIdsBySku` al puerto, su contrato y su SQL, traducir errores de `lines[i].variantId` a `lines[i].sku`, y cuidar el orden respecto a la repetición por clave y las mayúsculas de `citext`.
* **Rationale & Recommendation**: Exponer `variantId` en la variante del catálogo público (no es secreto) y usarlo en la cookie y en el pedido. Se eliminan `variantIdsBySku`, los pasos 2 y 4 de D3 y sus casos de contrato. Coste: cambia la respuesta y los specs del catálogo.

### Códigos de tres letras son especulativos - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`, `egm-inventive-catalyst`
* **Affected Scope:** `design.md` D1 líneas 47-53 y Risks línea 296
* **Discrepancy Description**: Se diseña la numeración biyectiva hasta tres letras y luego se aclara que esos códigos no se buscan. Son casi 6 millones de pedidos.
* **Rationale & Recommendation**: Limitar a 1 o 2 letras y lanzar un error de dominio después de `ZZ-9999`. Quita la rama, su riesgo y sus pruebas.

### Caso de uso y controlador propios solo para tres números de configuración - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`, `egm-inventive-catalyst`
* **Affected Scope:** `design.md` D5 líneas 108-112
* **Discrepancy Description**: `GetCheckoutRulesUseCase`, su controlador y `checkout-rules.ts` en la tienda solo para `maxPairs`, `maxLines` y `holdSeconds`, sin lógica.
* **Rationale & Recommendation**: Un controlador que lea `OrderSettings` sin caso de uso, o sumar los tres campos a la ruta pública de ajustes que la tienda ya lee con caché de 15 s, si existe.

### Refactor del proxy del panel y `orders:read` - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`, `egm-inventive-catalyst`
* **Affected Scope:** `design.md` D11 línea 230 (y 229)
* **Discrepancy Description**: Mover `isMedia` y `allowed` a `proxy-paths.ts` es un refactor para poder probar. `orders:read` para los tres roles no restringe nada.
* **Rationale & Recommendation**: Agregar `orders` a `ALLOWED` y probar la regla en su sitio o en la e2e del panel. Usar solo `orders:write`.

### `PAIR_CAPPED_SOURCES` e `isPairCapped` para una sola condición - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `design.md` D2 línea 59
* **Discrepancy Description**: Una constante y una función pura para `source !== 'STAFF'`.
* **Rationale & Recommendation**: Dejar la condición en el caso de uso con un comentario, o solo la constante.

### Dos formas de foto para la misma línea - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `design.md` D4 línea 101 y D9 línea 193
* **Discrepancy Description**: La vista pública da `{ alt, thumb, card }` y la del personal `{ id, revision }`; `publicPhoto` existe solo por esa diferencia.
* **Rationale & Recommendation**: Una sola forma (`{ id, revision, alt }`) y que cada cliente arme su dirección, o aceptar la diferencia de forma explícita.

### La traducción `variantId` → `sku` se puede evitar validando antes - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `design.md` D3 paso 4 (línea 82)
* **Discrepancy Description**: El paso 4 solo renombra campos de error.
* **Rationale & Recommendation**: Validar repetidos y existencia por SKU en el paso 2, así el delegado no ve esos errores.

### Sondeo en vivo de la página de la clienta - Severity: Nit
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** `design.md` línea 211 (`order-live.ts`)
* **Discrepancy Description**: El dueño no lo pidió y ya existe el enlace «Actualizar estado», que funciona sin JavaScript.
* **Rationale & Recommendation**: Dejar el sondeo para después.

### Despacho en la lista y el panel cuando el paso 7 queda fuera - Severity: Nit
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** `design.md` líneas 187, 233 y 315
* **Discrepancy Description**: Se diseñan el rol `DESPACHO` en la lista, `onlyPaid`, la pestaña «Pagados» y los permisos aunque Despacho no use nada todavía.
* **Rationale & Recommendation**: Es barato porque `GET /orders/:id` ya lo hace así, pero sobra si Despacho no lo usa aún.

## Notas sin severidad

- `egm-zoom-out`: nada del flujo del dueño falta. Conviene que el dueño sepa que en un Live una IP móvil compartida puede bloquear compras reales y que la única válvula es subir `WEB_ORDER_LIMIT` (Risks línea 291).
- `egm-inventive-catalyst`: no hay un falso compromiso técnico de fondo; no propone patrones TRIZ.
- Ninguno de los dos verificó las afirmaciones del design sobre el código de la tienda y del panel.
