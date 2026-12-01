# Goldfish Review Report

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\roadmap-realignment\roadmap-draft.md` (`líneas 1-483`)

Segunda pasada de zoom-out (etapa 8, ronda 2). Se comparó el borrador reescrito con el informe consolidado de la ronda 1.

## Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-zoom-out` | completed |

El revisor corrió una vez, sin reintento. Corrió en Claude Sonnet.

## 1. Estado de los ítems de la ronda 1

Resumen: 17 resueltos, 3 en parte (B3, M8, M15) y 1 sin resolver del todo (M7).

| Ítem | Estado | Líneas del borrador que lo muestran |
|---|---|---|
| B1 Alcance y fin de semana | Resuelto | 20-24 (trabajo continuo, sábado y domingo), 35-44 (demo mínima), 46-55 (orden de recorte), 265-266 (riesgos de plazo). Falta que el bloque 5 diga qué hace si un bloque se recorta (línea 433 solo dice «o recortados»). |
| B2 Código del carrito | Resuelto | 76 (cuándo nace la clienta), 78-86 (contenido, vigencia, `ref`, recálculo en servidor, botón de la demo), 346-350 (bloque 1), 371 (herramienta «leer pedido por código»), 396 (tienda). Quedan dos huecos nuevos (N5 y N10). |
| B3 Seguridad y privacidad | En parte | El texto lo cubre en 110-118. Los bloques casi no lo construyen: el bloque 2 (362-387) solo mide el corte a 6 pasos (385) y la firma (378). No hay puerta ni tarea para ocultar teléfono y nombre al modelo (112), el límite de 40 mensajes por chat al día, el tope de US$10 con alerta al 80 % (115) ni la inyección de instrucciones. La línea 373 solo dice «límites, tope de gasto». La retención de datos sigue sin decirse. |
| M1 Reserva: duración, pago tardío, vencimiento | Resuelto | 89 (30 min), 91 (congelamiento con tope de 24 h), 92 (pago tardío), 94 (comandos nuevos y barrido), 140. Código comprobado. Queda el hueco N4: las reglas de congelar y de pago tardío no tienen bloque. |
| M2 Validador de «0 inventados» | Resuelto | 102 y puerta de 381. El mecanismo se difiere al design de `sales-agent`, lo cual es aceptable. |
| M3 Evaluación bloqueante | Resuelto | 237 (rúbrica y evaluador), 272 (riesgo de que no lleguen chats), 374 (arnés en el bloque 2), 420 (un tercio para ajuste, el resto retenido), 477 (mínimo de 20). Persiste la circularidad (N7). |
| M4 Puertas sin infraestructura | Resuelto | 383 (latencia medida en el simulador), 387 (túnel opcional fuera de la puerta). GA4 y Search Console salieron del plan. Reaparece la misma dependencia en el piloto (N1). |
| M5 Dependencias entre bloques | Resuelto | 364, 391 y 410 («Antes de empezar» en cada bloque), 364 (textos en semilla), 372 (borradores desde el bloque 2), 391 (catálogo de semilla; `db:seed:catalog` y `db:seed:photos` existen en `package.json`). Queda una dependencia sin declarar entre bloque 3 y bloque 2 (N3). |
| M6 Producción el último día | Resuelto | 431-444 (bloque 5 solo ensayo), 452 (producción en el piloto). |
| M7 Frentes de crecimiento | Sin resolver del todo | El alcance se recortó: 282 y 469 lo mandan a «después del lanzamiento». Pero la línea 235 deja `growth-seo-analytics` en «Piloto» en la tabla de frentes, y las líneas 282 y 469 dicen «sin fecha». Es una contradicción interna que hay que cerrar. |
| M8 Un solo dueño por entregable | En parte | Etiquetas para compartir: el bloque 3 las construye bajo `shop-storefront-v2` (397), la tabla las asigna a `growth-seo-analytics` (235) y la vista previa del piloto (455) no tiene change dueño. `ref` en el pedido: lo construye el bloque 1 (350, `orders-reservations`) y la tabla lo mide bajo `growth-seo-analytics` (235). Evaluación del agente: el título del bloque 4 la une a `admin-orders-crm` (408) y la tabla la asigna a `sales-agent` (232). |
| M9 Bento y masonry | Resuelto | 50 (primer recorte), 134-136 (definidos, técnica elegida en el design, respaldo con paginación), 398, 405 (puerta «recorrible sin JavaScript»). |
| M10 Imagen de entrada | Resuelto | 104 (todo adjunto pasa a una persona, sin visión). La regla no tiene tarea de construcción (N4). |
| M11 Webhook y bucle | Resuelto | 117 y 368 (firma, confirmación inmediata, procesamiento diferido con clave única). No menciona reutilizar el outbox existente; queda para el design. |
| M12 Caso sin tomar | Resuelto | 105 (respuesta fija al derivar), 125 (5 minutos, aviso sonoro y visual), 426 (puerta). La respuesta fija no figura en la lista de construcción del bloque 2 (N4). |
| M13 Dos adaptadores para todo | Resuelto | 176 y 189-190 (solo canal y modelo). Coincide con D5 de `design.md` y con `config.yaml`. |
| M14 Interruptor global y tope de gasto | Resuelto | 108 (interruptor), 115 (tope de US$10 y corte), 385 (tope de pasos), 439 (hoja de costos). Ninguna puerta lo mide (ver B3). |
| M15 Medición del piloto | En parte | 453, 460 y 461 (medir sobre borradores, mínimo de conversaciones), 465 (modo de lanzamiento claro). La puerta de 30 conversaciones y 5 pedidos no se puede cumplir con el plan B del simulador (N1). |
| M16 Riesgos de Meta y cifras | Resuelto | 203 (US$59 con fuente, fecha y equivalencia en Bs «por confirmar»), 206, 208 (ventana de 24 h), 269 (riesgo del alta del número). |
| M17 Alternativas y coexistencia | Resuelto | 192-208 (explicación y tabla A/B), 210-221 (alternativas descartadas). |
| M18 «Día N» frente a la fecha | Resuelto | El plan usa «bloques» y no tiene «Día N». `grep "Día [0-9]"` da 0. |

## 2. Hallazgos nuevos (la reescritura los introdujo)

Desglose: 0 Blocker, 6 Major, 5 Nit. El resumen del revisor decía «2 Majors nuevos»; sus encabezados listan 6 Major (N1 a N6) y 5 Nit (N7 a N11). Aquí se cuenta por encabezados. Los nombres Nit del revisor ("Minor") se normalizan a Nit.

### N1. El piloto exige algo que el propio piloto construye - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `448-455, 269, 387, 481-483`
* **Discrepancy Description**: La línea 450 dice que el piloto empieza con el número real conectado. La línea 452 pone la producción dentro del piloto. Un número real, o el de prueba de Meta, solo envía webhooks a una URL pública con HTTPS, es decir, servidor, dominio y DNS. La línea 387 ya reconocía esa dependencia como túnel opcional. El plan B de la línea 269 («el piloto empieza con el simulador y con el número de prueba de Meta») no se sostiene sin servidor. Con el simulador no hay clientas reales, así que la puerta de la línea 460 («30 conversaciones y 5 pedidos») no se puede cumplir.
* **Rationale & Recommendation**: Separar el piloto en dos pasos: primero un despliegue mínimo con HTTPS (líneas 452 y 459), después la conexión del número y la ventana de 7 días. O declarar que sin servidor no hay piloto, como dice la línea 481.

### N2. «Sin servicios de pago» contradice la demo con DeepSeek - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `24, 364, 443, 475` (comparar con `40, 74, 100, 187`)
* **Discrepancy Description**: La demo debe correr con adaptadores locales y sin ningún servicio de pago (24, 443). El adaptador local del modelo es el «modelo guionado» (187), que no puede atender el chat libre del Live (74). La demo mínima pide un «agente que responde con datos reales» (40). Con modelo guionado solo contesta lo previsto. Con DeepSeek es un servicio de pago, y el bloque 2 exige una cuenta con saldo (364, 475).
* **Rationale & Recommendation**: Declarar qué modelo corre el ensayo del bloque 5 y qué significa «sin servicio de pago». Por ejemplo, DeepSeek es el único servicio de pago permitido, o el ensayo usa el modelo guionado y el agente real se muestra solo con la evaluación.

### N3. El bloque 3 depende del bloque 2 y no lo declara - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `391, 396, 402, 368, 369, 179`
* **Discrepancy Description**: El bloque 3 dice «antes de empezar: bloque 1 cerrado». Su puerta mide el flujo «carrito, código y mensaje», y en la demo el botón abre el simulador (396). Ese simulador es el puerto del canal y su pantalla vive en el panel; pertenece al bloque 2 (368). El bloque 2 también carga con interfaz de panel (simulador, interruptor global de 369), pero su change no la nombra como trabajo de interfaz ni con `ux-plan-review` (179).
* **Rationale & Recommendation**: Incluir el bloque 2 en «antes de empezar» del bloque 3, o asignar el simulador a un bloque propio. Anotar en el bloque 2 que lleva interfaz de panel.

### N4. Reglas del texto que ningún bloque construye - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `89, 91-92, 104-107, 427; bloques 362-387 y 408-429`
* **Discrepancy Description**:
  * Reservas: el congelamiento por comprobante o por «tomar caso», con tope de 24 h (91), depende del caso tomado (bloque 4) y de la detección del comprobante (bloque 2), y el bloque 1 no lo lista. El pago sobre una reserva vencida (92: abre un caso, vuelve a apartar u ofrece alternativa) no aparece en ningún bloque ni puerta. La duración «se cambia desde el panel» (89) y no hay pantalla de configuración en ningún bloque.
  * Agente: el aviso «soy un asistente automático» (107), la respuesta fija al derivar (105) y la derivación de adjuntos (104) no figuran en «Se construye» del bloque 2. La derivación de adjuntos sí se mide en la puerta del bloque 4 (427) pero se construye en el bloque 2.
* **Rationale & Recommendation**: Añadir cada regla a «Se construye» del bloque que corresponda. El pago tardío necesita una puerta, porque toca el mayor riesgo declarado (7).

### N5. No se dice cuándo se consume el código de un solo uso - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `80-86, 349, 357, 371`
* **Discrepancy Description**: «Un solo uso» no fija el momento de consumo. Si se consume al leer el pedido, el agente no puede leerlo dos veces, y una conversación de varios turnos o un reintento del bucle lo necesitan (la línea 85 mandaría a la clienta a armar el pedido en el chat). Si se consume al apartar, la regla es distinta. Además, el código es corto, dura 24 h y la emisión es un endpoint público de la tienda hacia la API (80), sin límite de emisión ni protección contra adivinación. Quien lo escriba desde otro teléfono vería el carrito de otra persona.
* **Rationale & Recommendation**: Fijar el momento de consumo y añadir al bloque 1 un límite de emisión y un código no adivinable. El detalle fino va al design de `orders-reservations`.

### N6. Quién escribe como persona en un chat no está construido - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `32, 106, 202, 384, 414`
* **Discrepancy Description**: La línea 106 dice que cuando una persona escribe, el agente se calla, y la puerta de 384 lo mide en el bloque 2. La opción B (202) dice que los chats del agente «se leen en el panel», pero ningún bloque construye una pantalla donde la persona escriba la respuesta. Con la opción A, el mensaje de la persona llega por la app del celular y habría que detectarlo como eco del canal; tampoco se menciona. El paso 3 del guion (32: «una persona lo toma») puede entenderse como solo tomar y confirmar pago.
* **Rationale & Recommendation**: Decir cómo escribe una persona en cada opción y en qué bloque se construye.

### N7. Circularidad de los 20 casos sembrados - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `54, 374, 381, 420, 429`
* **Discrepancy Description**: Los mismos 20 casos sembrados prueban que el validador bloquea (381), sirven para ajustar y son la evaluación de reserva si no llegan chats (54, 420). Con 20 chats, un tercio para ajuste deja unos 13 retenidos, y «0 inventados» y «90 %» sobre 13 casos tienen poca fuerza. La línea 429 ya admite que solo bloquea el modo autónomo.
* **Rationale & Recommendation**: Escribir que la evaluación con casos sembrados no demuestra nada sobre el modelo real y decirlo en la reunión. La línea 420 ya lo dice a medias.

### N8. Una reserva con varias variantes no tiene atomicidad - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `94, 348, 355, 371, 383` (y `services/api/ARCHITECTURE.md` líneas 162-163)
* **Discrepancy Description**: Cada comando de la cola es por variante y se procesa uno a uno. Un carrito con 3 variantes son 3 comandos, y el plan no dice qué pasa si dos se aceptan y uno se rechaza (liberar el resto o pedido parcial). La cola es asíncrona (202 y consulta), así que la herramienta «apartar par» (371) debe esperar el estado final, y la latencia de 383 lo incluye.
* **Rationale & Recommendation**: Una línea en el bloque 1 y el detalle en el design.

### N9. La puerta del bloque 0 no tiene cifra, contra `tasks.md` 3.1 - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `332-336`
* **Discrepancy Description**: `tasks.md` 3.1 verifica «una cifra en cada bloque (0 a 5) y en el piloto». La puerta del bloque 0 no tiene ninguna cifra; las demás sí.
* **Rationale & Recommendation**: Añadir una cifra («20 specs», «0 avisos de propósito») o relajar la verificación de la tarea.

### N10. El bloque 1 crea al cliente «con su primer mensaje» pero no recibe mensajes - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `346, 76`
* **Discrepancy Description**: El canal es del bloque 2. El bloque 1 solo puede crear al cliente por comando y mediante prueba, y su puerta no lo prueba.
* **Rationale & Recommendation**: Decir «el comando de crear cliente en el bloque 1, el disparo desde el mensaje en el bloque 2».

### N11. Un recorte contradice una decisión cerrada - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `52, 54, 249, 416, 448-455`
* **Discrepancy Description**: La cola de aprobación del copiloto es el recorte número 4 (52), pero el piloto corre en copiloto (249). Si se recorta, ningún bloque la construye después y el piloto no la lista (448-455).
* **Rationale & Recommendation**: Añadirla a «Piloto» como pendiente si se recorta.

## 3. Documentos de contexto desalineados con el borrador

Son notas para la tarea 3.2 de `tasks.md`, no hallazgos sobre el borrador.

* `design.md`:
  * Línea 12: ruta `review/consolidated_review_report.md`. Ahora está en `review/ronda-1/`.
  * Línea 43 (D4): dice que `ROADMAP.md` contiene «fechas, puerta medible por día». El borrador no tiene fechas por bloque (línea 21) y las puertas son por bloque.
  * Línea 62 (D10): dice «seis archivos». Hay una carpeta `ronda-1` y habrá una de la ronda 2.
* `proposal.md`: líneas 13 y 36 repiten «review/ (seis informes)».
* `openspec/config.yaml`:
  * Línea 18 sigue diciendo «cupones por Live». El roadmap los saca (líneas 282 y 290).
  * Línea 20: «cuentas por correo pendiente». La tarea 3.2 ya la elimina.
  * Línea 26: «consola del Live». El roadmap la saca (línea 280).
  * Conviene que la tarea 3.2 nombre estas tres líneas.
* `tasks.md`: línea 36 coincide con el borrador (338). La verificación 3.1 `grep "Día [0-9]"` pasa.

## 4. Comprobaciones de código que hizo el revisor

* `services/api/src/media/infrastructure/lifecycle/media-lifecycle.ts:37`: `setInterval(... purgeOld, DAY_MS)`. Es un barrido diario; el de vencimientos pide segundos, así que se reutiliza el patrón y no el código.
* `reserved` en `services/api/src/inventory/infrastructure/persistence/typeorm-stock-processing.adapter.ts` (líneas 138-203): se lee, ningún comando lo modifica. La línea 140 del borrador es correcta.
* `package.json` raíz: existen `check`, `check:full`, `skills:check`, `db:seed:catalog` y `db:seed:photos`. El glosario (310-311) es exacto.
* `apps/shop/src/lib/ref.ts` y `middleware.ts` existen. La cookie `ref` de la línea 142 es correcta.

## 5. Archivos leídos por el revisor

Todos completos, sin archivos que no pudiera leer. Las comprobaciones de código fueron búsquedas puntuales, no lecturas completas de los proyectos.

* `C:/Users/SISTEMA/.claude-personal/plugins/cache/egm/egm/0.1.1/agents/zoom_out.md`
* `C:\Users\SISTEMA\.claude-personal\plugins\cache\egm\egm\0.1.1\resources\document_standards\zoom-out-standard.md`
* `J:\www\Clic Moda SCZ\openspec\changes\roadmap-realignment\roadmap-draft.md` (1-483)
* `J:\www\Clic Moda SCZ\openspec\changes\roadmap-realignment\review\ronda-1\consolidated_review_report.md` (1-674)
* `J:\www\Clic Moda SCZ\openspec\changes\roadmap-realignment\proposal.md`
* `J:\www\Clic Moda SCZ\openspec\changes\roadmap-realignment\design.md`
* `J:\www\Clic Moda SCZ\openspec\changes\roadmap-realignment\tasks.md`
* `J:\www\Clic Moda SCZ\openspec\config.yaml`
* `J:\www\Clic Moda SCZ\services\api\ARCHITECTURE.md`
