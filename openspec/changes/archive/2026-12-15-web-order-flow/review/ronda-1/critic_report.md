# Goldfish Review Report

**Target:** `openspec/changes/web-order-flow/design.md` (archivo entero, 325 líneas)

Etapa 7, crítica: huecos de diseño, modos de fallo, seguridad, datos personales, estructura del documento y redacción.

Nota de severidad: `egm-design` usó dos etiquetas fuera de la escala, «Minor-Major» (hallazgo de texto libre) y «Minor» (tres hallazgos). Se copian tal cual. En el consolidado, «Minor-Major» se lee como Major (la más alta de las dos) y «Minor» como Nit.

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-design` | completed | Enteros: `design.md`, `contexto_revisores.md`, `specs/web-checkout/spec.md`, persona y estándar. En parte: grep en `services/api/src` (`TRUST_PROXY`, `randomUUID`, `findByIdempotencyKey`). No leídos: `proposal.md`, `tasks.md`, los otros nueve specs, `config.yaml`, `ROADMAP.md`, los `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, `apps/*/src`, `services/api/test`, `openspec/specs`. |
| `egm-structural` | completed | Enteros: `design.md`, `contexto_revisores.md`, persona y estándar. No leídos: todo lo demás (contexto, plan y código). |
| `egm-style` | completed | Enteros: `design.md`, `contexto_revisores.md`, persona. No leídos: todo lo demás. |

Ninguno encontró Blockers. `egm-design` avisa que su hallazgo de IP falsificada pasa a Blocker si no se cierra.

## Prioritized Findings (Blockers -> Major -> Nits)

### Falsificar `X-Forwarded-For` deja sin efecto el límite y permite apartar stock sin tope - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `design.md` líneas 117-118, 221, 292 y 294
* **Discrepancy Description**: El design acepta que la clienta elija su IP si el proxy conserva su `X-Forwarded-For` a la izquierda; Astro toma el primer valor y Traefik (Coolify) añade al final. Rotando IP y teléfonos inventados se pueden apartar todos los pares de un producto cada 30 minutos: el tope de 2 pares es por teléfono y no frena teléfonos distintos. También se puede poner la IP de otra persona y agotarle el cupo (el límite cuenta los 422).
* **Rationale & Recommendation**: Derivar la IP por el extremo derecho de `X-Forwarded-For` o de una cabecera que ponga el proxy, y que `check:proxy` pruebe un `X-Forwarded-For` falso. Añadir un tope global de pedidos `WEB` abiertos o de pares retenidos por SKU, y un contador visible para Atención. Nombrarlo en Risks. Si no se cierra, pasa a Blocker.

### Si falla la lectura de la IP, el límite es uno solo para toda la tienda - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `design.md` líneas 202-203 y 290
* **Discrepancy Description**: Con `clientIp` nulo la tienda no manda `X-Forwarded-For` y la API cuenta la IP de la tienda: 20 pedidos en 10 minutos para todas, sin señal. Un Live o 21 peticiones bloquean la venta.
* **Rationale & Recommendation**: Registrar un aviso cada vez que se envía sin IP, alertar los 429, y decidir si un `clientIp` nulo cuenta aparte con cupo mayor o falla cerrado con mensaje claro.

### Un tercero puede agotar el cupo de un teléfono ajeno - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `design.md` líneas 81, 291 y 294; `specs/web-checkout/spec.md` («A web order requires a name and a WhatsApp number»)
* **Discrepancy Description**: El teléfono no está verificado. Cualquiera pide 2 pares con el número de otra persona, que choca con el tope durante 30 minutos, de forma repetible. El 409 de tope confirma que ese número tiene pares abiertos. Atención ve datos que escribió un extraño y puede escribirle a un tercero.
* **Rationale & Recommendation**: Nombrarlo en Risks. Mitigaciones: el mensaje de tope no dice de quién son los pares; Atención escribe solo cuando la clienta inició el chat; cupo de pedidos por teléfono por hora; aviso de «pedido sin primer mensaje de la clienta».

### Pago hecho sin stock: no hay proceso - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `design.md` líneas 232, 298 y 299
* **Discrepancy Description**: Si la reserva venció y el par se vendió, el pedido queda `EXPIRED` con la clienta ya cobrada. Solo hay una etiqueta en el panel; no se define quién devuelve el dinero ni cómo se registra. Contradice la regla «pagado no vence nunca». Con 30 minutos y cobro manual pasará.
* **Rationale & Recommendation**: Una mitigación mínima en este change: alargar la reserva al tomar el pedido (adelantar de `admin-orders-crm`), o al menos un procedimiento escrito y un aviso destacado para `EXPIRED` con pago anotado.

### `GET /public/orders/:id` no tiene límite de uso - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `design.md` líneas 104 y 211
* **Discrepancy Description**: Pública, `no-store`, varias consultas por llamada y sondeada cada 10 s por pestaña. Se puede cargar la base con ids al azar o repetidos.
* **Rationale & Recommendation**: Un throttler propio y generoso; un id inexistente responde 404 sin leer reservas ni descripciones.

### El enlace público queda en registros y no se revoca - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `design.md` líneas 106, 210, 232 y 295
* **Discrepancy Description**: `/pedido/<id>` queda en los registros del proxy y de la tienda. Cualquiera del panel ve el uuid. No hay forma de revocar un enlace filtrado. El código correlativo revela el volumen de ventas. (El revisor dice que, documentado, baja a Nit porque la vista no tiene datos personales.)
* **Rationale & Recommendation**: Documentar que no se revoca y que los registros lo contienen; pedir que no se guarde la ruta completa de `/pedido/`. Anotar que el código expone el volumen (lo pidió el dueño).

### Datos personales sin ciclo de vida ni limpieza - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `design.md` línea 219 y líneas 294-295
* **Discrepancy Description**: Se guardan nombre y teléfono de quien nunca compró (pedidos basura, rechazados, vencidos, terceros). El pie «solo se usan para tu pedido» promete algo que el design no garantiza: no hay plazo ni borrado, y `customer-accounts` los reutilizará. No se dice qué registros de la API no deben escribir teléfono ni nombre.
* **Rationale & Recommendation**: Una regla de conservación aunque sea manual (anonimizar a quien no tiene pedidos pagados tras N días) o un texto de pie que no prometa más. Decir qué no se escribe en los registros.

### Nombre y teléfono como texto libre en lugares sensibles - Severity: Minor-Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `design.md` líneas 79, 181 y 231 (`chatLink(phone, name, code)`)
* **Discrepancy Description**: El nombre de hasta 80 caracteres no filtra saltos de línea, caracteres de control ni bidireccionales; se muestra en el panel y entra en el texto de `wa.me`.
* **Rationale & Recommendation**: Normalizar el nombre, `encodeURIComponent` en `chatLink` y una prueba.

### Falta una vista de conjunto y alternativas en varias decisiones - Severity: Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `design.md` líneas 41-233 (D2, D4, D5, D6, D9, D10, D11, D12) y antes de la línea 41
* **Discrepancy Description**: El estándar pide evaluación de alternativas. D1, D3, D7, D8 y la nota del proxy en D10 la tienen. No la tienen: D2 (por qué `WEB` y no reutilizar un origen), D5 (por qué una ruta nueva), D6 (límite solo por teléfono o en la tienda), D9, D10 (cookie frente a servidor, `POST` frente a `fetch`, sondeo de 10 s), D11 (sondeo frente a eventos, detalle por URL); D12 solo repite. Además, no hay vista de conjunto antes de las decisiones: el recorrido está al final (línea 279).
* **Rationale & Recommendation**: Cada decisión con «Por qué» y «Alternativa descartada», como D1 y D3. Subir el recorrido con una lista corta de componentes a `## Arquitectura propuesta` antes de `## Decisions`.

### Jerarquía de encabezados y anexos mal anidados - Severity: Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `design.md` líneas 241, 267, 269 y 279
* **Discrepancy Description**: «Ubicación de cada pieza», «Pruebas de contrato por puerto» y «Recorrido…» son `###` como D1-D12 sin ser decisiones. La tabla de ubicación solo cubre la API y lo avisa recién en la línea 267.
* **Rationale & Recommendation**: Pasarlas a `##` (anexos) o titular la tabla «Ubicación en `services/api`».

### Context sin planteamiento propio y con tres cosas mezcladas - Severity: Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `design.md` líneas 3-24
* **Discrepancy Description**: La línea 5 delega la motivación a `proposal.md`. Context junta glosario, 16 viñetas de estado del código y razonamiento de diseño (línea 22).
* **Rationale & Recommendation**: 3 o 4 líneas de problema y objetivo; separar `### Términos` y `### Estado verificado del código`; mover el razonamiento a D10.

### El dueño no puede leer el documento - Severity: Major
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `design.md` líneas 9-24 y D1-D12
* **Discrepancy Description**: Jerga sin explicar: «N+1», «p95», «pg_trgm», «numeración biyectiva», «isla», «lista blanca», «uuid v4 (122 bits)», «Live», «CRM», «vitest», «trust proxy». Las líneas 9-24 son 16 viñetas de archivos y funciones.
* **Rationale & Recommendation**: Un resumen de 6 a 8 líneas sin código sobre lo que cambia para la clienta y el equipo; estado del código a un anexo; explicar «Live» (línea 290); «como las columnas de una hoja de cálculo: A…Z, AA…» en lugar de «biyectiva».

### «Línea» con cuatro sentidos - Severity: Major
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `design.md` líneas 7, 29, 144 y 219
* **Discrepancy Description**: Línea de venta, línea del pedido, línea descrita y la línea del pie.
* **Rationale & Recommendation**: «Recorrido de venta» para los pasos, «línea del pedido» solo para productos, «el texto del pie».

### «Dirección» con tres sentidos - Severity: Major
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `design.md` líneas 101, 118, 193 y 315
* **Discrepancy Description**: URL de una foto, IP o subred, y dirección de entrega.
* **Rationale & Recommendation**: «URL» o «enlace», «IP» y «dirección de entrega».

### «Pares» y «unidades» mezclados - Severity: Major
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `design.md` líneas 112, 199 y 215
* **Discrepancy Description**: «Las unidades se limitan con `maxPairs`» exige saber que `units` son pares.
* **Rationale & Recommendation**: «Pares» en el texto y `units` solo como campo. Reescribir la línea 112.

### «De 72 px a 360 px» es ambiguo - Severity: Major
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `design.md` línea 215
* **Discrepancy Description**: Se lee como un rango de tamaños.
* **Rationale & Recommendation**: «Cada pestaña mide 72 px de ancho en una pantalla de 360 px».

### «Pedido pagado que vence» contradice la regla y «pagado» no está claro - Severity: Major
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `design.md` líneas 298, 299 y 319
* **Discrepancy Description**: «Pagado» se usa también para un pago anotado que se pierde. «El hueco de `orders-reservations`» no se explica. El dueño lo leerá como que se puede perder un pago.
* **Rationale & Recommendation**: «Pago confirmado por el equipo cuya venta no llegó a aplicarse»; explicar el hueco en una frase; decir de forma expresa que contradice la regla y en qué change se corrige.

### Rutas con tres bases distintas - Severity: Major
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `design.md` líneas 9, 11-13, 21 y 267
* **Discrepancy Description**: La línea 9 dice «relativas a la raíz»; la 11 usa `services/api/src/orders/…`, la 13 `orders/domain/…` y la 21 `src/lib/…` de la tienda.
* **Rationale & Recommendation**: Rutas completas, o anunciar la base antes de cada grupo.

### `allowedDomains` incluye `localhost` en producción - Severity: Minor
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `design.md` línea 221
* **Discrepancy Description**: Con `localhost` en la lista, una petición con `Host: localhost` que llegue directo al contenedor se acepta.
* **Rationale & Recommendation**: `localhost` solo en desarrollo; declarar que la tienda no publica puerto fuera del proxy.

### No se dice que la API no es accesible desde internet - Severity: Minor
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `design.md` líneas 118 y 290
* **Discrepancy Description**: El esquema de `TRUST_PROXY` supone que solo la tienda llama a `/public/orders`. Si la API tiene dominio público, el proxy también está en subred confiable y su `X-Forwarded-For` se acepta.
* **Rationale & Recommendation**: Pedir que la API no tenga dominio público, `TRUST_PROXY` lo más estrecho posible, y añadirlo al Migration Plan.

### Repetición por clave sin comprobar el origen - Severity: Minor
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `design.md` líneas 85 y 103
* **Discrepancy Description**: Si una clave y su contenido coinciden con un pedido `STAFF` o `AGENT`, `toPublicOrder` mostraría un pedido que `GetPublicOrder` negaría.
* **Rationale & Recommendation**: Si el repetido no es `WEB`, tratarlo como conflicto de clave, o separar las claves por origen.

### Atributos de las cookies - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `design.md` líneas 199 y 209
* **Discrepancy Description**: `carrito` no declara `httpOnly`, `sameSite` ni `Secure`.
* **Rationale & Recommendation**: Fijar los atributos de las tres cookies, con `Secure` en producción.

### Despacho recibe el contacto - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `design.md` líneas 185 y 187
* **Discrepancy Description**: `GET /orders` da nombre y teléfono también a Despacho.
* **Rationale & Recommendation**: Confirmar que lo necesita; si no, omitirlo para ese rol.

### Orden de «Esperando pago» - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `design.md` línea 181
* **Discrepancy Description**: Los más viejos, que vencen primero, quedan en páginas posteriores.
* **Rationale & Recommendation**: Ordenar `awaiting` por vencimiento ascendente o destacar los que vencen pronto.

### Despliegue por etapas - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `design.md` líneas 305-309
* **Discrepancy Description**: Si se olvida el paso 2 (`TRUST_PROXY`), el despliegue sigue y falla en silencio.
* **Rationale & Recommendation**: El paso 5 como criterio de aceptación explícito antes de anunciar la tienda.

### Falsos encabezados en negrita en D8 y D10 - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `design.md` líneas 150-189 y 195-225
* **Discrepancy Description**: `**Piezas puras**`, `**Páginas.**`, etc. hacen de títulos y no se pueden enlazar.
* **Rationale & Recommendation**: Usar `####`; valorar partir D10.

### Riesgos parciales - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `design.md` líneas 288-301
* **Discrepancy Description**: No hay riesgo de escalabilidad explícito; «Descripciones de líneas» (301) no nombra un modo de fallo; falta el riesgo de enumeración de `GET /public/orders/:id`.
* **Rationale & Recommendation**: Sumar un riesgo de escalabilidad (una instancia de API y un proceso de tienda) y uno del enlace público.

### Duplicaciones - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `design.md` líneas 119, 237, 291 y 318
* **Discrepancy Description**: La regla del límite sin cuenta se repite tres veces; D12 repite la migración de D2; la decisión del dueño no enlaza su fuente.
* **Rationale & Recommendation**: Dejar la regla en D6 y referenciarla; enlazar la fuente.

### Orden de las secciones finales y falta de preguntas abiertas - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `design.md` líneas 313-325
* **Discrepancy Description**: «Diferencias con el roadmap» explica el alcance y va al final. No hay `Open Questions`.
* **Rationale & Recommendation**: Moverla junto a Goals y agregar «Preguntas abiertas» aunque diga «ninguna».

### Idioma mezclado en los encabezados - Severity: Nit
* **Reviewer Lens:** `egm-structural`, `egm-style`
* **Affected Scope:** `design.md` líneas 3, 26, 35, 41, 288, 303 y citas en 118, 185, 289
* **Discrepancy Description**: Encabezados y citas de requisitos en inglés en un texto en español.
* **Rationale & Recommendation**: Si es convención de OpenSpec, dejarlo y avisarlo una vez; si no, unificar.

### `toPublicOrderResponse` sin decisión - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `design.md` línea 259
* **Discrepancy Description**: Aparece en la tabla y en ninguna decisión.
* **Rationale & Recommendation**: Nombrarla en D4 o quitarla.

### Afirmaciones sin evidencia - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `design.md` líneas 189, 296 y 297
* **Discrepancy Description**: «Vende menos de 5 mil Bs al mes», «es rápida», «Fuera de alcance real», «es instantáneo»; «se revisa si pasa de 300 ms» sin quién ni cuándo.
* **Rationale & Recommendation**: Citar la fuente de la cifra o quitarla; quitar «instantáneo» y «fuera de alcance real»; llevar la regla de 300 ms a una tarea de seguimiento con responsable.

### El objetivo del bot sobrepromete - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `design.md` línea 29
* **Discrepancy Description**: «Un bot podrá hacer lo mismo que hoy hace una persona» abarca más que este change.
* **Rationale & Recommendation**: «Las rutas de crear, leer, buscar, confirmar y cancelar quedan disponibles para el bot».

### Frase confusa sobre el 409 de clave - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `design.md` línea 209
* **Discrepancy Description**: «con 409 `ORDER_IDEMPOTENCY_CONFLICT`, con una clave nueva».
* **Rationale & Recommendation**: «Si la API responde 409 `ORDER_IDEMPOTENCY_CONFLICT`, vuelve a pintar la página con una clave nueva».

### Quién actúa tras el pago tardío - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `design.md` línea 232
* **Discrepancy Description**: «Se confirma otra vez» sin sujeto; la viñeta mezcla 8 comportamientos.
* **Rationale & Recommendation**: Partirla en lista y escribir «la persona de Atención vuelve a tocar “Confirmar pago”».

### «Cupo propio» frente a «fuera del límite» - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `design.md` líneas 119, 291 y 318
* **Discrepancy Description**: Dos fórmulas para lo mismo.
* **Rationale & Recommendation**: «No cuenta para el límite por IP; `customer-accounts` le da un cupo por cuenta».

### 30 minutos como valor fijo - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `design.md` línea 294
* **Discrepancy Description**: Sale de `RESERVATION_TTL_SECONDS`, configurable.
* **Rationale & Recommendation**: «30 minutos por defecto».

### Referencias vagas - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `design.md` líneas 193, 199, 221 y 284
* **Discrepancy Description**: «Los cuatro casos de uso existentes», «según las reglas», «ese valor», «arriba de “Esperando pago”».
* **Rationale & Recommendation**: Nombrar los casos de uso, «las reglas de compra», «la IP de la clienta», «en la pestaña “Esperando pago”».

### Nombres cambiantes para lo mismo - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `design.md` líneas 63, 81, 117, 246, 286 y 299
* **Discrepancy Description**: «Pedido de la tienda», «pedido web», «pedido `WEB`», «pedido de siempre»; «cobrar» y «confirmar pago».
* **Rationale & Recommendation**: Fijar «pedido web» y «pedido del personal»; «confirmar el pago».

### Menores de forma - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `design.md` líneas 85, 94 y 154
* **Discrepancy Description**: «Sin N+1», «cualquier mayúscula», «0 da una posición imposible».
* **Rationale & Recommendation**: «Una sola consulta para todo el lote», «sin importar mayúsculas», «0 no coincide con ningún pedido».

## Verificado por `egm-design` en el código

- `randomUUID()` genera los ids de pedido en `place-order.use-case.ts`: el uuid v4 es cierto.
- `TRUST_PROXY` existe en `env.schema.ts` y `configure-http.ts`, con aviso de `X-Forwarded-For` no confiable.
