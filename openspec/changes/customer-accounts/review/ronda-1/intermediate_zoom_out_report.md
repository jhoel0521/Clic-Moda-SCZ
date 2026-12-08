# Goldfish Review Report

**Target:** `openspec/changes/customer-accounts/design.md` (entero) más `zoom_out_report.md`, `comprehension_report.md` y `critic_report.md` de esta ronda

Etapa 8, vista general intermedia. Pregunta: con lo que encontraron las etapas 5, 6 y 7, ¿sigue en pie la idea general? ¿Encaja en la hoja de ruta y en el orden de los dos planes?

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-zoom-out` | completed | Enteros: persona, estándar, `design.md`, los tres informes, `ROADMAP.md`. En parte (búsquedas): `web-order-flow/design.md`, `proposal.md` y `tasks.md`; `customer-accounts/proposal.md`. No leídos: `contexto_revisores.md`, `config.yaml`, `AGENTS.md`, `ARCHITECTURE.md`, `tasks.md` y specs del plan, `openspec/specs`, `.ux/`, código, el paquete. |

Veredicto del revisor: no hay Blocker. La idea sigue en pie: separar a la clienta del personal está bien resuelto (D1, D3, D5) y el orden `web-order-flow` primero y `customer-accounts` después es coherente. Antes de la ronda 2 hacen falta tres cosas: decidir con el dueño el alcance de «conectar Google» y «crear contraseña», cerrar el plan de abuso y de privacidad, y alinear el roadmap.

## Prioritized Findings (Blockers -> Major -> Nits)

### El roadmap no recoge este change ni `web-order-flow` - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (hallazgo 8, el único nuevo de esta etapa)
* **Affected Scope:** `openspec/ROADMAP.md` líneas 18, 259-269 y 331; `design.md` línea 483; `tasks.md` 12.3
* **Discrepancy Description**: el roadmap sigue diciendo «Fuera de alcance» (línea 18) y «se estaciona» (línea 331). No menciona `web-order-flow` (0 coincidencias), y la tabla «Frentes y changes» no tiene fila para la compra web ni para las cuentas. El orden entre los dos planes solo está escrito en cada change. Este change no figura en ningún bloque ni en «Orden de recorte», y el roadmap pone los bloques 1 a 4 en orden con el bloque 2 sin empezar. La edición del roadmap es la última tarea (12.3), así que el change contradice el documento rector durante todo su desarrollo.
* **Rationale & Recommendation**: sumar `customer-accounts` y `web-order-flow` a «Frentes y changes» con su puerta (por ejemplo después del bloque 3 o dentro del piloto); adelantar la edición del roadmap a una tarea inicial; añadir en `proposal.md` la condición de no empezar si `web-order-flow` no pasó su puerta.

### Alcance inflado: conectar Google y crear contraseña en una cuenta de Google - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (hallazgo 1; confirma el de la etapa 5)
* **Affected Scope:** `design.md` líneas 56, 141-142, 155-158, 177-180, 341, 345, 347
* **Discrepancy Description**: esas dos funciones, que el dueño no pidió, alimentan también hallazgos de la etapa 7: crear contraseña con una sesión robada, el enlace que sobrevive a un cambio de teléfono y la carrera al fijar la contraseña.
* **Rationale & Recommendation**: decidirlo con el dueño antes de la ronda 2. Recomendación: cuenta «con contraseña» o «solo Google», sin conectar ni crear contraseña; si las quiere, tarea final aparte o change posterior.

### `PATCH /customer/me` después del pedido - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (hallazgo 2; confirma la etapa 5)
* **Affected Scope:** `design.md` líneas 359-360
* **Discrepancy Description**: una llamada más y un camino de fallo en el flujo de compra.
* **Rationale & Recommendation**: quitarlo.

### Maquinaria desproporcionada en límites, lista de deseos y recuperación - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (hallazgo 3)
* **Affected Scope:** `design.md` líneas 191-215, 235-251, 260-265, 289-298
* **Discrepancy Description**: tres throttlers y ocho variables; dos casos de uso y dos métodos en `catalog`; tabla propia de recuperación.
* **Rationale & Recommendation**: reducir los límites sin perder lo que pide el hallazgo siguiente; `id` en `PublishedProduct` y un solo método nuevo. Sobre la recuperación, este revisor mantendría la tabla (auditoría y uso único) y deja la decisión al dueño; no cambia la severidad que puso la etapa 5.

### El plan de abuso y seguridad no cierra - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (hallazgo 4; confirma la etapa 7)
* **Affected Scope:** `design.md` líneas 31, 59, 141-153, 155-158, 173-176, 221-224, 241-243, 251, 306, 312, 340-341, 431-441, 447
* **Discrepancy Description**: confirma como problemas de diseño: el techo de 200 pedidos por IP, la entrada solo por número, el origen de la IP, `safeReturn`, la regla de origen de las escrituras, el fallo de `link`, `PUT password` sin límite y el cupo de Google pendientes. Añade que `web-order-flow` ya define `clientIp` y acepta la IP falsificada como riesgo (su design, líneas 292-293), y que ya activa `checkOrigin` global en Astro: basta citarlo y probarlo.
* **Rationale & Recommendation**: escribir el techo real y elegir un freno; contador por IP en la entrada; citar `web-order-flow` para la IP y el origen; elegir qué pasa si `link` lanza y probarlo en 8.5; límite por cuenta en `PUT password`; tope por IP en Google.

### Registro abierto sin condición de privacidad - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (hallazgo 5; confirma la etapa 7)
* **Affected Scope:** `design.md` líneas 454-462, 472
* **Discrepancy Description**: borrado, retención y aviso de privacidad quedan para «antes de producción» sin condición en el Migration Plan.
* **Rationale & Recommendation**: registro (o Google) apagado hasta que el dueño cierre esas tres cosas, con responsable y fecha; definir la limpieza de filas vencidas.

### El design baja a detalle de código - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (hallazgo 6; confirma la etapa 5)
* **Affected Scope:** `design.md` líneas 35, 196, 205-210, 222, 260, 326-332, 334, 360, 371-374, 382
* **Discrepancy Description**: SQL, tamaños de token, textos y cabeceras en el design, con riesgo de contradicción con specs y tareas.
* **Rationale & Recommendation**: dejar la decisión y su razón; mover el detalle. Atenuante: las tareas las hacen subagentes que no deben adivinar.

### Contexto y comprensión - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (hallazgo 7; confirma las etapas 6 y 7)
* **Affected Scope:** `design.md` líneas 3-45, 103, 141, 173-176, 195, 209, 344
* **Discrepancy Description**: falta el planteamiento del problema; no se define la respuesta de `callback` ni la señal de «conectar»; no se dice qué hace la tienda tras usar el enlace; falta la tabla de errores; `GOOGLE_ISSUER` vacío con `??`.
* **Rationale & Recommendation**: 3-5 líneas de problema; cuerpo de `callback` y salida del `reset`; tabla de errores; vacío a `undefined` en el esquema.

### Nits agrupados - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out` (hallazgo 9; repite Nits de las etapas 5, 6 y 7)
* **Affected Scope:** `design.md` líneas 57-67, 59, 73, 84/93, 91, 103, 146, 169, 171, 191, 198, 225, 239-243, 256-259, 272, 274, 280-283, 292-293, 308-332, 319, 336-351, 355-360, 382, 386-425, 429
* **Discrepancy Description**: firma de `buildCustomerAuthenticationOptions`; columna «Lo cuenta»; «una sola lectura»; `google` con dos sentidos; `no-store` y zona horaria del enlace; dos migraciones; `FOR UPDATE`; cookies `deseo_pendiente` y `cuenta_aviso`; `/cuenta` como resumen; `maxPending`; anexos y D14 largo; riesgos sin nombrar (enumeración, reclamo por id, `SHOP_PUBLIC_URL` y `GOOGLE_ISSUER` en producción, API caída, procedimiento del equipo); alternativas descartadas en D2, D4, D7, D8, D12.
* **Rationale & Recommendation**: las mismas correcciones de las etapas anteriores.
