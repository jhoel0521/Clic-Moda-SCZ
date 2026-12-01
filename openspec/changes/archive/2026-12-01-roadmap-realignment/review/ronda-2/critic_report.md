# Goldfish Review Report

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\roadmap-realignment\roadmap-draft.md` (`FeatureRange, lines 1-318`)

**Nota de alcance.** El archivo tiene 484 líneas. El rango pedido (1-318) llega hasta el Glosario. Los tres revisores leyeron también las líneas 319-484 (bloques, piloto, pedidos externos) porque el rango las usa. Los hallazgos que dependen de esas líneas lo dicen en su texto.

**Lectura rápida.** No hay Blockers. El documento sirve como plan que reemplaza a `ROADMAP.md`: problema, metas, arquitectura, puertos y fuera de alcance están bien. Los problemas están en cinco zonas. (1) Las alternativas descartadas no cumplen la regla del estándar. (2) La reserva de stock no está diseñada y choca con el código. (3) El validador del agente, la evaluación y la demo con modelo guionado prometen más de lo que miden. (4) Varias reglas de seguridad, concurrencia y respuesta humana quedan sin diseño. (5) Hay inconsistencias internas entre tablas, recortes y bloques.

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-design` | completed | Todos los de GoldfishContext (`proposal.md`, `design.md`, `tasks.md`, `config.yaml`, `ARCHITECTURE.md`, `auditoria.md`, `README.md`, `ROADMAP.md`), el target completo (484 líneas), el estándar `feature-spec-standard.md` y su persona. No dejó ninguno sin leer. Hizo búsquedas de código en `services/api` y `apps/shop`. |
| `egm-structural` | completed | Los mismos archivos de GoldfishContext, el target completo, el estándar y su persona. No dejó ninguno sin leer. Hizo búsquedas de código en `services/api` y `apps/shop`. |
| `egm-style` | completed | Los mismos archivos de GoldfishContext, el target completo y el estándar de estilo. No dejó ninguno sin leer. Hizo búsquedas de código en `services/api` y `apps/shop`. |

Ningún hallazgo depende de un archivo que su revisor no haya leído. Hay dos hallazgos de confianza baja, marcados abajo, porque su base no es un archivo leído sino una afirmación sin comprobar en el código o un comportamiento externo.

## Resumen por severidad

| Severidad | Cantidad |
| --- | --- |
| Blocker | 0 |
| Major | 21 |
| Nit | 12 (el último es solo una lista de afirmaciones verificadas, sin cambio pedido) |

Criterio: Blocker sería algo que haga el roadmap incorrecto o inutilizable como plan. Nada llega a eso. El revisor de diseño calificó como Blocker la regla de alternativas; aquí queda como Major porque el plan sigue siendo utilizable y se corrige con filas nuevas.

## Prioritized Findings (Blockers -> Major -> Nits)

### Alternativas descartadas sin trade-offs y sin las decisiones de mayor riesgo - Severity: Major
* **Reviewer Lens:** `egm-design`, `egm-structural`, `egm-style`
* **Affected Scope:** líneas 210-221; también 94, 102, 128-130, 187, 245
* **Discrepancy Description**: La fila de DeepSeek Flash (218) descarta «Otros modelos» con «Lo eligió el socio por costo». Eso no es un motivo técnico, atribuye la decisión a una persona sin enlace y no compara ningún modelo ni cifra. Las líneas 187 y 245 dicen «Elegido», pero 245 y 271 lo condicionan a pruebas. Otras filas dan motivos sin cifra (214-216, 220 «son pocas páginas» sin límite). Faltan las alternativas de las decisiones más arriesgadas: mecanismo de reserva (contador `reserved`, tabla de reservas con vencimiento o bloqueos), vencimiento por barrido o perezoso, copiloto frente a autónomo, y bucle del LLM frente a un flujo determinista para la entrada por código de carrito. Esa última alternativa quitaría por construcción parte del riesgo de datos inventados. La fila 219 es débil: el puerto del modelo ya evita el atamiento; el trade-off real es que el bucle comparte proceso con la cola de stock y el catálogo.
* **Rationale & Recommendation**: Agregar las filas que faltan con costo, complejidad y riesgo. En la fila 218, nombrar las alternativas realmente comparadas con su costo, o quitarla. Cambiar «Elegido» por «Propuesto por costo; se confirma si pasa 20 de 20 llamadas válidas (bloque 2) y la evaluación (bloque 4)».

### La reserva «sobre la cola de stock» choca con el código y no tiene modelo de datos - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** líneas 94, 177, 227, 347, 355
* **Discrepancy Description**: El texto dice que reservar, liberar y vencer son «comandos nuevos» de la cola. En el código, `stock_commands` tiene una restricción que solo admite `RECEIVE`, `WITHDRAW` y `ADJUST` (`services/api/src/shared/infrastructure/database/migrations/1794400000003-CreateStockCommands.ts`). `stock_movements` repite esa restricción y exige `delta <> 0` (`1794400000004-CreateStockTables.ts`). `COMMAND_TYPES` está fijado en `inventory/domain/value-objects/command-values.ts` y `StockPolicy.decide` conoce solo esos tres tipos. Reservar mueve `reserved`, no `on_hand`, lo que rompe `delta <> 0` y el saldo por movimiento. Además, un contador no dice a qué pedido pertenece cada unidad ni cuándo vence, así que hace falta una tabla de reservas con vencimiento (177), que no se menciona. La cola es asíncrona (`ARCHITECTURE.md` 160-164), pero «apartar par» del agente es una herramienta síncrona. Un comando en reintento bloquea a los siguientes de su variante (`ARCHITECTURE.md` 162), justo el caso de las 50 reservas.
* **Rationale & Recommendation**: Decidir en el roadmap, o fijar como primera tarea de `orders-reservations`, si la reserva es una escritura transaccional directa con UPDATE condicional en vez de un comando de la cola. Documentar la alternativa descartada. Ajustar las líneas 94 y 347.

### El límite de 2 reservas por teléfono no es atómico - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** líneas 93, 114, 276, 358
* **Discrepancy Description**: La cola serializa por variante, no por teléfono. Varias peticiones simultáneas del mismo teléfono sobre variantes distintas pueden pasar el límite. La puerta (358) solo prueba la tercera reserva en secuencia.
* **Rationale & Recommendation**: Definir el mecanismo (bloqueo por teléfono o restricción única) y agregar una prueba concurrente a la puerta del bloque 1.

### El congelamiento de la reserva anula la defensa contra el acaparamiento - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** líneas 91, 104, 276
* **Discrepancy Description**: Un comprobante congela el vencimiento hasta 24 h, y 104 trata cualquier adjunto de un chat con par apartado como comprobante. Una foto cualquiera congela el stock 24 h. Con teléfonos baratos, el riesgo de 276 queda sin mitigar.
* **Rationale & Recommendation**: Que el congelamiento lo active una persona, no el adjunto. Poner un tope global de reservas congeladas y una métrica de pares congelados sin pago.

### Máquina de estados y confirmación de pago sin transiciones ni idempotencia - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** líneas 91, 92, 95, 123
* **Discrepancy Description**: Hay cuatro estados del pedido pero no sus transiciones. No se dice si un pago sobre reserva vencida pasa de `vencido` a `apartado` y luego a `pago confirmado`, quién lo decide, ni cómo se evita que dos personas confirmen a la vez. «Confirmar pago» y «cancelar» no son idempotentes en el texto. Es el núcleo de la promesa de 0 pares vendidos dos veces.
* **Rationale & Recommendation**: Definir la tabla de transiciones y la idempotencia, y reflejarla en la puerta del bloque 1.

### El validador, control central del agente, tiene el mecanismo diferido - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** líneas 102, 229, 381, 429
* **Discrepancy Description**: «El mecanismo de detección se decide en el design de `sales-agent`». Sin él no se sabe si «20 de 20» es alcanzable. No se trata cómo se detectan precios en formatos bolivianos («Bs 250», «250 bolivianos», en palabras), tallas en palabras ni disponibilidad sin cifra («te queda uno»). La puerta usa casos sembrados por el propio desarrollador, que miden cobertura de casos conocidos, no la capacidad del validador.
* **Rationale & Recommendation**: Definir qué quiere decir «salió de una herramienta» y agregar un conjunto adversarial que el constructor no haya visto.

### La evaluación no tiene potencia estadística ni independencia - Severity: Major
* **Reviewer Lens:** `egm-design`, `egm-style`
* **Affected Scope:** líneas 237, 420, 429, 462 (420, 429 y 462 fuera del rango pedido)
* **Discrepancy Description**: Con 20 chats y un tercio para ajustar quedan unos 13 retenidos. Con 13 casos, «90 %» tolera un solo error y «0 inventados» casi no demuestra nada. Califica el mismo desarrollador que ajustó los textos y que es socio (237). En el piloto, 0 inventados en 30 conversaciones tampoco da un intervalo útil. Además, 232 y 462 usan el mismo umbral de 90 % para métricas distintas (respuestas correctas frente a borradores aprobados sin editar).
* **Rationale & Recommendation**: Declarar la limitación en el documento y no presentar «0 inventados» como garantía. Aclarar en 462 que es otra métrica.

### La demo corre con modelo guionado pero se presenta como agente real - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** líneas 24, 31, 41, 187, 383, 443, 475
* **Discrepancy Description**: La demo y el ensayo corren sin ningún servicio de pago, y el modelo local es guionado. DeepSeek necesita saldo. El guion (31) y la demo mínima (41) presentan al agente como si respondiera con datos reales. La puerta de 10 s p95 (383) no dice con qué modelo se mide: con el guionado no mide nada; con DeepSeek hay un servicio de pago en el flujo.
* **Rationale & Recommendation**: Decir a los socios que en la reunión el agente es guionado, y separar qué puertas corren con el modelo real y cuáles con el guionado.

### Concurrencia por chat y duplicados en el envío saliente - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** líneas 106, 117, 379, 384
* **Discrepancy Description**: La clave única por mensaje evita procesar dos veces un mensaje entrante, pero no evita dos ejecuciones simultáneas del agente sobre el mismo chat (dos mensajes seguidos, reintento tardío), con dos reservas o dos respuestas. Falta serializar por conversación. El envío saliente es «al menos una vez» en el patrón de outbox (`ARCHITECTURE.md` 210): si el envío sale y falla el marcado, se duplica. La puerta (379) solo prueba el reintento entrante. En la pausa por mensaje humano (384), una ejecución en vuelo debe revisar el estado de pausa al enviar.
* **Rationale & Recommendation**: Serializar por conversación, decir cómo se evita el duplicado saliente y comprobar la pausa justo antes de enviar.

### No hay vía para que una persona escriba a la clienta; ventana de 24 h sin diseñar - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** líneas 122, 196-205, 208, 412-418 (412-418 fuera del rango pedido)
* **Discrepancy Description**: En la opción B el número vive solo en la API y la app del celular no sirve para él; 202 dice que los chats «se leen en el panel» (solo lectura). El bloque 4 no incluye escribir mensajes desde el panel, así que «persona atendiendo» (122) no puede atender en B. En A, detectar que una persona escribió desde la app exige eco de mensajes del proveedor, que no se menciona (confianza baja: el revisor lo señaló sin comprobarlo). La regla de 24 h (208) no se diseña para avisos del sistema como «tu reserva venció» o «pago confirmado», que pueden salir fuera de ventana y exigir plantilla.
* **Rationale & Recommendation**: Agregar la entrada de mensajes manuales al bloque 4 y tratar la ventana de 24 h y las plantillas.

### El aviso de casos sin tomar depende de una pestaña abierta; sin plan fuera de horario - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** líneas 59, 105, 115, 118, 124-125, 231
* **Discrepancy Description**: El aviso sonoro y visual (125) solo funciona con el panel abierto en primer plano. Los navegadores móviles suspenden pestañas y bloquean audio sin gesto del usuario (confianza baja: es comportamiento externo, no verificado en el código). El equipo trabaja desde el celular. La clienta recibe «Te atiende una persona en unos minutos» (105) sin plan si no hay nadie (fuera de horario, durante el Live, o con el tope de gasto o el modelo caídos, que mandan todo a personas). No se define el mecanismo de «5 s» (231): sondeo o tiempo real.
* **Rationale & Recommendation**: Definir horario, mensaje fuera de horario, escalamiento a los N minutos y un canal de aviso que no dependa de la pestaña.

### Comprobantes y adjuntos: almacenamiento y acceso sin definir - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** líneas 104, 126, 429
* **Discrepancy Description**: Meta entrega los adjuntos con vigencia limitada, hay que descargarlos y guardarlos, y el documento no dice dónde. El módulo de medios es del catálogo público y `MediaAdminController` exige `@Roles('GERENTE')` (`services/api/src/media/infrastructure/http/media-admin.controller.ts`, líneas 44-45). Atención y Despacho, que confirman pagos (126), no podrían ver un comprobante con el control actual. Son datos sensibles sin retención ni borrado definidos. La puerta de 429 («100 % pasan a una persona») no cubre que la persona pueda verlos.
* **Rationale & Recommendation**: Definir almacenamiento privado, quién ve, retención y borrado.

### Seguridad: identidad inyectada, agotamiento del tope de gasto, código de carrito y retención - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** líneas 80-84, 102, 112-118, 275, 357
* **Discrepancy Description**: El modelo no recibe el teléfono (112), pero «apartar par» necesita saber para quién y se limita por teléfono (93). Debe quedar escrito que el servidor inyecta teléfono y chat y que el modelo nunca los elige. El tope de US$10 con corte global (115) permite que un atacante con muchos teléfonos deje sin agente a todos; el límite de 40 mensajes por chat no lo frena. Falta un límite global antes de llamar al modelo. El código se envía por WhatsApp y no se liga a un teléfono, así que otro teléfono puede reclamarlo; no se fijan longitud, entropía ni límite de emisión. No queda claro si «leer pedido por código» lo consume (357 habla del segundo uso): si lo consume al leer, un reintento o un fallo del modelo lo pierde. 275 no menciona que DeepSeek es un tercero fuera del país, y las conversaciones pueden traer nombres y direcciones. No hay política de retención ni de borrado, ni se dice quién anonimiza (113).
* **Rationale & Recommendation**: Escribir cada uno de estos puntos como regla o como tarea explícita del change que corresponda.

### Costos, capacidad y límites de escala sin estimar - Severity: Major
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** líneas 24, 33, 99, 114-115, 203-206, 227, 261-276, 439
* **Discrepancy Description**: El único número de carga es 50 reservas simultáneas. Faltan conversaciones por día, mensajes y tokens por conversación, la ráfaga de un Live y los límites del proveedor del modelo. El estándar pide límites de escala y el documento no tiene ninguno: el procesador de la cola es de un solo sondeo (`ARCHITECTURE.md` §12; 200 ms por defecto en `shared/infrastructure/config/env.schema.ts`), los textos completos en las instrucciones (99) no dicen tope de páginas ni de tokens, y la frecuencia del barrido que debe liberar en 60 s (227) no está declarada ni se dice qué pasa con dos instancias. Faltan fallos del canal: el webhook cae y Meta reintenta durante días, y la ventana de 24 h vence con una reserva abierta (208 frente a 91). La hoja de costos queda en el bloque 5 (439), después de decidir la arquitectura. US$10 del modelo, US$59 del proveedor, servidor y dominio se comparan con ventas de menos de 5 mil Bs al mes, sin umbral de rentabilidad. La tarifa de Meta está por confirmar (206) y no hay pedido externo para ella, aunque sí lo hay para +591 (480).
* **Rationale & Recommendation**: Agregar una fila de límites de escala a «Riesgos y plan B», adelantar la hoja de costos y pedir la tarifa de Meta como pedido externo.

### El cronograma no está dimensionado - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** líneas 20-24, 46-55, 265-266, 338-447 (bloques, fuera del rango pedido)
* **Discrepancy Description**: Hoy es 2026-12-01 y el punto fijo es 2026-12-06: cinco días, un desarrollador, seis changes con propuesta, revisión de interfaz, hook completo y `ux-check`. El orden de recorte suelta piezas pequeñas (masonry, clientes, textos, copiloto, número de prueba, evaluación); la demo mínima ya contiene reservas, código, canal, agente con herramientas, validador y tablero, que es lo más riesgoso, y no se recorta. No hay estimación por bloque ni criterio para renegociar si la demo mínima misma no cierra. El plan B de 265 no cubre ese caso.
* **Rationale & Recommendation**: Estimar esfuerzo por bloque y escribir qué se le dice a los socios si el bloque 1 o 2 se retrasa.

### El frente «Evaluación del agente» apunta a un change y un bloque que no coinciden - Severity: Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** líneas 229, 231, 232 (y 408-429, fuera del rango pedido)
* **Discrepancy Description**: El frente se asigna a `sales-agent` pero al bloque 4. Ese bloque pertenece a `admin-orders-crm` (231), y en el plan por bloques solo nombra ese change y contiene la evaluación. No se sabe qué change entrega la puerta.
* **Rationale & Recommendation**: Asignar la evaluación a un solo change, o nombrar a los dos en el bloque 4.

### El recorte 4 deja al piloto sin su mecanismo - Severity: Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** líneas 54, 130, 249
* **Discrepancy Description**: El recorte 4 suelta la cola de aprobación del copiloto. La decisión cerrada de 249 dice que el piloto corre en copiloto, y 130 exige que una persona apruebe desde el tablero. Si se recorta, el piloto queda sin la forma de aprobar.
* **Rationale & Recommendation**: Agregar una nota: si se recorta la cola, ese trabajo pasa a ser lo primero del piloto, o el piloto no arranca.

### El `ref` se construye en el bloque 1 pero se mide en el piloto - Severity: Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** líneas 84, 235 (y 350, fuera del rango pedido)
* **Discrepancy Description**: El `ref` se guarda con el carrito y pasa al pedido (84), y eso se construye en el bloque 1. «100 % de los pedidos con su `ref`» (235) está asignado a `growth-seo-analytics` y al Piloto. El frente y la construcción no coinciden.
* **Rationale & Recommendation**: Mover esa medida a la puerta del bloque 1, o explicar por qué se mide después.

### La prueba de contrato contra el adaptador real es obligatoria en una parte y opcional en otra - Severity: Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** líneas 54, 176 (y 387, fuera del rango pedido)
* **Discrepancy Description**: La regla transversal dice que la misma prueba de contrato corre contra ambos adaptadores (176). La puerta del bloque 2 la deja «opcional, fuera de la puerta» y el recorte 5 (54) la suelta.
* **Rationale & Recommendation**: Reformular 176: la prueba corre contra el adaptador real cuando exista el número de prueba, y siempre contra el local.

### El adaptador real del canal es ambiguo entre las opciones A y B - Severity: Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** líneas 186, 255 (y 368, fuera del rango pedido)
* **Discrepancy Description**: 186 dice «Cloud API directo con Meta, o un proveedor con coexistencia», pero el bloque 2 construye un solo adaptador real llamado «Cloud API de Meta». No se dice si cubre la opción A (proveedor) o solo la B, y la decisión está abierta (255).
* **Rationale & Recommendation**: Decir qué cubre el adaptador construido y qué queda para después de la decisión.

### El bloque 3 depende del simulador, que se construye en el bloque 2 - Severity: Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** líneas 86, 134-136 (y 391, fuera del rango pedido)
* **Discrepancy Description**: En la demo, «Pedir por WhatsApp» abre el simulador (86), pero el bloque 3 solo lista el bloque 1 como requisito previo. El orden de dependencias no queda definido.
* **Rationale & Recommendation**: Declarar la dependencia del bloque 3 al bloque 2 para esa parte, o dar el simulador a la tienda con un alcance mínimo.

### Valores por defecto contados como decisiones cerradas - Severity: Nit
* **Reviewer Lens:** `egm-style`, `egm-structural`
* **Affected Scope:** líneas 196, 241-259
* **Discrepancy Description**: «Cerradas» incluye el piloto en copiloto y el agente con dos entradas como «valor por defecto adoptado el 2026-12-01» (248-249). Un valor por defecto no es una decisión cerrada. «Cerradas», «Abiertas» y `**Coexistencia**` (196) son negritas, no encabezados, y no tienen ancla estable.
* **Rationale & Recommendation**: Crear una categoría «Adoptadas por defecto» y usar H3.

### El objetivo promete que no se pierde nada, pero la opción A pierde las listas de difusión - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** líneas 11-12, 14, 204
* **Discrepancy Description**: 14 dice «sin que el negocio pierda su WhatsApp Business, sus contactos ni sus llamadas», pero la opción A pierde las listas de difusión (204). Además, «responde al instante» (11-12) choca con el p95 de 10 s (229, 383).
* **Rationale & Recommendation**: «Sin perder contactos ni llamadas; la opción A pierde las listas de difusión» y «responde en 10 s o menos (percentil 95)».

### Cifras de terceros sin equivalencia, sin fuente o sin conversión - Severity: Nit
* **Reviewer Lens:** `egm-style`, `egm-structural`
* **Affected Scope:** líneas 203, 206, 268
* **Discrepancy Description**: US$59 aparece sin Bs y sin decir qué incluye, mientras que 268 lo compara con «5 mil Bs al mes». 206 (1.000 mensajes gratis desde 2026-10-01) no tiene fuente ni fecha de consulta, a diferencia de 203. Ninguna cifra trae enlace.
* **Rationale & Recommendation**: Poner una cifra aproximada en Bs marcada como estimación, y fuente y fecha o la marca «no verificada» en 206.

### «Ningún comando la mueve» es impreciso - Severity: Nit
* **Reviewer Lens:** `egm-style`, `egm-design`
* **Affected Scope:** línea 140
* **Discrepancy Description**: La columna `reserved` existe y el catálogo la resta (`services/api/src/catalog/infrastructure/persistence/sql-public-catalog.reader.ts`, líneas 20 y 152) y la cola la lee para el rechazo `BELOW_RESERVED` (`inventory/domain/stock-policy.ts`, línea 21). El revisor de estructura solo buscó el nombre y no comprobó que ningún comando la mueva (confianza baja en esa parte).
* **Rationale & Recommendation**: Escribir «ningún comando de la cola crea ni libera reservas».

### Eventos «que la API ya publica» sobreprometen - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** líneas 190, 282
* **Discrepancy Description**: Hoy solo se publica `stock.applied` (`services/api/src/inventory/domain/events/stock-applied.event.ts`) y `ARCHITECTURE.md` (línea 211) no menciona suscriptores en producción.
* **Rationale & Recommendation**: «Eventos que la API publicará». Quitar también «si algún día hacen falta» en 190.

### Los Non-Goals están lejos de los Goals y el glosario va antes del plan - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** líneas 9-16, 278-282, 302-319
* **Discrepancy Description**: El estándar agrupa Metas y No metas; aquí están separados por unas 270 líneas con una frase puente (16). El glosario (302-317) va antes del plan por bloques (319), que es la sección de ejecución.
* **Rationale & Recommendation**: Una sección «Alcance» o un título «Metas y fuera de alcance», y el glosario al final.

### Formato menor: diagrama sin lenguaje, acentos faltantes y celdas vacías - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** líneas 147-169, 212-221
* **Discrepancy Description**: El bloque de código del diagrama no lleva etiqueta de lenguaje, y sus comentarios (152-154) van sin acentos. En la tabla de alternativas, la primera celda queda vacía en varias filas (215, 216, 219 y siguientes).
* **Rationale & Recommendation**: Usar ` ```text `, acentuar y repetir la decisión en cada fila.

### Historial interno y repeticiones - Severity: Nit
* **Reviewer Lens:** `egm-style`, `egm-structural`
* **Affected Scope:** líneas 3, 16, 50, 130, 135, 321, 372, 398
* **Discrepancy Description**: «Corregida tras la revisión del plan» (3) es historial interno, y no enlaza con la versión que reemplaza. La frase de 16 repite la sección «Fuera de alcance». «Es lo primero que se recorta» está en 50, 135 y 398. «Ninguno tiene fecha ni hora» (321) repite 21 y 247. «El agente produce borradores siempre» (130) repite 372.
* **Rationale & Recommendation**: Dejar cada afirmación en un solo lugar.

### Términos ambiguos o inconsistentes - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** líneas 176, 298-299
* **Discrepancy Description**: «El día del pago» (176) no dice de qué pago. «El cliente» (298) y «los socios» (299) nombran al mismo grupo.
* **Rationale & Recommendation**: «Hasta que los socios compren el servicio» y usar «socios» en ambos.

### La tabla de frentes y las puertas de bloque duplican redacciones - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** líneas 225-235 (y 353-360, fuera del rango pedido)
* **Discrepancy Description**: «Hecho cuando» y «Puerta de salida» miden lo mismo con textos distintos (por ejemplo, 227 frente a 355-358).
* **Rationale & Recommendation**: Que la tabla remita a la puerta del bloque, para tener una sola fuente.

### Afirmaciones verificadas sin hallazgo - Severity: Nit
* **Reviewer Lens:** `egm-design`, `egm-structural`, `egm-style`
* **Affected Scope:** líneas 59, 62, 94, 141-142, 329
* **Discrepancy Description**: Son correctas: el barrido de imágenes (`services/api/src/media/infrastructure/lifecycle/media-lifecycle.ts`, `purge-obsolete-media.use-case.ts`), la cookie `ref` (`apps/shop/src/lib/ref.ts`, `apps/shop/src/middleware.ts`), `sitemap.xml`, `robots.txt` y datos estructurados (`apps/shop/src/pages/`). Los datos del negocio de 59 y 62 los respaldan `config.yaml` y `auditoria.md`. «13 specs» (329) cuadra con `tasks.md` 2.2 y 2.3. No requieren cambios.
* **Rationale & Recommendation**: Se listan solo para que no se vuelvan a verificar.

## Archivos leídos por los revisores

Los tres leyeron `roadmap-draft.md` completo (484 líneas), `proposal.md`, `design.md`, `tasks.md`, `config.yaml`, `ARCHITECTURE.md`, `auditoria.md`, `README.md` y `ROADMAP.md`. Design y structural leyeron además `feature-spec-standard.md` y su persona; style leyó el estándar de estilo. Ninguno dejó archivos sin leer. Ninguno abrió la carpeta `review/` porque no estaba en la lista.
