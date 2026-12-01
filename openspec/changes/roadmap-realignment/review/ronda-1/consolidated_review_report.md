# Informe consolidado de revisión

**Documento revisado:** `openspec/changes/roadmap-realignment/roadmap-draft.md` (336 líneas; FeatureRange 1-184, DetailedRange 185-336)
**Fecha:** 2026-12-01
**Informes consolidados:** etapas 5, 6, 7, 8 y 9 (archivos `zoom_out_report.md`, `comprehension_report.md`, `critic_report.md`, `intermediate_zoom_out_report.md` e `implementation_readiness_report.md`, en esta misma carpeta)

## 1. Resumen para quien decide

- **Veredicto:** el borrador no está listo para publicarse como `openspec/ROADMAP.md`. El día 1 empieza mañana (mié 2) y hay tres Blockers que cambian lo que se construye de miércoles a domingo.
- **Ítems consolidados:** 3 Blocker, 18 Major y 15 Nit (36 en total), a partir de 94 hallazgos sueltos.
- **Cambio 1 (B1):** decir si se trabaja el sábado y el domingo, definir la demo mínima del domingo 6 y fijar el orden de recorte. Hoy la línea 161 dice «no se trabaja el fin de semana» y los días 4 y 5 tienen puertas bloqueantes.
- **Cambio 2 (B2):** definir el código del carrito que «la API valida» y darle dueño y día (día 1 en la API, día 2 como herramienta del agente). Hoy ningún día lo construye y el paso 2 del guion depende de él.
- **Cambio 3 (B3):** añadir reglas de privacidad y abuso antes del sábado 5, cuando chats reales con datos de terceros se envían a DeepSeek: anonimización, límite de reservas por teléfono, tope de pasos y de gasto.
- **Recorte para liberar el calendario:** pasar producción empaquetada (M6) y los frentes de IA y SEO (M7) a la semana piloto, quitar la entrada de imagen del modelo (M10) y separar los chats de evaluación (M3).
- **Confianza:** varios revisores no leyeron los archivos de contexto. Los hallazgos que dependen de ellos están marcados como de menor confianza.

## 2. Estado de los revisores

Las cinco etapas corrieron al mismo tiempo, a pedido del autor. Ninguna etapa vio los hallazgos de otra y el documento no se editó entre etapas. La etapa 8 corrió por eso como segunda pasada independiente de zoom-out, no como revisión intermedia sobre un documento corregido. Todos los revisores corrieron en Claude Sonnet. Fueron diez corridas: todas terminaron y ninguna se reintentó.

| Etapa | Revisor | Estado | Límites de contexto |
|---|---|---|---|
| 5 | `egm-zoom-out` | completed | Leyó el borrador, el estándar y `proposal.md`. No leyó `design.md`, `tasks.md`, `config.yaml`, `ARCHITECTURE.md`, `auditoria.md`, `README.md` ni el `ROADMAP.md` anterior. Revisó código para dos hallazgos. |
| 5 | `egm-inventive-catalyst` | completed | Leyó solo el borrador. Ni contexto ni código. |
| 6 | `egm-comprehension` | completed | Leyó solo el documento, sin contexto (así lo pide la etapa). |
| 7 | `egm-design` | completed | El informe no declara límites. Cita `design.md`. Leyó el archivo completo aunque el rango era 1-184. |
| 7 | `egm-structural` | completed | Igual que `egm-design`. |
| 7 | `egm-style` | completed | Igual. Contó apariciones de `reserved` en el código. |
| 8 | `egm-zoom-out` (segunda pasada) | completed | Leyó el borrador, `proposal.md`, `design.md`, `tasks.md` y el estándar, y buscó en `services/api/src`. No leyó `config.yaml`, `ARCHITECTURE.md`, `auditoria.md`, `README.md` ni el `ROADMAP.md` anterior. |
| 9 | `egm-implementation-readiness` | completed | Leyó solo el rango 185-336, sin documentos de contexto. |
| 9 | `egm-codebase-details` | completed | Comprobó `pnpm check`, `pnpm check:full`, la cola de stock, el outbox, `docs/database.dbml`, `robots.txt` y Playwright. No comprobó `openspec list`, `openspec validate --all`, la skill `modern-web-guidance`, `AGENTS.md`, `stock-movements-events` ni `customer-accounts`. |
| 9 | `egm-style` | completed | Leyó solo el rango 185-336, sin contexto. |

**Los totales de tres informes no coinciden con sus propios encabezados.** La matriz de la sección 5 cuenta por encabezados:

| Etapa | Lo que dice el informe | Encabezados reales |
|---|---|---|
| 5 | 12 Major, 17 hallazgos | 1 Blocker, 13 Major, 4 Nit (18) |
| 7 | 12 Nit | 3 Blocker, 9 Major, 11 Nit (23) |
| 9 | 10 Major, 7 Nit | 4 Blocker, 9 Major, 8 Nit (21) |

Las etapas 6 (20) y 8 (12) coinciden. Hay además dos aclaraciones:

- El hallazgo de la etapa 9 sobre la tabla de pedidos externos lo escribió el sintetizador de esa etapa, no uno de los diez revisores. Aquí se identifica así.
- No se cuentan como hallazgos las «Notas de cierre» de la etapa 5, el «Cierre del revisor» de la etapa 6 ni el «Resumen del revisor para quien decide» de la etapa 8. Repiten hallazgos ya listados.

Los números de línea siguen el borrador de 336 líneas. La etapa 7 cita a veces una línea de más: 13 por 12 y 37 por 36. Aquí están corregidos.

## 3. Ítems consolidados

### Blocker

#### B1. El alcance de los días 1 a 5 no cabe en el calendario, y el documento se contradice sobre el fin de semana
- **Severidad:** Blocker.
- **Dónde:** líneas 12, 14-19, 161, 185-304.
- **Qué está mal:** la fila de riesgo de la línea 161 dice «No se trabaja el fin de semana». Sin embargo, el día 4 (sáb 5) carga el panel completo y la evaluación bloqueante del agente, y el día 5 (dom 6) carga producción, el ensayo y la reunión. Las dos cosas no pueden ser ciertas. El plan B («la demo muestra lo que haya») no define un mínimo ni dice qué se recorta primero si el día 2, que es el camino crítico, se atrasa. También hay dependencias encadenadas sin holgura: si el modelo falla la evaluación del sábado, el cambio de adaptador no tiene tiempo de reevaluarse.
- **Cambio en el documento:**
  1. Reescribir la fila de la línea 161 para decir si se trabaja o no el fin de semana.
  2. Añadir bajo «Guion de la demo» una «Demo mínima»: reserva, canal simulado, agente, carrito con código, tablero y confirmar pago.
  3. Añadir una lista ordenada de recorte. Por ejemplo: producción empaquetada, línea base y frentes de IA, GA4, feed infinito, estados «preparado» y «entregado».
  4. Añadir una fila de riesgo de plazo con su plan B.
- **Quién lo planteó:** etapa 5 zoom-out (Blocker, bajado a Major por el sintetizador de la etapa 5), etapa 6 hallazgo 10 (Major), etapa 7 `egm-design` con apoyo de `egm-style` (Blocker), etapa 8 hallazgo 1 (Blocker) y etapa 9 `egm-implementation-readiness` (Blocker, la parte del recorte).
- **Por qué Blocker:** la etapa 5 lo bajó porque el documento admite el problema. Se mantiene Blocker porque la contradicción de la línea 161 y la falta de un mínimo dejan sin definir qué se presenta el domingo 6, que es la razón de ser del plan. Tres de las cinco etapas lo calificaron Blocker.

#### B2. El código del carrito que «la API valida» no tiene definición, dueño ni día
- **Severidad:** Blocker.
- **Dónde:** líneas 17, 35, 66, 76, 207-214, 225-233, 253.
- **Qué está mal:**
  - El paso 3 de la compra y el paso 2 del guion dependen de un código validado por la API. El día 1 no construye su emisión ni su validación, y el día 2 no da al agente una herramienta que lea el pedido a partir del código. Solo aparece el día 3, en la tienda.
  - No se dice qué contiene, cuánto dura, si es de un solo uso ni si es el mismo que el `ref` del enlace (líneas 66 y 214).
  - Si los precios del carrito vienen del navegador sin recalcularse, se pueden manipular.
  - Tampoco se dice cómo el botón de la tienda abre el simulador del panel durante la demo.
  - De esto depende también cuándo y con qué dato se crea la clienta que llega desde la tienda: el teléfono llega con el mensaje de WhatsApp que trae el código.
- **Cambio en el documento:**
  1. Añadir al día 1 la emisión y validación del código (contenido, vigencia, uso único, relación con `ref`) y la regla de que precio y stock se recalculan siempre en el servidor.
  2. Añadir al día 2 la herramienta «leer pedido por código».
  3. En el día 3, decir que la tienda solo lo consume y cómo abre el simulador en la demo.
  4. Agregar una frase en «Cómo compra una clienta» que diga cuándo se crea la clienta.
- **Quién lo planteó:** etapa 5 zoom-out (Blocker), etapa 6 hallazgos 3 y 13 (Major), etapa 7 `egm-design` (Major), etapa 8 hallazgo 2 (Blocker) y etapa 9 `egm-implementation-readiness` (dentro de dos Blockers).
- **Por qué Blocker:** dos pasadas independientes de zoom-out llegaron al mismo Blocker. Sin este código, el flujo tienda-agente de la demo no tiene soporte en la API. Las etapas 6 y 7 lo calificaron Major porque solo vieron la falta de definición, no la falta de día.

#### B3. Faltan seguridad y privacidad en un sistema que envía datos personales a un proveedor externo
- **Severidad:** Blocker.
- **Dónde:** líneas 41-48, 99-104, 149, 151-161, 223, 280.
- **Qué está mal:**
  - Teléfonos, direcciones y comprobantes irán a DeepSeek, fuera de Bolivia, sin política de minimización ni de retención.
  - Los 20 a 40 chats reales (línea 223) contienen datos de terceros y se evalúan contra DeepSeek el sábado 5, sin anonimizar.
  - El agente aparta sin límite por teléfono, así que una persona puede bloquear inventario real. Ese es el mayor riesgo declarado (línea 27).
  - Nada cubre la inyección de instrucciones: pedir descuentos, sacar el prompt, «aparta 50 pares».
  - El webhook público aparece solo como puerta (línea 124), no como riesgo.
- **Cambio en el documento:** añadir una sección corta «Seguridad y datos», o filas en «Riesgos y plan B», con:
  - qué datos salen al modelo y cuáles no;
  - anonimización del conjunto de evaluación antes del sábado 5;
  - límite de reservas por teléfono;
  - límite de mensajes por chat y por día;
  - tope de pasos del bucle del agente;
  - respuesta ante inyección (deriva a persona);
  - firma del webhook como mitigación.

  El tope de gasto se trata en M14.
- **Quién lo planteó:** etapa 7 `egm-design` y `egm-structural` (Blocker). La etapa 5 `egm-inventive-catalyst` planteó la parte de tope de pasos y gasto (ver M14).
- **Por qué Blocker:** el envío de datos de terceros a un proveedor externo ocurre antes de la demo, no solo en el piloto. Una sola etapa lo planteó, y su informe no declara límites de contexto.

### Major

#### M1. La reserva no tiene duración, regla de pago tardío ni mecanismo de vencimiento
- **Severidad:** Major.
- **Dónde:** líneas 27, 36, 52, 64, 101, 211-219.
- **Qué está mal:**
  - «Por un tiempo corto» no tiene valor.
  - Una persona confirma el pago a veces tras una llamada. Si la reserva vence antes, el par se libera y puede confirmarse un pago sobre un par ya prometido a otra clienta.
  - «Vencimientos guardados en base de datos» no dice quién los ejecuta: un barrido periódico o la liberación al consultar.
  - La cola de stock existe, pero `StockPolicy.decide` (`services/api/src/inventory/domain/stock-policy.ts`) solo maneja `RECEIVE`, `WITHDRAW` y `ADJUST`. Reservar, liberar y vencer son comandos nuevos. El documento no afirma lo contrario (línea 67), pero la línea 212 se lee como si bastara con lo existente.
- **Cambio en el documento:**
  1. Fijar la duración de la reserva.
  2. Añadir la regla de pago tardío. Por ejemplo, un comprobante congela o extiende el vencimiento una vez, con tope, y un pago sobre una reserva vencida abre un caso visible y nunca deja el disponible en negativo.
  3. Nombrar el mecanismo de vencimiento. Ya existen la cola atómica y un barrido periódico con `setInterval` en `services/api/src/media/infrastructure/lifecycle/media-lifecycle.ts` (línea 37, comprobado).
  4. Reescribir la línea 212 como «nuevos comandos de reserva, liberación y vencimiento sobre la cola existente».
- **Quién lo planteó:** etapa 5 `egm-inventive-catalyst` y zoom-out (Major), etapa 6 hallazgos 4 y 6 (Major), etapa 7 `egm-design` (Major), etapa 8 hallazgo 9 (Nit), y etapa 9 `egm-codebase-details` (Major) y `egm-implementation-readiness` (dentro de un Blocker, y Major sobre migración).
- **Por qué Major:**
  - Frente al Nit de la etapa 8: la regla de pago tardío es una decisión de negocio que el roadmap debe declarar, porque toca el mayor riesgo nombrado.
  - Frente al Blocker de la etapa 9: la duración, el mecanismo y la concurrencia se pueden fijar en el design de `orders-reservations` el mismo día 1, sin cambiar el orden del plan.

#### M2. «0 precios o stock inventados» no está cubierto por el validador
- **Severidad:** Major.
- **Dónde:** líneas 43, 46, 125, 241, 280, 317.
- **Qué está mal:** el validador solo bloquea precios que no vinieron de una herramienta, pero las puertas exigen también 0 stock inventado. Tallas, colores, cantidades y plazos no tienen mecanismo de validación. Tampoco se dice cómo se detecta un precio en texto libre.
- **Cambio en el documento:** elegir una de dos opciones.
  - Ampliar la regla de la línea 46 y la puerta de la línea 241 a stock y tallas. La opción del catalizador es que el modelo emita marcadores (`{{precio:variante}}`, `{{stock:variante}}`) que el servidor sustituye con datos vivos, y que se bloquee cualquier marcador sin consulta previa.
  - Reducir las puertas de las líneas 125, 280 y 317 a «precios».
- **Quién lo planteó:** etapa 5 zoom-out y `egm-inventive-catalyst` (Major), etapa 6 hallazgo 7 (Major) y etapa 7 `egm-design` y `egm-style` (dentro de las puertas no evaluables).

#### M3. La evaluación bloqueante del día 4 no se puede cumplir ni puntuar como está escrita
- **Severidad:** Major.
- **Dónde:** líneas 125, 223, 280-281, 318, 330.
- **Qué está mal:**
  - A los socios se les piden de 20 a 40 chats y la puerta exige 40 o más.
  - «Respuesta correcta» no tiene rúbrica ni evaluador.
  - Ningún día construye el arnés que reproduce chats contra el agente.
  - Si los mismos chats sirven para ajustar los textos y para evaluar, el resultado sale inflado.
  - Que los chats no lleguen el miércoles no está en la tabla de riesgos.
  - El día 4 mide «correctas» y el piloto mide «aprobadas sin editar» con el mismo 90 %, y no se dice si son la misma medida.
- **Cambio en el documento:**
  1. Fijar un solo mínimo en las líneas 223, 280 y 330.
  2. Decir qué pasa si llegan menos (por ejemplo, «todos los retenidos más sintéticos marcados aparte»).
  3. Separar los chats de desarrollo (unos 15) de los retenidos.
  4. Definir «correcta» en una frase y quién califica.
  5. Asignar el arnés al día 2 o al día 3.
  6. Añadir el riesgo «los chats no llegan».
- **Quién lo planteó:** etapa 5 zoom-out y `egm-inventive-catalyst` (Major), etapa 7 `egm-design` y `egm-style` (Major), etapa 8 hallazgo 5 (Major) y etapa 9 `egm-style` y `egm-implementation-readiness` (Major ×2, y la parte de rúbrica del Blocker de pruebas).
- **Por qué Major:** la etapa 9 incluyó la rúbrica en un Blocker de plan de pruebas. Se elige Major porque la corrección son unas pocas frases en el roadmap y no cambia el orden de los días.

#### M4. Hay puertas que dependen de infraestructura que todavía no existe
- **Severidad:** Major.
- **Dónde:** líneas 110, 113, 126-127, 239, 242, 263, 312, 335.
- **Qué está mal:**
  - El día 2 exige la prueba de contrato y el percentil 95 «con el número de prueba de Meta». Meta solo entrega webhooks a una URL pública con HTTPS, y el plan no menciona un túnel.
  - El día 3 exige «5 eventos visibles en DebugView», que requiere una propiedad real de GA4. La propiedad se crea el lun 7 (líneas 113, 312 y 335).
  - «0 errores de cobertura a los 7 días» (línea 126) requiere Search Console, que solo existe con dominio.
  - La línea 242 depende de un pedido externo (el acceso a Meta).
- **Cambio en el documento:**
  1. Añadir el túnel al día 2, o sacar el número de prueba de la puerta y medir con el simulador.
  2. Medir los eventos del día 3 con el adaptador local, o mover la creación de la propiedad al día 3 y anotarla en «Vence hoy».
  3. Pasar la puerta de cobertura al piloto.
- **Quién lo planteó:** etapa 8 hallazgos 3 y 4 (Major), etapa 7 `egm-design` (la parte de Search Console) y etapa 9 `egm-implementation-readiness` (la parte de la línea 242).

#### M5. Dependencias entre días que el plan no declara
- **Severidad:** Major.
- **Dónde:** líneas 233, 245, 258-265, 274.
- **Qué está mal:**
  - El día 2 pide «textos del negocio editables», pero la pantalla de edición es del día 4.
  - El agente del día 2 debe producir borradores pendientes de aprobación, porque el copiloto del día 4 lo exige. Si no, hay que rehacer su flujo.
  - Lighthouse y «10 de 10 productos» se miden el mismo día en que llega el inventario real (línea 265), sin decir con qué datos.
- **Cambio en el documento:**
  1. Decir que el día 2 lee los textos de una semilla.
  2. Diseñar el agente del día 2 para producir borradores desde el inicio.
  3. Fijar datos de muestra para las puertas del día 3.
  4. Añadir una línea de precondiciones a cada día.
- **Quién lo planteó:** etapa 8 hallazgo 5 (Major) y etapa 9 `egm-implementation-readiness` (dentro del Blocker de dependencias).
- **Por qué Major:** la etapa 9 lo incluyó en un Blocker junto con el código del carrito y el recorte. El código del carrito y el recorte ya son B2 y B1. Lo que queda aquí se corrige con una línea por día y no deja la demo sin soporte.

#### M6. Producción empaquetada el día 5: no se puede validar y la demo no la necesita
- **Severidad:** Major.
- **Dónde:** líneas 9, 130, 288-302, 304.
- **Qué está mal:** la demo corre con adaptadores locales. El servidor y el dominio se pagan ese mismo domingo. Instalación en máquina limpia, HTTPS automático, restauración de copias y guía de operación no se pueden probar de verdad ese día, y consumen el día de ensayo.
- **Cambio en el documento:**
  1. Reducir el día 5 a una compose local y al ensayo.
  2. Mover `docker-compose.prod.yml`, el proxy, las copias, las puertas de 15 y 30 min y la guía al lun 7 o al mar 8 del piloto.
  3. Ajustar la fila «Producción» de la línea 130.
- **Quién lo planteó:** etapa 5 zoom-out (Major) y etapa 8 hallazgo 8 (Major).

#### M7. Frentes de crecimiento que no sirven a vender por WhatsApp antes del lanzamiento
- **Severidad:** Major.
- **Dónde:** líneas 126-129, 132, 173, 254, 294, 313, 320-321.
- **Qué está mal:** el negocio vende solo en Lives, con tráfico de enlaces. Aun así el calendario y la puerta del 14 cargan con:
  - servidor MCP, feed de productos para IA, rastreadores de IA y solicitudes de listado;
  - línea base en 4 asistentes;
  - datos estructurados de lista y de negocio;
  - cupones por Live e importación de 6 meses de chats.

  El propio documento dice que nadie garantiza menciones de IA (línea 132). Además, MCP, feed y «solicitudes de listado» no están definidos.
- **Cambio en el documento:**
  1. Conservar lo de valor inmediato: vista previa de enlaces, datos de producto existentes, `ref` en el pedido y, si cabe, eventos de GA4.
  2. Mover el resto a un change posterior al lanzamiento.
  3. Quitar las líneas 320-321 de la puerta del 14, o marcarlas como no bloqueantes.
  4. Sacar cupones e importación de chats hasta que el piloto los pida.
- **Quién lo planteó:** etapa 5 zoom-out (Major y Nit), etapa 6 hallazgo 11 (Major), etapa 7 `egm-design` (Nit), etapa 8 hallazgo 7 (Major) y etapa 9 `egm-implementation-readiness` y `egm-style` (la parte de alcance ambiguo).
- **Por qué Major:** la etapa 7 lo calificó Nit. Se elige Major porque estos frentes ocupan días hábiles del camino crítico y condicionan la puerta del lanzamiento.

#### M8. Entregables con dos changes dueños
- **Severidad:** Major.
- **Dónde:** líneas 127-128 frente a 275 y 294.
- **Qué está mal:** la tabla de frentes asigna rastreadores, feed y `purchase` a `growth-seo-analytics`. El plan pone `robots.txt` y el feed en el día 5 bajo `production-deploy`, y `purchase` en el día 4 bajo `admin-orders-crm`.
- **Cambio en el documento:** un solo change dueño por entregable, igual en la tabla y en el plan.
- **Quién lo planteó:** etapa 7 `egm-structural` (Major), etapa 8 hallazgo 7 y etapa 6 hallazgo 11.
- **Por qué Major:** los changes se proponen a partir de esta tabla. Un dueño doble produce trabajo duplicado u olvidado.

#### M9. Feed infinito en masonry y portada en bento: más riesgo que valor para el día 3
- **Severidad:** Major.
- **Dónde:** líneas 16, 60, 77, 251-252, 258-260.
- **Qué está mal:** el catálogo ya está paginado con filtros. Masonry con carga infinita y respaldo sin JavaScript pide doble ruta de render. Pone en riesgo CLS y accesibilidad frente a las metas de LCP 2,5 s y CLS 0,1, y las columnas CSS cambian el orden de lectura. La técnica no está elegida, y «bento» y «masonry» no están definidos.
- **Cambio en el documento:** dejar la paginación por enlaces como base, poner primero el carrito y el botón, y pasar el feed infinito a mejora posterior. Si se quita, hay que cambiar también el paso 1 del guion (línea 16: «catálogo que sigue cargando al bajar») y el diagrama (línea 77). Si se mantiene, elegir la técnica en el design de `shop-storefront-v2`.
- **Quién lo planteó:** etapa 5 zoom-out (Major) y `egm-inventive-catalyst` (Nit), etapa 6 hallazgo 17 (Nit, términos) y etapa 9 `egm-implementation-readiness` (dentro de dos hallazgos).
- **Por qué Major:** el catalizador y la etapa 6 lo vieron como Nit (gusto de diseño y términos sin definir). Se elige Major, con zoom-out, porque compromete una puerta bloqueante del día 3 (CLS y Lighthouse) y ocupa el día hábil que también debe sostener el carrito y el código.

#### M10. La puerta «acepta una imagen de entrada» no tiene caso de uso
- **Severidad:** Major.
- **Dónde:** líneas 47, 158, 243, 282.
- **Qué está mal:** el comprobante siempre se deriva a una persona. Para detectarlo basta el tipo de mensaje del canal (imagen o documento después de un apartado). La visión del modelo no hace falta y puede forzar un cambio de modelo sin motivo. Tampoco se dice cómo se reconoce el comprobante.
- **Cambio en el documento:**
  1. Quitar «y acepta una imagen de entrada» de la línea 243 y «la entrada de imágenes» de la línea 158.
  2. Escribir en la línea 47 que todo adjunto de imagen o documento en un chat con apartado pasa a una persona.
- **Quién lo planteó:** etapa 5 zoom-out (Major), etapa 8 hallazgo 6 (Major) y etapa 6 hallazgos 8 y 19.

#### M11. Webhook y bucle del modelo en el mismo camino: la duplicación se mide pero no se evita por diseño
- **Severidad:** Major.
- **Dónde:** líneas 124, 229-231, 237-240.
- **Qué está mal:** si el bucle del modelo corre dentro del manejador del webhook, Meta reintenta por timeout y aparecen respuestas duplicadas. No se nombran la clave de deduplicación ni el manejo de los timeouts de Meta y DeepSeek.
- **Cambio en el documento:** una línea en el día 2: el webhook valida la firma, guarda con clave única (`wamid`) y responde 200 de inmediato, y un trabajador por chat consume la cola. Con una instancia basta una tabla en Postgres, y se puede reutilizar el outbox existente.
- **Quién lo planteó:** etapa 5 `egm-inventive-catalyst` (Major) y etapa 9 `egm-implementation-readiness` (la parte del día 2 del Blocker de decisiones).
- **Por qué Major:** la etapa 9 lo incluyó en un Blocker general de decisiones sin resolver. Aquí basta una línea de diseño en el roadmap, y el detalle va al design de `whatsapp-channel`.
- **Confianza menor:** el catalizador no leyó contexto ni código. La existencia del outbox la confirmó la etapa 9 (`services/api/src/shared/infrastructure/events/event-outbox.ts`).

#### M12. Un caso sin tomar no tiene aviso activo durante el piloto
- **Severidad:** Major.
- **Dónde:** líneas 52, 112.
- **Qué está mal:** «avisa al Gerente», pero el único adaptador del piloto es un aviso dentro del tablero, y con 3 personas nadie lo mira todo el tiempo. La clienta tampoco recibe nada mientras espera. No se dice por qué canal se avisa ni cuánto es «el tiempo definido».
- **Cambio en el documento:**
  1. Fijar el tiempo.
  2. Nombrar un aviso activo mínimo para el piloto: notificación web o sonora del panel.
  3. Añadir una respuesta fija al derivar («una persona te atiende en breve»), fuera del modelo y dentro de la ventana de 24 h.
- **Quién lo planteó:** etapa 5 `egm-inventive-catalyst` (Major) y etapa 6 hallazgo 5 (Major).

#### M13. La regla «todo proveedor externo con dos adaptadores» se aplica también donde no hace falta
- **Severidad:** Major.
- **Dónde:** líneas 100, 106-116.
- **Qué está mal:** el principio se justifica para WhatsApp y el modelo. «Aviso al equipo» no tiene adaptador real en el calendario. «Imágenes» ya tiene puerto (`services/api/src/media/application/ports/media-storage.port.ts`) con disco y S3. Aviso y `purchase` caben como suscriptores de los eventos de dominio que ya existen.
- **Cambio en el documento:** limitar la regla a canal y modelo, y marcar los demás como suscriptores de eventos o puertos existentes.
- **Conflicto con otro documento:** esto contradice la decisión D5 de `design.md`, que lista expresamente avisos y analytics. Si se acepta, hay que cambiar D5 y el texto que irá a `config.yaml`.
- **Quién lo planteó:** etapa 5 zoom-out (Major) y etapa 8 hallazgo 11 (Nit).
- **Por qué Major:** según D5, esta regla se copia como convención en `config.yaml` y guiará cada proposal siguiente. No es una frase aislada del roadmap. Por eso se elige Major frente al Nit de la etapa 8.

#### M14. No hay interruptor global ni tope de gasto del agente
- **Severidad:** Major.
- **Dónde:** líneas 48, 139, 149, 151-161.
- **Qué está mal:** la pausa es solo por chat. Una caída o un bucle de herramientas de DeepSeek deja chats sin respuesta o gasta sin límite: el valor por defecto es «sin tope». El costo del modelo no está estimado, aunque el guion muestra «costos mensuales» (línea 19). No hay observabilidad del gasto.
- **Cambio en el documento:**
  1. Cambiar el valor por defecto de la línea 149 por un tope bajo con alerta y corte.
  2. Añadir un interruptor global en el panel que derive todo a personas.
  3. Añadir un cortacircuitos por errores o latencia y un tope de pasos por conversación.
  4. Añadir una estimación de costo del modelo para el paso 4 del guion.
- **Quién lo planteó:** etapa 5 `egm-inventive-catalyst` (Major), etapa 6 hallazgo 8 y etapa 7 `egm-design` (dentro de B3 y del Nit de riesgos).

#### M15. La medición del piloto no prueba al agente y no dice en qué modo se lanza
- **Severidad:** Major.
- **Dónde:** líneas 24, 56, 148, 157, 315-321.
- **Qué está mal:**
  - En copiloto una persona aprueba cada respuesta, así que «0 inventados en 7 días» medido sobre lo enviado no dice nada del agente.
  - Con ventas bajas y 0 o 1 Live en la semana, las puertas pueden pasar sin datos.
  - No se dice si el lunes 14 se lanza en autónomo o en copiloto (la línea 157 lo deja implícito).
- **Cambio en el documento:**
  1. Medir sobre los borradores, registrando bloqueos del validador, rechazos y ediciones con motivo.
  2. Exigir un mínimo de conversaciones y pedidos, y si no se alcanza, posponer el lanzamiento.
  3. Decir en qué modo entra el 14.
- **Quién lo planteó:** etapa 5 `egm-inventive-catalyst` (Major), etapa 6 hallazgo 14 (Major), etapa 7 `egm-design` (Major, potencia estadística) y etapa 9 `egm-style` (Major).

#### M16. Riesgos del camino de Meta no listados y cifras de costo sin fuente
- **Severidad:** Major.
- **Dónde:** líneas 110, 146, 155-156, 160, 329, 335.
- **Qué está mal:**
  - Dar de alta el número real el lun 7 suele requerir verificación del negocio y aprobación del nombre visible, sin plazo garantizado. Eso bloquea el piloto aunque no bloquee el día 5.
  - No se menciona la ventana de 24 h, que limita recordatorios de pago.
  - «Desde US$59» y «primeros 1.000 al mes» no tienen fuente ni fecha, y el límite de 1.000 no se explica.
  - «US$59» frente a «5 mil Bs» no está en la misma moneda.
- **Cambio en el documento:**
  1. Añadir la fila de riesgo con plan B para el piloto (simulador y número de prueba con personas autorizadas).
  2. Citar proveedor y fecha de consulta, o marcar las cifras «por confirmar».
  3. Poner la equivalencia en Bs.
- **Quién lo planteó:** etapa 7 `egm-design` y `egm-style` (Major), etapa 6 hallazgos 15 (Major) y 16 (Nit) y etapa 9 `egm-style` (Nit).
- **Por qué Major:** las partes de fuente y moneda, solas, serían Nit. Lo que hace Major al ítem es el riesgo no listado del alta del número, que puede impedir que el piloto empiece el lun 7.

#### M17. Falta la evaluación de alternativas de las decisiones grandes, y la coexistencia no se explica
- **Severidad:** Major (la etapa 7 lo calificó Blocker).
- **Dónde:** líneas 19, 110, 134-149, 169-175.
- **Qué está mal:** las decisiones cerradas dan el resultado sin el motivo del descarte: construir en casa frente a Odoo o un CRM comprado, DeepSeek Flash, el bucle dentro de la API, sin buscador vectorial. Las abiertas listan opciones sin pros ni contras. «Coexistencia», «Cloud API directo» y «proveedor» no se explican, y los socios deben elegir entre ellas el domingo 6 (paso 4 del guion).
- **Cambio en el documento:** añadir una tabla corta «Alternativa / por qué se descarta» con costo, plazo o riesgo, al menos para: conexión de WhatsApp (con un párrafo que explique la coexistencia y su efecto sobre el WhatsApp Business y las llamadas), modelo, construir o comprar el CRM, y carrito con código frente a pedido solo por chat.
- **Quién lo planteó:** etapa 7 `egm-design` y `egm-structural` (Blocker) y etapa 6 hallazgo 2 (Major).
- **Por qué Major y no Blocker:** el documento falla la regla de alternativas de `feature-spec-standard.md` tal como está escrita. Se califica Major por dos razones. Primero, el documento es un roadmap y `design.md` D4 le asigna «qué y en qué orden», no el diseño. Segundo, la única decisión que vence antes de la demo y necesita esta comparación es la de WhatsApp. Sí debe estar resuelta antes del domingo 6.

#### M18. «Día N» se confunde con la fecha del mes
- **Severidad:** Major.
- **Dónde:** líneas 12, 110-111, 139, 157-161, 187, 280, 330.
- **Qué está mal:** «día 5» es el dom 6, «día 4» el sáb 5 y «día 2» el jue 3. La definición está en la línea 187, cien líneas después del primer uso. Un lector, y en especial un socio, confunde «día 5» con «5 de diciembre».
- **Cambio en el documento:** poner el mapa día-fecha al inicio, junto a la línea 9, y en el cuerpo usar «sáb 5 dic» o el prefijo «D4» en lugar de «día 4».
- **Quién lo planteó:** etapa 6 hallazgo 1 (Major) y etapa 7 `egm-style` y `egm-structural` (Major).

### Nit

#### N1. Decisiones abiertas que ya están tomadas
- **Severidad:** Nit.
- **Dónde:** líneas 39, 147-148.
- **Qué está mal:** «Entradas del agente» vence el mié 2 y el plan ya asume «las dos» (línea 39). «Autonomía» vence el sáb 5 y el plan ya construye copiloto.
- **Cambio:** pasarlas a «Cerradas» con su valor por defecto.
- **Quién lo planteó:** etapa 5 zoom-out (Nit) y etapa 6 hallazgo 9 (Major).
- **Por qué Nit:** el valor por defecto coincide con lo que se construye, así que no cambia el trabajo.

#### N2. Estado de DeepSeek y plan B del modelo inconsistentes
- **Severidad:** Nit.
- **Dónde:** líneas 111, 139, 158.
- **Qué está mal:** la línea 111 dice «Elegido» y la 139 lo pone entre las «Cerradas», pero ambas lo condicionan a la evaluación del día 4. La 158 habla del día 2. El plan B no nombra un modelo alternativo.
- **Cambio:** nombrar un modelo alternativo verificable y un solo día de confirmación.
- **Quién lo planteó:** etapa 7 `egm-design` (Nit) y etapa 6 hallazgo 8 (Major).
- **Por qué Nit:** las partes de mayor peso del hallazgo 8 de la etapa 6 (la imagen de entrada y el tope de gasto) están en M10 y M14. Lo que queda es una incoherencia de redacción.

#### N3. El riesgo de identidad por teléfono no está anotado
- **Severidad:** Nit.
- **Dónde:** línea 171.
- **Qué está mal:** la identidad por teléfono no está verificada y el riesgo de suplantación en el historial no se anota como aceptado.
- **Cambio:** una fila de riesgo aceptado.
- **Quién lo planteó:** etapa 7 `egm-design` (Nit) y etapa 6 hallazgo 13 (Major; la parte de identidad, el resto va a B2).
- **Por qué Nit:** la parte Major del hallazgo 13 de la etapa 6 (cuándo se crea la clienta) está en B2. Aquí queda solo anotar un riesgo aceptado.

#### N4. Columnas del tablero frente a estados del pedido, y estados de más
- **Severidad:** Nit.
- **Dónde:** líneas 52, 213, 271.
- **Qué está mal:** hay 5 columnas de caso y 6 estados de pedido sin relación declarada. «Preparado» y «entregado» no los usa la demo ni ninguna puerta. Motivos, responsable y cálculo del tiempo de espera no están definidos.
- **Cambio:** una frase que relacione caso y pedido, y «preparado» y «entregado» al piloto.
- **Quién lo planteó:** etapa 6 hallazgo 5 (Major), etapa 8 hallazgo 10 (Nit) y etapa 9 `egm-implementation-readiness` (alcance ambiguo, Major).
- **Por qué Nit:** la parte Major del hallazgo 5 de la etapa 6 (el aviso al Gerente) está en M12. Relacionar columnas y estados es una frase, y quitar dos estados reduce trabajo sin cambiar el plan.

#### N5. No hay encabezados de Problema, Objetivos y No-objetivos
- **Severidad:** Nit.
- **Dónde:** líneas 5-27, 163-165.
- **Qué está mal:** el problema está repartido entre «Objetivo» y «El negocio hoy», y «Fuera de alcance» no da motivo por ítem.
- **Cambio:** añadir el motivo de cada ítem fuera de alcance. Renombrar secciones es opcional.
- **Quién lo planteó:** etapa 7 `egm-structural` (Major).
- **Por qué Nit:** el estándar aplicado es el de especificación de feature. La estructura del roadmap la fija `design.md` D6, que no pide esos encabezados.

#### N6. Día 0: alcance y puerta no coinciden con `proposal.md` y `tasks.md`
- **Severidad:** Nit.
- **Dónde:** líneas 189-203.
- **Qué está mal:**
  - La línea 197 pone «Proponer `orders-reservations` y `whatsapp-channel`» dentro del día 0. `proposal.md` (Out of scope, línea 41) lo deja fuera, y `tasks.md` (Workflow follow-up) lo hace después de archivar.
  - «0 changes viejos abiertos» no define «viejo», y `tasks.md` 5.1 espera `roadmap-realignment` como único change abierto.
  - Los changes de los días 3 a 5 no tienen fecha de propuesta, aunque el día 1 empieza mañana y `orders-reservations` no existe aún.
- **Cambio:**
  1. Alinear la línea 197 con `tasks.md` («tras archivar este change»).
  2. Definir «viejo».
  3. Añadir una regla: cada día empieza solo si su change ya está propuesto con archivos y casos de prueba. Esta regla absorbe la parte aplicable de los Blockers de preparación (ver la contradicción C1).
- **Quién lo planteó:** etapa 8 hallazgo 12 (Nit) y etapa 9 `egm-implementation-readiness` (Major sobre el día 0 y Nit sobre los changes de los días 3 a 5).
- **Por qué Nit:** la mayor parte del Major de la etapa 9 ya está resuelta en `tasks.md`, que ese revisor no leyó (ver R6). Lo que queda son tres frases.

#### N7. Redacción y medida de las puertas
- **Severidad:** Nit.
- **Dónde:** líneas 123, 258, 260, 280, 298-301.
- **Qué está mal:**
  - «rendimiento 90, accesibilidad 95 y SEO 95 o más» aplica «o más» solo al último valor.
  - «Catálogo usable sin JavaScript» (123) no es medible; la línea 260 sí lo es.
  - Las líneas 300 y 301 se solapan, y «sin ningún servicio de pago» se puede confundir con la pasarela de pago.
  - «Sin pasos manuales fuera del flujo» no es verificable.
  - Faltan tamaño de muestra (webhooks, «20 de 20», percentil 95) y tamaño de datos para la restauración.
  - Solo la línea 280 dice «Es bloqueante».
- **Cambio:**
  1. Escribir «90 o más, 95 o más y 95 o más».
  2. Unificar con la línea 260.
  3. Fundir las líneas 300 y 301.
  4. Fijar las muestras.
  5. Marcar qué puertas bloquean.
- **Quién lo planteó:** etapa 7 `egm-style` (Nit), etapa 9 `egm-implementation-readiness` y `egm-style` (Major, y partes del Blocker de pruebas y del Major de «respuesta correcta»).
- **Por qué Nit:** las puertas que deciden la demo y el lanzamiento ya están tratadas en M2, M3, M4 y M15. Lo que queda aquí es redacción.

#### N8. La puerta de latencia no separa agente y aprobación humana
- **Severidad:** Nit.
- **Dónde:** líneas 124, 239.
- **Qué está mal:** en copiloto, un percentil 95 de 10 s pierde sentido si cuenta la espera de la persona. Tampoco se dice si incluye los bucles de herramientas.
- **Cambio:** medir hasta el borrador, y medir aparte el tiempo de aprobación.
- **Quién lo planteó:** etapa 5 `egm-inventive-catalyst` (Nit) y etapa 7 `egm-design` y `egm-style` (dentro de las puertas no evaluables).

#### N9. La tabla de riesgos no tiene probabilidad, impacto ni límites de escala
- **Severidad:** Nit.
- **Dónde:** líneas 151-161.
- **Qué está mal:** la tabla no tiene probabilidad ni impacto. No declara el servidor único como punto de falla aceptado ni dice nada de observabilidad.
- **Cambio:** añadir una columna de impacto y una fila «servidor único, aceptado». La observabilidad del gasto va en M14.
- **Quién lo planteó:** etapa 7 `egm-structural` y `egm-design` (Nit).

#### N10. Términos del proyecto sin definir
- **Severidad:** Nit.
- **Dónde:** líneas 60, 99, 102-103, 122-123, 128, 189, 195-196, 261, 313.
- **Qué está mal:** no se explican:
  - la diferencia entre `pnpm check` y `check:full`;
  - el hook de commit, `.ux/`, `ux-plan-review`, `ux-check` y `modern-web-guidance`;
  - «change» y «spec» de OpenSpec;
  - MCP, feed y «solicitudes de listado»;
  - bento y masonry;
  - los roles Despacho y Atención;
  - «novedad» y los esquemas de schema.org.

  Además, `ux-check` es una skill, no un script de `pnpm`.
- **Cambio:** un glosario de 8 a 10 líneas, o enlaces. Decir que `ux-check` es la skill con informes en `.ux/reports/`.
- **Quién lo planteó:** etapa 6 hallazgos 11, 12, 17, 18 y 20, y etapa 9 `egm-implementation-readiness`, `egm-style` y `egm-codebase-details`.
- **Por qué Nit:** el lector previsto (`design.md`, Goals) es un agente o una persona del proyecto. Los términos que bloquean una decisión, como la coexistencia, ya están en M17.

#### N11. Formato y orden de secciones
- **Severidad:** Nit.
- **Dónde:** líneas 71, 167-183, 191-321.
- **Qué está mal:**
  - Los apéndices (plan anterior y prototipos) van antes del plan por día.
  - Se usan seudo-encabezados en negrita en lugar de H4, y «Se hace» y «Se construye» se alternan sin criterio.
  - El bloque de código no declara lenguaje.
  - No hay enlaces a `ARCHITECTURE.md`, `auditoria.md` ni a los changes.
  - Observación del sintetizador: el orden del borrador tampoco sigue el de `design.md` D6, que pone el calendario después de la arquitectura y antes de frentes, puertos y pedidos externos.
- **Cambio:** seguir el orden de D6 (o cambiar D6), usar H4 con etiquetas uniformes, declarar `text` en el bloque y enlazar las referencias.
- **Quién lo planteó:** etapa 7 `egm-structural` (3 Nits) y etapa 9 `egm-style` (Nit).

#### N12. Frases vagas y afirmaciones sin fuente
- **Severidad:** Nit.
- **Dónde:** líneas 3, 12, 24-26, 122, 132, 173, 313, 336.
- **Qué está mal:**
  - Frases vagas: «sin refactor completo», «lo pequeño», «cosa pequeña» y «Cosas pequeñas».
  - Frase absoluta: el caveat de la línea 132.
  - Sin fuente: «menos de 5 mil Bs» y «3 personas».
  - «El desarrollador pasa a ser socio» no tiene decisión asociada.
  - La línea 3 es larga.
  - La columna «Bloquea» de la línea 336 mezcla una negación con una explicación.
- **Cambio:**
  1. Nombrar los ítems menores.
  2. Citar `docs/prototipo/auditoria.md` o marcar «declarado por los socios».
  3. Escribir «Ninguna entrega» y mover la nota a la columna «Pedido».
- **Quién lo planteó:** etapa 7 `egm-style` (3 Nits) y etapa 9 `egm-style` (2 Nits).

#### N13. La tabla de pedidos externos no coincide con «Vence hoy»
- **Severidad:** Nit.
- **Dónde:** líneas 205, 223, 306-313, 323-336.
- **Qué está mal:**
  - El día 1 pide una app de Meta con número de prueba, y la tabla pide además un método de pago en Meta.
  - El día 0 pide saldo y la tabla añade la clave.
  - La fila del 7 dic no tiene su «Vence hoy» en la semana piloto.
  - Las fechas del piloto están repartidas, aunque son coherentes entre sí.
- **Cambio:** alinear las dos fuentes y añadir «Vence hoy» al piloto.
- **Quién lo planteó:** etapa 9, el sintetizador de la etapa (Nit, no es uno de los diez revisores), y etapa 9 `egm-implementation-readiness` (Nit, calendario).

#### N14. Notas de código: `robots.txt` y GA4
- **Severidad:** Nit.
- **Dónde:** líneas 254, 263, 294.
- **Qué está mal:** `robots.txt` ya existe (`apps/shop/src/pages/robots.txt.ts`, construido por `buildRobots` en `apps/shop/src/lib/sitemap.ts`). La línea 294 debe leerse como ampliación. GA4 es trabajo nuevo: la tienda no tiene `gtag` ni `dataLayer`.
- **Cambio:** escribir «ampliar el `robots.txt` existente» y tener en cuenta GA4 al estimar el día 3.
- **Quién lo planteó:** etapa 9 `egm-codebase-details` (2 Nits).

#### N15. Detalle de implementación en el roadmap
- **Severidad:** Nit.
- **Dónde:** líneas 129, 263, 292.
- **Qué está mal:** el roadmap incluye nombres de archivo (`docker-compose.prod.yml`), nombres de eventos de GA4 y cifras como 300 KB. Según `design.md` D4, eso es de cada change.
- **Cambio:** moverlo a `growth-seo-analytics` y `production-deploy`.
- **Quién lo planteó:** etapa 5 zoom-out (Nit). Contradice los Blockers de la etapa 9; ver C1.

### Contradicciones entre revisores

- **C1. Cuánto detalle debe tener el roadmap.**
  - La etapa 9 (`egm-implementation-readiness`) exige, como Blockers, la lista de archivos por día, las decisiones de diseño resueltas y un plan de pruebas con casos. La etapa 5 pide quitar detalle de implementación (N15). La etapa 6 (hallazgo 6) pide explicar el mecanismo de la cola en el roadmap.
  - **Cómo se resuelve:** la línea 3 del borrador y `design.md` D4 asignan el «cómo» a cada change. Por eso no se piden listas de archivos ni casos de prueba dentro del roadmap. Sí se exige que existan antes de empezar cada día (N6, punto 3). Es urgente porque el día 1 es mañana y `orders-reservations` todavía no está propuesto.
  - Las decisiones de diseño de la etapa 9 que cambian el plan o la demo se absorbieron en B2, M1, M2, M5, M9 y M11. El resto se registra en la sección 6.
- **C2. Más secciones frente a menos alcance.** La etapa 7 pide añadir secciones de seguridad y alternativas, y columnas de probabilidad e impacto. Las etapas 5 y 8 piden simplificar. No se excluyen: B3 y M17 añaden poco texto, mientras que M6 y M7 quitan días de trabajo. Se aceptan los dos sentidos.
- **C3. La regla de puertos frente a `design.md` D5.** M13 pide limitar la regla a canal y modelo, y D5 la extiende a avisos y analytics. Si se acepta M13, hay que cambiar D5. Entre las etapas que plantearon M13, la etapa 5 no leyó `design.md`. La etapa 8 sí lo leyó, pero su hallazgo 11 no cita D5 ni discute su razón (el precedente de imágenes con disco y S3).

## 4. Qué afecta a la demo del domingo 6 y qué solo al piloto o al lanzamiento

El criterio es la fecha: afecta a la demo todo lo que cambia lo que se construye del mié 2 al sáb 5 o una puerta bloqueante anterior al domingo.

**Afectan a la demo del domingo 2026-12-06:**
- B1: la demo mínima, el orden de recorte y el trabajo en el fin de semana.
- B2: el código del carrito (paso 2 del guion).
- B3, la parte de privacidad: los chats reales van a DeepSeek el sáb 5. Los límites por teléfono y de mensajes son del piloto.
- M1: la duración, el mecanismo de vencimiento y los comandos nuevos de la cola se construyen el día 1, y la puerta de 60 s es del día 1. La regla de pago tardío es del piloto.
- M2 (puertas de los días 2 y 4), M3 (evaluación bloqueante del sábado), M4 (túnel del día 2 y DebugView del día 3) y M5 (orden entre días).
- M6 y M7: liberan el viernes y el domingo.
- M8: según N6, los changes de los días 3 a 5 se proponen antes de esos días, así que el dueño de cada entregable se fija antes del domingo.
- M9: si cambia, hay que editar el paso 1 del guion (línea 16).
- M10 (puerta del día 2), M11 (puerta del día 2) y M13 (menos puertos que construir).
- M14: la estimación de costo del paso 4 del guion.
- M16: las cifras de costo que se presentan.
- M17: la explicación de la coexistencia, porque los socios deciden la conexión de WhatsApp el domingo.
- M18 (lectura del calendario por los socios).
- N1, N2, N4 (quitar dos estados reduce el trabajo del día 1), N5, N6 (el día 1 empieza mañana sin change propuesto), N7, N8, N10, N13, N14 y N15.

**Solo afectan al piloto (7 al 13) o al lanzamiento del 14:**
- B3: límites de reservas por teléfono, de mensajes e inyección con clientas reales.
- M1: la regla de pago tardío con dinero real.
- M12 (aviso activo con el equipo atendiendo de verdad).
- M14: interruptor global y tope de gasto con tráfico real.
- M15 (medición del piloto y modo del lanzamiento).
- M16: alta del número real, verificación de Meta y ventana de 24 h.
- N3.

**Solo redacción, sin fecha:** N9, N11 y N12. Se pueden corregir en cualquier momento antes de publicar el roadmap.

## 5. Matriz de trazabilidad

Identificadores: E5-n (etapa 5, en el orden de los encabezados del informe), E6-n (número del hallazgo), E7-n, E8-n (número del hallazgo) y E9-n. R-n remite a la sección 6. Cuando un hallazgo se reparte, figuran todos sus destinos.

**Etapa 5 (18 hallazgos)**

| ID | Hallazgo (severidad original) | Ítem |
|---|---|---|
| E5-1 | El código del carrito no tiene dueño (Blocker) | B2 |
| E5-2 | Alcance de 5 días y fin de semana (Blocker de zoom-out, bajado a Major por el sintetizador de la etapa) | B1, R11 |
| E5-3 | El validador no cubre «0 inventados» (Major) | M2 |
| E5-4 | La evaluación del día 4 usa datos que no corresponden (Major) | M3 |
| E5-5 | Reserva frente a pago manual y vencimiento (Major) | M1 |
| E5-6 | Webhook y bucle en el mismo camino (Major) | M11 |
| E5-7 | Cola sin aviso activo (Major) | M12 |
| E5-8 | Sin interruptor ni tope de gasto (Major) | M14 |
| E5-9 | El copiloto enmascara la medición (Major) | M15 |
| E5-10 | Producción el día 5 (Major) | M6 |
| E5-11 | Frentes de crecimiento (Major) | M7 |
| E5-12 | Masonry y bento (Major; Nit del catalizador) | M9 |
| E5-13 | Puertos con dos adaptadores para todo (Major) | M13 |
| E5-14 | Entrada de imagen innecesaria (Major) | M10 |
| E5-15 | Cupones e importación de chats (Nit) | M7 |
| E5-16 | Demasiado detalle de implementación (Nit) | N15, C1 |
| E5-17 | Decisiones abiertas que vencen antes de actuar (Nit) | N1 |
| E5-18 | La latencia no separa agente y aprobación (Nit) | N8 |

**Etapa 6 (20 hallazgos)**

| ID | Hallazgo (severidad original) | Ítem |
|---|---|---|
| E6-1 | Numeración de días (Major) | M18 |
| E6-2 | Coexistencia sin explicar (Major) | M17 |
| E6-3 | «Código que la API valida» (Major) | B2 |
| E6-4 | Tiempo de reserva sin valor (Major) | M1 |
| E6-5 | Aviso al Gerente y columnas frente a estados (Major) | M12, N4 |
| E6-6 | La cola de comandos no se explica (Major) | M1, C1 |
| E6-7 | Cobertura del validador (Major) | M2 |
| E6-8 | DeepSeek «elegido», imágenes, sin tope ni costo (Major) | M10, N2, M14 |
| E6-9 | La decisión «Entradas del agente» ya está asumida (Major) | N1 |
| E6-10 | Alcance del día 4 y fin de semana (Major) | B1 |
| E6-11 | MCP, feed y listados sin definir, y desajuste de change (Major) | M7, M8, N10 |
| E6-12 | `pnpm check`, hook, `.ux/` y skills sin definir (Major) | N10 |
| E6-13 | Identidad de la clienta que llega desde la tienda (Major) | B2, N3, R12 |
| E6-14 | Modo del agente el lunes 14 (Major) | M15 |
| E6-15 | Límite de 1.000 mensajes sin explicar (Major) | M16 |
| E6-16 | Bs frente a US$ (Nit) | M16 |
| E6-17 | Bento y masonry sin definir (Nit) | N10, M9 |
| E6-18 | Roles Despacho y Atención (Nit) | N10 |
| E6-19 | Cómo se reconoce un comprobante (Nit) | M10 |
| E6-20 | Términos de OpenSpec (Nit) | N10 |

**Etapa 7 (23 hallazgos)**

| ID | Hallazgo (severidad original) | Ítem |
|---|---|---|
| E7-1 | Falta la evaluación de alternativas (Blocker) | M17, R13, R14 |
| E7-2 | Plan sin colchón y fin de semana (Blocker) | B1 |
| E7-3 | Seguridad y privacidad (Blocker) | B3, M14 |
| E7-4 | Faltan encabezados de Problema y Objetivos (Major) | N5 |
| E7-5 | Reglas de reserva sin definir (Major) | M1 |
| E7-6 | Puertas inconsistentes o no evaluables (Major) | M3, M2, M4, N8 |
| E7-7 | Sin potencia estadística (Major) | M15 |
| E7-8 | Riesgos de Meta y costos sin fuente (Major) | M16 |
| E7-9 | «Código que la API valida» sin definir (Major) | B2 |
| E7-10 | Entregables en dos changes (Major) | M8 |
| E7-11 | «Día N» frente a fecha (Major) | M18 |
| E7-12 | Presente sobre acciones no hechas (Major) | R7 |
| E7-13 | Formato de la tabla de riesgos y observabilidad (Nit) | N9, M14 |
| E7-14 | Plan B del modelo (Nit) | N2 |
| E7-15 | Frentes fuera del camino crítico (Nit) | M7 |
| E7-16 | Identidad por teléfono (Nit) | N3 |
| E7-17 | Orden de secciones (Nit) | N11 |
| E7-18 | Seudo-encabezados (Nit) | N11 |
| E7-19 | Bloque de código y enlaces (Nit) | N11 |
| E7-20 | Lighthouse y «sin JavaScript» (Nit) | N7 |
| E7-21 | Frases vagas (Nit) | N12 |
| E7-22 | Afirmaciones sin fuente (Nit) | N12 |
| E7-23 | Línea 3 y verificación de `reserved` (Nit) | N12, R9 |

**Etapa 8 (12 hallazgos)**

| ID | Hallazgo (severidad original) | Ítem |
|---|---|---|
| E8-1 | El alcance no cabe en las fechas (Blocker) | B1 |
| E8-2 | El código del carrito no tiene dueño (Blocker) | B2 |
| E8-3 | Webhook público antes de tener servidor (Major) | M4 |
| E8-4 | GA4 DebugView sin propiedad (Major) | M4 |
| E8-5 | Evaluación sin arnés, textos y borradores (Major) | M3, M5 |
| E8-6 | Imagen de entrada innecesaria (Major) | M10 |
| E8-7 | Frentes y puertas de lanzamiento, y dueño de feed y robots (Major) | M7, M8 |
| E8-8 | Producción el día 5 (Major) | M6 |
| E8-9 | Vencimiento sin mecanismo (Nit) | M1 |
| E8-10 | Estados de pedido de más (Nit) | N4 |
| E8-11 | Puertos con un solo adaptador real (Nit) | M13 |
| E8-12 | El día 0 contradice su puerta (Nit) | N6 |

**Etapa 9 (21 hallazgos)**

| ID | Hallazgo (severidad original) | Ítem |
|---|---|---|
| E9-1 | Falta la lista de archivos por día (Blocker) | N6, R1, C1 |
| E9-2 | Decisiones de diseño sin resolver (Blocker) | B2, M1, M2, M5, M9, M11, R2, C1 |
| E9-3 | Sin plan de pruebas implementable (Blocker) | M3, N7, R3, C1 |
| E9-4 | Dependencias entre días y criterio de recorte (Blocker) | B2, M5, B1 |
| E9-5 | La cola de stock no cubre reservas (Major) | M1, R8 |
| E9-6 | Alcance ambiguo en varias entregas (Major) | N10, M7, N4 |
| E9-7 | Migración y convivencia (Major) | M1, R5 |
| E9-8 | Dependencias y herramientas sin elegir (Major) | R4 |
| E9-9 | Puertas con medida incompleta (Major) | M4, N7 |
| E9-10 | El día 0 no es ejecutable (Major) | N6, R6 |
| E9-11 | Cifra de chats inconsistente (Major) | M3 |
| E9-12 | «Respuesta correcta» y qué puertas bloquean (Major) | M3, N7 |
| E9-13 | La puerta de copiloto no dice qué mide (Major) | M15 |
| E9-14 | Pedidos externos frente a los días (Nit, del sintetizador de la etapa 9) | N13 |
| E9-15 | `robots.txt` ya existe (Nit) | N14, R10 |
| E9-16 | GA4 es trabajo nuevo (Nit) | N14 |
| E9-17 | `ux-check` no es un comando de `pnpm` (Nit) | N10 |
| E9-18 | Los changes de los días 3 a 5 no se proponen (Nit) | N6 |
| E9-19 | Calendario en un solo lugar (Nit) | N13 |
| E9-20 | Etiquetas y vocabulario (Nit) | N11, N12 |
| E9-21 | Columna «Bloquea» y cifra sin fuente (Nit) | N12, M16 |

Total: 18 + 20 + 23 + 12 + 21 = 94 hallazgos, todos con destino.

## 6. Hallazgos erróneos, no aplicables o ajustados, y comprobaciones

Esta sección incluye también afirmaciones de los revisores que se comprobaron contra el código o los documentos.

- **R1 (E9-1, lista de archivos por día como Blocker): no aplicable al roadmap.** El estándar de preparación pide rutas exactas por fase. La línea 3 del borrador y `design.md` D4 asignan el «cómo» a cada change, así que la lista va en el `tasks.md` de cada change. Lo aplicable se convierte en la regla de N6: ningún día empieza sin su change propuesto con archivos y casos de prueba. Los revisores de la etapa 9 no leyeron `design.md`.
- **R2 (E9-2, resto de decisiones de diseño): se trasladan a cada change.** Las que cambian el plan o la demo ya están absorbidas: el código del carrito (B2), la duración y el mecanismo de la reserva (M1), la regla del validador (M2), los textos en semilla (M5), la técnica del feed (M9), y la deduplicación y los timeouts (M11).

  Quedan para el design de su change:
  - en `orders-reservations`: columnas de las tablas y normalización +591;
  - en `whatsapp-channel` y `sales-agent`: firmas de puertos, esquema de conversaciones y criterio de reanudación;
  - en `admin-orders-crm`: modelo de la cola de aprobación y origen del `client_id` de `purchase`;
  - en `production-deploy`: proxy, herramienta y retención de copias, chequeos de salud y esquema de secretos.

  No son Blockers del roadmap.
- **R3 (E9-3, plan de pruebas como Blocker): no aplicable en su mayoría.** La rúbrica y el conjunto de evaluación están en M3, y los tamaños de muestra en N7. Los casos con archivo y aserción van en cada change.
- **R4 (E9-8, librerías y herramientas sin elegir): no aplicable al roadmap.** Son decisiones del design de `whatsapp-channel`, `shop-storefront-v2` y `production-deploy`.
- **R5 (E9-7, migración y reversión): no aplicable al roadmap.** Corresponde a `orders-reservations`. M1 nombra los comandos nuevos sobre la cola, que es lo que el roadmap necesita.
- **R6 (E9-10, día 0 no ejecutable): mayormente resuelto por otros documentos.** El revisor no leyó contexto. `tasks.md` lista las 13 specs (tareas 2.2 y 2.3), los cambios en `README.md`, `docs/database.dbml` y `AGENTS.md` (3.3 a 3.5) y los comandos para estacionar `customer-accounts` (1.1 y 1.2). Lo que sigue en pie, la puerta y la línea 197, está en N6.
- **R7 (E7-12, presente sobre acciones no hechas): no aplicable.** `ROADMAP.md` lo escribe este mismo change al cerrar el día 0 (`proposal.md`, líneas 11-12 y 32-33; `tasks.md` 1.1-1.2 antes de 3.1). Cuando se publique, `customer-accounts` ya estará en `parked/customer-accounts`. Esto vale solo si el borrador no se publica antes de mover la carpeta. Si se publicara antes, el hallazgo sería correcto.
- **R8 (E9-5, «la cola que ya existe no cubre reservas»): el hecho es correcto, pero no hay un error del documento.** Se comprobó que `StockPolicy.decide` solo trata `RECEIVE`, `WITHDRAW` y `ADJUST` (`services/api/src/inventory/domain/stock-policy.ts`, líneas 16-21). El borrador no dice que la reserva exista: la línea 67 la lista entre lo que «No existe todavía». Es una aclaración de redacción (M1, punto 4), no una afirmación falsa, y por eso no es un Major propio.
- **R9 (E7-23, «no se verificó que el catálogo público reste `reserved`»): resuelto.** `services/api/src/catalog/infrastructure/persistence/sql-public-catalog.reader.ts` calcula `on_hand - reserved` en las líneas 20 y 152. La línea 64 del borrador es correcta.
- **R10 (E9-15, `robots.txt` ya existe): correcto, pero el borrador no lo contradice.** La línea 66 ya lista `robots.txt` como existente. Queda solo como precisión de redacción en N14.
- **R11 (sintetizador de la etapa 5, que bajó el alcance de Blocker a Major): no se comparte.** Admitir el problema no lo resuelve. La línea 161 sigue contradiciendo el plan y no hay demo mínima. Ver B1.
- **R12 (E6-13, falta un mecanismo para vincular el carrito con el teléfono): premisa parcial.** El teléfono llega con el mensaje de WhatsApp que lleva el código (línea 35). Lo que falta es definir el código y el momento en que se crea la clienta (B2), no un mecanismo aparte de identidad web.
- **R13 (E7-1, alternativas como Blocker): severidad ajustada.** El hallazgo es válido y figura en M17. Se baja a Major porque el estándar aplicado es el de especificación de feature y el papel del roadmap lo fija `design.md` D4. La comparación que urge, la de WhatsApp, queda exigida antes del domingo 6.
- **R14 (E7-1, la afirmación de que las únicas alternativas razonadas están en `design.md` y solo cubren el archivado): comprobada.** `design.md` D1 tiene alternativas solo para estacionar `customer-accounts`. No cambia el ítem M17.

Ningún hallazgo resultó contradicho por el código. Los que dependen de contexto no leído tienen menor confianza y están marcados:

- M11: el catalizador no leyó nada.
- M13: la etapa 5 no leyó `design.md`, y la etapa 8 lo leyó pero no discute D5.
- B3: el informe de la etapa 7 no declara su contexto.
- R6: el revisor no leyó `tasks.md`.
