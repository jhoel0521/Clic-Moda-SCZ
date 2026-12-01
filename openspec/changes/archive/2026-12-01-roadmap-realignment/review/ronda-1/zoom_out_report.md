# Goldfish Review Report

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\roadmap-realignment\roadmap-draft.md` (líneas 1-336)

## Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-zoom-out` | completed (contexto parcial: solo leyó el borrador, el estándar y `proposal.md`; no leyó design.md, tasks.md, config.yaml, ARCHITECTURE.md, auditoria.md, README.md ni el ROADMAP.md anterior. Sí revisó código para los hallazgos 5 y 9) |
| `egm-inventive-catalyst` | completed (contexto parcial: solo leyó el borrador; no leyó ningún archivo de contexto ni código) |

Resumen: 1 Blocker, 12 Major, 4 Nit (17 hallazgos tras unir duplicados). Los números de línea los normalizó el sintetizador contra el borrador. Los dos Blockers que reportó zoom-out se comprobaron contra el texto: el de alcance y fin de semana se bajó a Major y el del código del carrito se mantiene.

## Prioritized Findings (Blockers -> Major -> Nits)

### El código del carrito que "valida la API" no tiene dueño ni día - Severity: Blocker
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 35, 207-223, 225-245, 253 (y guion de demo, línea 17)
* **Discrepancy Description**: El paso 3 de "Cómo compra una clienta" y el guion de la demo dependen de un código que la API valida. El día 1 (reservas, pedidos, clientes) no lo incluye. El día 2 (agente) no lo incluye. Solo aparece el día 3, dentro de la tienda y después del agente. Se comprobó en el texto.
* **Rationale & Recommendation**: El día 2 no puede probar la entrada por carrito y la demo del paso 2 queda sin soporte en la API. Asignar el endpoint de emisión y validación del código al día 1 (`orders-reservations`) o al día 2, con su propia puerta. La tienda del día 3 solo lo consume.

### Alcance de 5 días con las puertas pesadas en fin de semana y sin regla de recorte clara - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (bajado de Blocker tras comprobar el texto)
* **Affected Scope:** líneas 12, 161, 185-304
* **Discrepancy Description**: El documento sí admite el problema (línea 161: "los días 4 y 5 caen en sábado y domingo" con plan B "la demo muestra lo que haya") y la línea 12 dice que el día 5 es meta y no límite. Pero la fila de riesgo dice "No se trabaja el fin de semana" mientras el día 4 y el día 5 cargan tablero, pedidos, clientes, cola de aprobación, `purchase`, evaluación con 40 chats, despliegue y reunión. No dice qué se recorta si el día 2, que es el camino crítico, se atrasa. "Lo que haya" no define un mínimo para la demo.
* **Rationale & Recommendation**: Reconciliar la fila de riesgo con el calendario (decir si se trabaja o no). Añadir una regla explícita de orden de recorte y un mínimo de demo. Sugerencia de zoom-out: día 1 reservas, pedidos, clientes y código del carrito; día 2 agente y canal con simulador; día 3 carrito y botón sobre el catálogo actual; día 4 tablero, pagos y evaluación; día 5 ensayo local y reunión; el resto a la semana piloto.

### La palabra "0 precios o stock inventados" no está cubierta por el validador - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`, `egm-inventive-catalyst` (hallazgo coincidente)
* **Affected Scope:** líneas 46, 125, 241, 280
* **Discrepancy Description**: El validador solo bloquea un precio que no vino de una herramienta. Las puertas del día 2 y el día 4 exigen 0 precios y 0 stock inventados. Tallas, colores, cantidades y plazos no tienen mecanismo de validación. La garantía depende de que el modelo se porte bien y de medirlo después.
* **Rationale & Recommendation**: Definir cómo se valida el stock y las tallas (por ejemplo, toda cantidad o talla citada debe coincidir con la última consulta de herramienta), o relajar la puerta. Opción del catalizador: el modelo emite marcadores como `{{precio:variante_id}}` y `{{stock:variante_id}}` y el servidor los sustituye con datos en vivo; un marcador sin consulta previa se bloquea. Así la garantía es por construcción. Costo: mantener la gramática y posibles derivaciones extra si el modelo falla el formato.

### La evaluación del día 4 usa datos que no corresponden y la puerta puede ser inalcanzable - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`, `egm-inventive-catalyst` (hallazgo coincidente)
* **Affected Scope:** líneas 125, 223, 280-281, 330
* **Discrepancy Description**: Los socios entregan de 20 a 40 chats y la puerta pide 40 o más. Son chats de personas con clientas, sin respuestas del agente ni stock de ese momento, y no se define cómo se puntúa "respuesta correcta" ni quién califica. Si los mismos chats sirven para ajustar los textos y para evaluar, la medición sobreestima. Además, que los socios no entreguen los chats el miércoles no figura en la tabla de riesgos.
* **Rationale & Recommendation**: Separar los chats antes de empezar (unos 15 para desarrollo y el resto retenidos), completar con chats sintéticos marcados aparte, definir quién califica y con qué criterio, y fijar qué pasa si hay menos de 40 (por ejemplo, "todos los retenidos"). Añadir a la tabla de riesgos que los chats no lleguen.

### Reserva con vencimiento corto frente a un pago manual que tarda horas, y mecanismo de vencimiento sin nombrar - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst`, `egm-zoom-out`
* **Affected Scope:** líneas 27, 36, 101, 213-219
* **Discrepancy Description**: La reserva es "por un tiempo corto" sin definir cuánto, y una persona confirma el pago a veces tras una llamada. Si la reserva vence mientras la clienta paga, el par se libera, puede apartarse para otra y se confirma un pago sobre un par ya prometido, que es el riesgo operativo que el propio documento nombra como el mayor. Solo se trata la carrera entre reservas. Además, la puerta pide liberar en 60 s o menos pero no dice quién barre los vencimientos ("guardados en base de datos" es ambiguo). Zoom-out observó que ya existe un patrón de barrido periódico con `setInterval` en `media/infrastructure/lifecycle/media-lifecycle.ts` y la cola atómica con `reserved` en `inventory/domain/stock-policy.ts`.
* **Rationale & Recommendation**: Fijar la duración y nombrar un barrido periódico que reutilice la cola atómica. Que la llegada de un comprobante congele o extienda el vencimiento una vez, con tope y expiración dura, con estados "apartado" y "en espera de pago confirmado por persona". Añadir a la puerta que un pago confirmado sobre una reserva ya liberada nunca deje el disponible en negativo y genere un caso visible. Riesgo a mitigar: comprobantes falsos para bloquear pares.

### Webhook y bucle del modelo en el mismo camino - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** líneas 124, 229-231, 237-240
* **Discrepancy Description**: No se dice cómo se evita la duplicación. Si el bucle del modelo corre dentro del manejador del webhook, Meta reintenta por timeout. El documento mide la duplicación con una prueba, pero no la elimina por diseño.
* **Rationale & Recommendation**: El webhook valida la firma, guarda el mensaje con clave única (`wamid`) y responde 200 de inmediato. Un trabajador por conversación, con orden y bloqueo por chat, consume la cola. Reutiliza el patrón de outbox con reintentos que ya existe y da la pausa por chat de forma natural. Con una instancia basta una tabla en Postgres, sin broker nuevo. Costo: más piezas móviles y una cola que puede atascarse.

### Cola de espera sin aviso activo al equipo - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** líneas 52, 112, 56
* **Discrepancy Description**: El texto dice que un caso sin tomar "se marca y avisa al Gerente", pero el único adaptador previsto para el piloto es un aviso dentro del tablero. Con 3 personas que atienden varias tareas, nadie mira el panel todo el tiempo. La clienta tampoco recibe nada mientras espera.
* **Rationale & Recommendation**: Respuesta automática fija al derivar ("una persona te atiende en breve"), fuera del modelo y dentro de la ventana de 24 h de Meta. Escalado por temporizador sobre el outbox de eventos existente. Alerta sonora o notificación web del panel como adaptador local mínimo. Si la plantilla de WhatsApp se descarta por costo, decirlo, porque esto depende de ello.

### No hay interruptor global ni tope de gasto del agente - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** líneas 48, 149-158
* **Discrepancy Description**: La pausa es solo por chat. Sin cortacircuitos, una caída o un bucle de herramientas de DeepSeek deja los chats sin respuesta y sin derivar, o gasta sin límite (la decisión abierta por defecto es "sin tope").
* **Rationale & Recommendation**: Cortacircuitos por errores o latencia que derive todo a personas, tope de pasos por conversación, tope diario de tokens con alerta y corte, e interruptor global en el panel. Los topes necesitarán calibración durante el piloto.

### La medición del piloto queda enmascarada por el modo copiloto - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** líneas 56, 317-318
* **Discrepancy Description**: En copiloto una persona aprueba cada respuesta. Lo que llega al cliente casi siempre está corregido, así que "0 inventados en 7 días" medido sobre lo enviado no dice nada del agente ni sirve para decidir pasar a autónomo.
* **Rationale & Recommendation**: Registrar cada borrador, los bloqueos del validador y los rechazos y ediciones con motivo (lista corta: precio, stock, tono, otro) y calcular la tasa sobre ese registro. Costo: un toque más para quien aprueba.

### Producción empaquetada el día 5 sin servidor y sin necesidad para la demo - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 130, 288-304
* **Discrepancy Description**: Los socios todavía no pagan el servidor y la demo corre con adaptadores locales. Aun así el día 5 exige instalación en 15 min, restauración en 30 min, proxy con HTTPS automático, copias y guía de operación.
* **Rationale & Recommendation**: Para la demo basta un `docker-compose` que levante todo localmente. El resto va a la semana piloto, cuando exista el servidor.

### Frentes de crecimiento que no sirven al objetivo de vender por WhatsApp antes del lanzamiento - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 126-129, 247-263, 294, 313
* **Discrepancy Description**: El negocio vende solo durante Lives y el tráfico viene de enlaces, no de búsqueda. Servidor MCP, solicitudes de listado, feed de productos para IA, línea base en 4 asistentes, 5 eventos de GA4, `purchase` desde el servidor y datos estructurados de lista y de negocio se suman a un calendario ya saturado.
* **Rationale & Recommendation**: Conservar lo de valor inmediato (vista previa de enlaces en WhatsApp, datos de producto que ya existen y `ref` en el pedido) y mover el resto a un change posterior al lanzamiento. El día 3 queda con tienda y carrito.

### Feed infinito en masonry y portada en bento: más riesgo que valor - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`, `egm-inventive-catalyst` (este último como Nit)
* **Affected Scope:** líneas 60, 252, 258-260
* **Discrepancy Description**: El catálogo ya está paginado con filtros. Masonry con carga infinita y respaldo sin JavaScript implica doble ruta de render, CLS y accesibilidad, frente a metas de LCP 2,5 s y CLS 0,1. Las columnas CSS ordenan en vertical y cambian el orden de lectura. El compromiso no está justificado.
* **Rationale & Recommendation**: Mantener la paginación por enlaces como base y poner el carrito y el botón primero. Dejar el feed infinito como mejora progresiva posterior, si hay datos. Si se mantiene, decidir la técnica por adelantado.

### Puertos con dos adaptadores para todo, incluido lo que ya existe - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 100, 106-116
* **Discrepancy Description**: El principio solo se justifica donde hay costo o riesgo (WhatsApp y modelo). "Aviso al equipo", "Analytics" e "Imágenes" se presentan como puertos nuevos. Imágenes ya tiene puerto (`services/api/src/media/application/ports/media-storage.port.ts`) con adaptadores de disco y S3. Aviso y `purchase` caben como suscriptores de los eventos de dominio con entregas y reintentos que ya existen (`services/api/src/shared/infrastructure/events/`).
* **Rationale & Recommendation**: Limitar la regla de dos adaptadores a WhatsApp y modelo, y marcar los demás como suscriptores de eventos o puertos existentes.

### La entrada de imagen del modelo es una puerta innecesaria - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 47, 158, 243
* **Discrepancy Description**: El agente deriva a una persona ante cualquier comprobante. Detectarlo no requiere visión: basta que un mensaje con imagen o documento tras un apartado pase a persona. Exigir que DeepSeek Flash acepte una imagen añade un riesgo y una puerta sin necesidad.
* **Rationale & Recommendation**: Quitar "acepta una imagen de entrada" de la puerta y del plan B del día 2.

### Cupones por Live e importar 6 meses de chats - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 173, 313
* **Discrepancy Description**: Los cupones chocan con "el agente no inventa descuentos" y con "banners fuera". El import de chats es especulativo.
* **Rationale & Recommendation**: Sacarlos hasta que el piloto los pida.

### Demasiado detalle de implementación para un roadmap - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 129, 263, 292
* **Discrepancy Description**: Aparecen nombres de archivo (`docker-compose.prod.yml`), nombres de eventos GA4 y cifras como 300 KB.
* **Rationale & Recommendation**: Un roadmap fija frentes, orden y puertas. Mover ese detalle a los changes `growth-seo-analytics` y `production-deploy`.

### Decisiones abiertas que vencen antes de poder actuar - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 147-148
* **Discrepancy Description**: "Entradas del agente" vence el 2 de dic y "Autonomía en el piloto" el 5, pero el diseño del día 2 ya asume ambas respuestas por defecto.
* **Rationale & Recommendation**: Cerrarlas ahora con el valor por defecto en vez de dejarlas abiertas.

### La puerta de latencia no separa el tiempo del agente del de aprobación humana - Severity: Nit
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** líneas 124, 239
* **Discrepancy Description**: El percentil 95 de 10 s pierde sentido en copiloto si cuenta la espera de la persona que aprueba.
* **Rationale & Recommendation**: Definir la puerta sobre el tiempo hasta el borrador, y medir aparte el tiempo de aprobación.

## Notas de cierre

* Lo que ambos revisores consideraron bien resuelto: un solo árbitro de reservas en el servidor con la prueba de 50 reservas simultáneas, copiloto en el piloto, valores por defecto en cada decisión abierta, la tabla "Qué pasó con el plan anterior", "solo API oficial de WhatsApp", los puertos del canal y el modelo, y el bucle del agente dentro de la API.
* Ninguno de los dos revisores leyó la mayoría de los archivos de contexto. Los hallazgos que dependen de design.md, tasks.md o del ROADMAP anterior no se contrastaron.
