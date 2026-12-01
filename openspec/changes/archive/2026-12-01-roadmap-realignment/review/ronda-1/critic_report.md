# Goldfish Review Report

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\roadmap-realignment\roadmap-draft.md` (`FeatureRange, líneas 1-184`)

Nota: el documento tiene 337 líneas. Los revisores leyeron el archivo completo porque el rango pedido no se puede juzgar sin el resto. Los hallazgos que caen fuera de las líneas 1-184 lo indican.

## Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-design` | completed |
| `egm-structural` | completed |
| `egm-style` | completed |

Resumen: 3 Blocker, 9 Major, 12 Nit. Veredicto: el documento no pasa el estándar.

## Prioritized Findings (Blockers -> Major -> Nits)

### Falta la evaluación de alternativas - Severity: Blocker
* **Reviewer Lens:** `egm-design`, `egm-structural` (hallazgo fusionado)
* **Affected Scope:** `Decisiones (134-149)`, `Qué se construye (106-116)`, `Qué pasó con el plan anterior (169-175)`
* **Discrepancy Description**: El estándar exige una sección de alternativas y declara que el documento falla sin ella. Las decisiones cerradas dan el resultado sin motivo de rechazo: construir en casa sin Odoo ni CRM comprado, DeepSeek Flash, bucle del agente dentro de la API, sin buscador vectorial (línea 44), carrito en el navegador, un solo servidor. Las decisiones abiertas listan opciones sin decir por qué se prefiere o descarta cada una. Los descartes del plan anterior tampoco tienen motivo técnico, por ejemplo cuentas de cliente. Las únicas alternativas razonadas están en `design.md` y solo cubren el archivado de changes.
* **Rationale & Recommendation**: Añadir una sección con una tabla "Alternativa / por qué se descarta" con costo, plazo o riesgo concreto. Debe cubrir como mínimo: Cloud API directo frente a coexistencia con proveedor, DeepSeek frente a otros modelos y el agente dentro de la API, CRM propio frente a comprado, y carrito con código validado frente a pedido solo por chat. Los motivos deben ser técnicos o de alcance, no "decidido por los socios" sin enlace.

### El plan de 6 días no tiene colchón y su riesgo no figura en "Riesgos" - Severity: Blocker
* **Reviewer Lens:** `egm-design` (con apoyo de `egm-style`, hallazgo 1)
* **Affected Scope:** `Plan por día (185-304; fuera del rango pedido)`, `Riesgos (161)`
* **Discrepancy Description**: En 6 días corridos se entregan reservas y pedidos, canal de WhatsApp con firma e idempotencia, agente con validador, tienda nueva con SEO y GA4, panel con tablero, CRM y cola de aprobación, y producción con copias y restauración. Los días 4 y 5 son sábado y domingo. La línea 161 dice "No se trabaja el fin de semana", y el plan programa trabajo y puertas bloqueantes esos días. Ambas cosas no pueden ser ciertas. El Día 5 junta instalación en máquina limpia, ensayo completo y reunión de socios. Hay dependencias en cadena sin holgura: el inventario real llega el viernes, el mismo día que se construye la tienda, y los chats reales llegan el miércoles y se evalúan el sábado. Si el modelo falla la evaluación del Día 4, el cambio de adaptador cae en sábado sin tiempo de reevaluar. La línea 13 llama al Día 5 "meta, no límite" pero no dice qué se recorta.
* **Rationale & Recommendation**: Declarar si se trabaja el fin de semana y, si no, qué puertas pasan a la semana piloto. Fijar un orden de recorte explícito (por ejemplo GA4, MCP, feed de IA, cupones, masonry) y un mínimo para la demo. Añadir el riesgo de plazo a la tabla con un plan B concreto.

### Faltan seguridad y privacidad en un sistema que envía datos personales a un proveedor externo - Severity: Blocker
* **Reviewer Lens:** `egm-design`, `egm-structural` (la parte de riesgos, fusionada)
* **Affected Scope:** `Qué se construye (41-48, 105-116)`, `Riesgos (151-161)`
* **Discrepancy Description**: Teléfonos, direcciones y comprobantes de pago irán a DeepSeek, fuera de Bolivia, sin política de retención ni de minimización. Los 20-40 chats reales exportados contienen datos de terceras personas y no se dice cómo se anonimizan. El validador (línea 46) solo vigila precios, no la inyección de instrucciones (pedir descuentos, obtener el prompt del sistema, forzar "aparta 50 pares"). El agente aparta (línea 41) sin límite por cliente ni teléfono, así que una persona puede bloquear el inventario real, que es el mayor riesgo operativo (línea 27). "Sin tope de gasto" por defecto (línea 149) y sin límite de tasa permite que un bucle o spam de mensajes se convierta en factura. El webhook público es el único punto de entrada y su firma solo aparece como puerta de salida (línea 124), no como riesgo. La tabla de riesgos tampoco cubre escala: reservas simultáneas más allá de las 50 probadas, costo del modelo sin tope, crecimiento de la tabla de conversaciones.
* **Rationale & Recommendation**: Añadir una sección de seguridad y filas de riesgo con: límite de reservas por teléfono, límite de mensajes por chat y por día, tope de pasos del bucle del agente, tope duro de gasto por defecto, política de datos hacia el proveedor del modelo, anonimización del conjunto de evaluación y mitigación para la firma del webhook.

### Faltan encabezados de Problema y de Objetivos/No-objetivos - Severity: Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `Objetivo y El negocio hoy (5-27)`, `Fuera de alcance (163-165)`
* **Discrepancy Description**: El problema está repartido entre dos secciones y ninguna lo declara como problema. Los objetivos existen como hitos y fechas, no como metas del feature. Los no-objetivos son una sola línea sin motivo por ítem.
* **Rationale & Recommendation**: Separar secciones de Problema, Objetivos y No-objetivos, con motivo por cada no-objetivo y enlace a la decisión que lo respalda (pasarela de pago, consola del Live).

### Reglas de reserva sin definir, en el mayor riesgo declarado - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `líneas 37, 101 y 207-221`
* **Discrepancy Description**: "Tiempo corto" (línea 37) no tiene valor. No se define qué pasa si el pago se confirma después de que la reserva venció, que es la carrera "dos clientas, mismo par". La prueba de 50 reservas concurrentes cubre la base de datos, no el flujo completo agente, pedido y pago. Los vencimientos "guardados en base de datos" (línea 101) no indican qué mecanismo los ejecuta (job o consulta perezosa). Tampoco se dice cómo se mide "60 s o menos".
* **Rationale & Recommendation**: Fijar duración de la reserva, regla de pago tardío (re-reservar, rechazar o alertar), extensión al recibir comprobante y mecanismo de vencimiento.

### Las puertas de medición son inconsistentes o no evaluables - Severity: Major
* **Reviewer Lens:** `egm-design`, `egm-style` (fusionados)
* **Affected Scope:** `líneas 123-125, 223, 239, 280-281, 330`
* **Discrepancy Description**: Se piden "de 20 a 40" chats a los socios, pero la puerta exige "40 chats reales o más", imposible de cumplir con 20. "Respuestas correctas" no tiene rúbrica ni evaluador, así que el 90 % es subjetivo. La latencia de 10 s depende de una persona en modo copiloto: lo que se mide es el borrador, y no se dice si incluye los bucles de herramientas con DeepSeek desde Bolivia. La puerta de "0 inventados" incluye stock, pero el validador solo comprueba precios. "0 errores de cobertura a los 7 días" (línea 126) necesita Search Console, que solo existe tras el dominio.
* **Rationale & Recommendation**: Alinear el tamaño mínimo de chats con la puerta, definir rúbrica y evaluador, aclarar qué mide la latencia, ampliar el validador a stock y tallas o reducir la puerta, y ajustar la medición de SEO al momento en que existe la herramienta.

### La puerta de lanzamiento no tiene potencia estadística - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `líneas 315-321 (fuera del rango pedido)`, `línea 24`
* **Discrepancy Description**: El negocio vende menos de 5 mil Bs al mes y solo durante los Lives. En 7 días del piloto puede haber 0 o 1 Live. "0 inventados en 7 días" y "90 % aprobadas sin editar" pueden pasar vacíamente.
* **Rationale & Recommendation**: Exigir un mínimo de conversaciones y pedidos. Si no se alcanza, posponer el lanzamiento en lugar de aprobarlo.

### El camino de Meta tiene riesgos no listados - Severity: Major
* **Reviewer Lens:** `egm-design`, `egm-style` (costos, fusionados)
* **Affected Scope:** `líneas 110, 146-147, 155-156, 160, 329, 335`
* **Discrepancy Description**: El lunes 7 depende de dar de alta el número real, que suele requerir verificación del negocio y aprobación del nombre visible con tiempos no garantizados. La línea 160 dice que ninguna revisión bloquea el Día 5, pero sí bloquea el piloto. El número de prueba tiene restricciones y el documento no menciona la ventana de 24 h, que limita avisos y recordatorios de pago del flujo "apartado en espera de pago". Las cifras "desde US$59" y "primeros 1.000 al mes" no tienen fuente ni fecha.
* **Rationale & Recommendation**: Añadir el riesgo con plan B para el piloto (simulador y número de prueba con personas autorizadas) y citar proveedor y fecha de consulta de los precios, o marcarlos "por confirmar".

### "Código que la API valida" sin definir - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `líneas 36, 253`
* **Discrepancy Description**: Si el código no está firmado ni vence, o los precios del carrito vienen del navegador, se pueden manipular.
* **Rationale & Recommendation**: Especificar contenido, vigencia y que precios y stock se recalculan siempre en el servidor.

### Entregables asignados a dos changes distintos - Severity: Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `Frentes (120-130)` frente a `Plan por día (275, 288-294; fuera del rango pedido)`
* **Discrepancy Description**: La tabla de Frentes asigna a `growth-seo-analytics` los rastreadores de IA, el feed y el evento `purchase`. El plan por día pone `robots.txt` y el feed en el Día 5 bajo `production-deploy`, y `purchase` en el Día 4 bajo `admin-orders-crm`.
* **Rationale & Recommendation**: Fijar un único change dueño por entregable.

### Numeración "día N" frente a fecha del mes - Severity: Major
* **Reviewer Lens:** `egm-style`, `egm-structural` (fusionados)
* **Affected Scope:** `líneas 12, 111, 139, 158, 160 y encabezados del plan`
* **Discrepancy Description**: "Día 5" es el domingo 6, "día 4" el sábado 5 y "día 2" el jueves 3. Un lector nuevo confunde "día 5" con "5 de diciembre".
* **Rationale & Recommendation**: Usar siempre la fecha ("sáb 5 dic") o un prefijo distinto como "D4", y dejar la numeración solo en los encabezados del plan.

### Afirmaciones en presente sobre acciones aún no ejecutadas - Severity: Major
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `líneas 3, 62, 171, 194`
* **Discrepancy Description**: La línea 171 dice que `customer-accounts` "queda en la rama `parked/customer-accounts`", pero la tarea del Día 0 (línea 194) aún no se ejecutó y `openspec/changes/customer-accounts/` sigue sin seguimiento en git. Lo mismo vale para "Reemplaza la del 2026-11-11" (línea 3) mientras el plan anterior siga vigente.
* **Rationale & Recommendation**: Usar futuro ("se moverá", "queda ... al cerrar el Día 0").

### Riesgos y mitigaciones no siguen el formato del estándar - Severity: Nit
* **Reviewer Lens:** `egm-structural`, `egm-design`
* **Affected Scope:** `Riesgos y plan B (151-161)`
* **Discrepancy Description**: La tabla tiene 3 columnas (Riesgo, Cómo se nota, Plan B), sin probabilidad ni impacto, y el título difiere de "Risks & Mitigations". No se declara ningún límite de carga ni se escribe la aceptación del servidor único como punto de falla. Tampoco hay observabilidad (registros, alertas, vigilancia del gasto del modelo).
* **Rationale & Recommendation**: Añadir columnas de probabilidad e impacto, los límites de escala y una nota de observabilidad.

### Plan B del modelo y estado de DeepSeek inconsistentes - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `líneas 111, 158`
* **Discrepancy Description**: La línea 158 dice "cambiar el adaptador" sin nombrar un modelo alternativo ni verificar herramientas e imágenes. DeepSeek aparece como "Elegido" con confirmación pendiente el Día 4 en la línea 111, y la línea 158 habla del Día 2.
* **Rationale & Recommendation**: Nombrar un modelo alternativo verificable y unificar el día de confirmación.

### Frentes fuera del camino crítico - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `Frente ChatGPT y Claude (MCP, feed, listados), cupones por Live`
* **Discrepancy Description**: Crecimiento de alcance sin puerta propia ni prioridad en un plan tan ajustado.
* **Rationale & Recommendation**: Moverlos fuera del camino crítico o asignarles prioridad explícita.

### Identidad por teléfono en la web - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `línea 171`
* **Discrepancy Description**: La identidad por teléfono no está verificada y el riesgo de suplantación en el historial no se anota.
* **Rationale & Recommendation**: Anotar el riesgo aceptado.

### Orden de secciones - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `líneas 167-183` antes de `185`
* **Discrepancy Description**: Los apéndices (plan anterior, prototipos) están antes del plan por día, que es el núcleo operativo.
* **Rationale & Recommendation**: Mover los apéndices al final.

### Seudo-encabezados en negrita y etiquetas inconsistentes - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `líneas 191-321 (fuera del rango pedido)`
* **Discrepancy Description**: `**Se hace**`, `**Se construye**`, `**Puerta de salida**` y `**Vence hoy:**` se usan en lugar de H4, con etiquetas distintas entre el Día 0 y los Días 1-5 y con dos puntos solo en una.
* **Rationale & Recommendation**: Usar H4 y etiquetas uniformes.

### Formato: bloque de código sin lenguaje y sin enlaces - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `línea 71 y referencias a archivos`
* **Discrepancy Description**: El bloque no declara lenguaje y el ASCII va sin tildes. No hay enlaces Markdown a `services/api/ARCHITECTURE.md`, `docs/prototipo/auditoria.md` ni a los changes.
* **Rationale & Recommendation**: Declarar `text` y enlazar las referencias.

### Umbrales de Lighthouse y "sin JavaScript" ambiguos - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `líneas 123, 258, 260`
* **Discrepancy Description**: "rendimiento 90, accesibilidad 95 y SEO 95 o más" aplica "o más" solo al último valor. "Catálogo usable sin JavaScript" (123) no es medible, a diferencia de la línea 260.
* **Rationale & Recommendation**: Escribir "90 o más, 95 o más y 95 o más" y unificar con la formulación medible de la línea 260.

### Frases vagas o absolutas - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `líneas 12, 122, 132, 173, 313`
* **Discrepancy Description**: "Sin refactor completo" no tiene medida. "Nadie puede garantizar que un asistente de IA mencione la tienda" es absoluto. "Lo pequeño puede cerrarse durante el piloto", "cosa pequeña" y "Cosas pequeñas" son vagos o coloquiales.
* **Rationale & Recommendation**: Indicar qué queda intacto, reescribir el caveat de IA como "se mide con línea base, no con meta de menciones" y nombrar los ítems menores.

### Afirmaciones sin fuente - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `líneas 24-26, 28`
* **Discrepancy Description**: "Venden menos de 5 mil Bs al mes" y "Trabajan 3 personas" no citan fuente. "El desarrollador pasa a ser socio" (línea 26) no tiene decisión de lector asociada.
* **Rationale & Recommendation**: Citar `docs/prototipo/auditoria.md` o marcar como declaración de los socios, y quitar la frase del desarrollador si no aporta.

### Redacción de la línea 3 y verificación de `reserved` - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `líneas 3, 64`
* **Discrepancy Description**: La línea 3 se puede acortar. La afirmación sobre la columna `reserved` coincide con el código (52 apariciones en `services/api/src`), pero no se verificó que el lector del catálogo público la reste de lo disponible.
* **Rationale & Recommendation**: Acortar la línea 3. Conservar la línea 64 y verificar ese lector si es relevante para el cierre.
