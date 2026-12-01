# Goldfish Review Report — Intermediate Zoom Out

**Target:** `openspec/changes/roadmap-realignment/roadmap-draft.md` (líneas 1-336)
**Etapa:** 8 (Intermediate Zoom Out), corrida como segunda pasada independiente, en paralelo con las demás etapas.
**Foco:** si el alcance cabe en las fechas, si cada día depende solo de días anteriores y si se construye algo que el objetivo no necesita.

## Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-zoom-out` (Sonnet) | completed |

**Límite declarado por el revisor:** leyó el documento, `proposal.md`, `design.md`, `tasks.md` y el estándar de zoom-out, y buscó en `services/api/src`. No leyó `config.yaml`, `ARCHITECTURE.md`, `auditoria.md`, `README.md` ni el `ROADMAP.md` anterior, así que no contrastó el documento contra ellos.

**Veredicto del revisor:** el plan no se sostiene tal como está. 2 Blocker, 6 Major y 4 Nit. El objetivo y el contexto están claros (líneas 5-12); los problemas están en la factibilidad y el orden.

## Prioritized Findings (Blockers -> Major -> Nits)

### 1. El alcance de los días 1 a 5 no cabe en las fechas - Severity: Blocker
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 161, 187-304
* **Discrepancy Description**: En 3 días hábiles (mié 2, jue 3, vie 4) se piden, cada una con puertas medibles y como change propio: reservas atómicas, pedidos y clientes; canal de WhatsApp con firma, idempotencia y pausa; agente con modelo, herramientas y validador; tienda nueva (bento, masonry infinito, carrito); SEO y GA4. La fila de riesgo de la línea 161 dice que los días 4 y 5 son fin de semana y que «no se trabaja», pero el día 4 carga la evaluación bloqueante del agente y todo el panel, y el día 5 carga producción, ensayo y reunión.
* **Rationale & Recommendation**: Contradice la regla de la línea 12 y deja el plan sin camino crítico. El plan B («la demo muestra lo que haya») no dice qué se recorta primero. Hace falta una lista de recorte priorizada y una demo mínima definida. Lo necesario para el guion de la línea 14 es: reserva, canal simulado, agente, carrito, tablero y confirmar pago. Todo lo demás debe ser opcional.

### 2. El código del carrito que «la API valida» no tiene dueño ni día - Severity: Blocker
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 17, 36, 253
* **Discrepancy Description**: El día 3 construye en la tienda «Pedir por WhatsApp» con un código que la API valida, pero el día 1 (`orders-reservations`) no incluye el endpoint ni el almacén de ese código. El día 2, el agente tampoco tiene una herramienta que lea el pedido a partir del código. Tampoco se dice cómo el botón de la tienda abre el simulador del panel en la demo.
* **Rationale & Recommendation**: Es la unión entre la tienda y el agente (pasos 2 y 4 del guion y el ensayo del día 5) y depende de trabajo no asignado. Asignar el código y su validación al día 1, una herramienta del agente al día 2, y decidir si el simulador se abre con un enlace entre las dos apps o como página propia.

### 3. El día 2 exige un webhook público de Meta antes de que exista servidor - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 111, 239-242, 288-304
* **Discrepancy Description**: La puerta del día 2 pide el contrato del canal con el número de prueba de Meta y un percentil 95 de 10 s. Meta solo entrega webhooks a una URL pública con HTTPS; producción llega el día 5 y el dominio se compra el 6. El plan no menciona un túnel ni una URL temporal.
* **Rationale & Recommendation**: Es trabajo oculto y puede bloquear la puerta del día 2. Añadir el túnel al día 2, o sacar el número de prueba de la puerta.

### 4. La puerta del día 3 usa GA4 real y la propiedad se crea después - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 112, 263, 312, 335
* **Discrepancy Description**: La puerta pide «5 eventos visibles en DebugView», que solo existe con una propiedad real de GA4. La tabla de puertos dice que GA4 se elige «al tener dominio» y la propiedad real se crea el 7.
* **Rationale & Recommendation**: O la puerta mide el adaptador local (registro local de eventos), o la propiedad se crea el día 3 y se añade a «Vence hoy».

### 5. La evaluación del día 4 depende de piezas sin día de construcción - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 223, 225-245, 267-286, 330
* **Discrepancy Description**: La puerta bloqueante pide 40 chats o más, pero el pedido a los socios es «de 20 a 40». No aparece en ningún día el arnés de evaluación (reproducir chats reales contra el agente y puntuar). El día 2 pide «textos del negocio editables», pero la pantalla de edición es del día 4. El modo copiloto se construye el día 4, pero condiciona el agente del día 2: la respuesta debe ser un borrador pendiente y no un envío.
* **Rationale & Recommendation**: Reconciliar 20-40 con 40; dar día al arnés (día 2 o 3); decir que el día 2 lee los textos de una semilla; diseñar el agente del día 2 para producir borradores, o el día 4 obliga a rehacer su flujo.

### 6. Se pide imagen de entrada al modelo sin necesitarla - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 47, 158, 243
* **Discrepancy Description**: La puerta del día 2 exige que DeepSeek Flash acepte una imagen, y el riesgo de la línea 158 usa esa capacidad para decidir cambiar de modelo. La regla de la línea 47 deriva el comprobante de pago a una persona, y eso se resuelve detectando el tipo de mensaje del canal.
* **Rationale & Recommendation**: No hay ningún caso de uso de visión en el plan. Es un criterio que puede hacer fallar o cambiar el modelo por algo innecesario. Quitarlo.

### 7. Frentes y puertas de lanzamiento que no sirven al objetivo declarado - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 7, 126-129, 132, 294, 313, 320-321
* **Discrepancy Description**: El objetivo es vender por WhatsApp con un agente, en un negocio que vende menos de 5 mil Bs al mes. El lanzamiento del 14 depende de: la línea base de 5 preguntas en 4 asistentes de IA; 10 de 10 enlaces con vista previa; servidor MCP y solicitudes de listado; feed de productos y rastreadores de IA; Search Console y perfil de Google. El propio documento dice que nadie garantiza que un asistente mencione la tienda. Además el feed y `robots.txt` están en el día 5 bajo `production-deploy`, pero la tabla de frentes los asigna a `growth-seo-analytics`.
* **Rationale & Recommendation**: Esos puntos no deben condicionar el lanzamiento: sacarlos o pasarlos a «después del piloto». Lo mismo para «cupones por Live» e «importar 6 meses de chats».

### 8. Producción empaquetada el día 5 no se puede validar con lo disponible - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 288-304
* **Discrepancy Description**: La demo corre con adaptadores locales y no necesita `docker-compose.prod.yml`. Producción exige dominio y servidor, que se pagan ese domingo, así que «HTTPS automático», «máquina limpia» y la restauración no se pueden probar de verdad ese día.
* **Rationale & Recommendation**: Mover producción a los primeros días del piloto (lun 7) o reducirla el día 5 a una compose local. Libera sábado y domingo para la evaluación y el ensayo, que sí condicionan la demo. Las puertas de 15 y 30 min pasan al piloto.

### 9. Vencimiento de reservas sin mecanismo - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 101, 219
* **Discrepancy Description**: Liberar el par «en 60 s o menos» con vencimientos en base de datos necesita un proceso periódico o liberación al consultar, y el documento no elige.
* **Rationale & Recommendation**: `reserved` ya existe en el stock y hay un outbox de eventos: reutilizar esa cola y ese outbox antes de crear un planificador nuevo.

### 10. Estados de pedido de más - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** línea 213
* **Discrepancy Description**: Se definen seis estados; la demo y la puerta solo usan apartado, pago confirmado, cancelado y vencido.
* **Rationale & Recommendation**: «Preparado» y «entregado» pueden esperar al piloto.

### 11. Puertos con un solo adaptador real en el calendario - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** línea 112
* **Discrepancy Description**: El adaptador real de «Aviso al equipo» es «después del piloto» y el local es el tablero. Algo parecido pasa con Analytics si solo envía un evento desde el servidor.
* **Rationale & Recommendation**: Es abstracción especulativa. Crear puerto solo donde hay dos adaptadores reales en el calendario (canal y modelo).

### 12. El día 0 contradice su propia puerta - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 197-203 y tarea 5.1 de `tasks.md`
* **Discrepancy Description**: El día 0 dice «proponer `orders-reservations` y `whatsapp-channel`» y a la vez que `openspec list` queda con 0 changes viejos abiertos; `tasks.md` dice que `roadmap-realignment` queda como único change abierto.
* **Rationale & Recommendation**: Aclarar que las propuestas nuevas se hacen después de esa verificación y qué cuenta como «abierto».

## Resumen del revisor para quien decide

- Reducir el alcance antes de fijar fechas. La demo del 6 de diciembre solo necesita el flujo completo con adaptadores locales y datos de prueba.
- Definir el código del carrito y su validación en la API (día 1).
- Resolver o quitar la dependencia del webhook público y de GA4 real.
- Mover producción al piloto y bajar a «después del piloto» los frentes de IA y SEO, MCP, cupones e importación de chats.
- Quitar la imagen de entrada del modelo de las puertas.
- Añadir el arnés de evaluación al día 2 o 3 y reconciliar 20-40 contra 40 chats.
