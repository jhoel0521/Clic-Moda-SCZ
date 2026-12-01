# Comprehension Report — ronda 2

**Target:** `openspec/changes/roadmap-realignment/roadmap-draft.md` (líneas 1-318 y 319-483)
**Etapa:** 6 (Comprehension Test) · **Revisor:** `egm-comprehension` (Sonnet) · **Estado:** completed
**Contexto entregado:** ninguno; el revisor leyó solo el documento.

## What this proposes

El documento propone construir en casa un sistema de ventas para un negocio de zapatos de Santa Cruz que hoy vende solo en Lives y anota los pedidos en un cuaderno. El sistema tiene una tienda con carrito y un botón «Pedir por WhatsApp». Un agente de IA responde con precio y stock reales y aparta el par. Un panel con tablero de casos deja que una persona tome el caso y confirme el pago. Se hace en bloques ordenados, sin fechas. El único punto fijo es la reunión de socios del domingo 6, donde se muestra todo con adaptadores locales y sin servicios de pago, y donde los socios eligen cómo conectar el WhatsApp real. Después viene un piloto de 7 días en modo copiloto, y de ahí un lanzamiento que puede ser autónomo hasta la reserva.

## How the existing system works, per this document

Ya existen la API (login con roles, catálogo, inventario con cola de comandos y eventos, imágenes y configuración), el panel de inventario y catálogo, y la tienda con catálogo paginado, detalle y la cookie `ref`. La tabla de existencias ya tiene la columna `reserved` y el catálogo ya la resta, pero nada la mueve todavía. No existen reservas, pedidos, clientes, canal de WhatsApp, agente, tablero, carrito ni despliegue.

## Hallazgos

1. **Blocker, líneas 72 y 122-123.** El flujo de compra no se puede seguir de punta a punta. Entre el paso 4 («aparta el par») y el paso 5 («confirma el pago») falta todo el pago.
   - Nunca se dice cómo ni dónde paga la clienta.
   - Tampoco se dice que ella envía un comprobante. Eso solo aparece de pasada en las líneas 91 y 104.
   - No se dice dónde se registra el pedido, ni qué pasa con la entrega (domicilio o recojo) que el agente pregunta.
   - La línea 112 dice que la dirección la pide una persona, pero el paso 4 hace preguntar la modalidad al agente. No se dice dónde queda guardada esa respuesta.
   - El fin del flujo («preparado» y «entregado») queda diferido al piloto en la línea 97.

2. **Major, líneas 72 y 123.** Contradicción sobre cuándo existe el pedido.
   - El paso 5 dice que el pedido «queda registrado» después de que una persona confirma el pago.
   - La línea 97 define «apartado» como primer estado del pedido, y el tablero tiene una columna «apartado en espera de pago» mientras el pedido siga apartado.
   - Si el pedido ya existe como «apartado», el paso 5 no es su creación. Además, el documento nunca dice qué relación hay entre reserva y pedido: uno a uno, o un pedido con varias reservas.

3. **Major, líneas 93 y 114.** El límite de «2 reservas activas por teléfono» es ambiguo: una reserva puede ser un par o el carrito completo. Un carrito con 3 pares se puede leer de las dos maneras, y la puerta del bloque 1 (línea 358) no lo aclara.

4. **Major, líneas 24, 31 y 443.** El agente de la demo contradice la regla de no usar servicios de pago.
   - La demo muestra al «agente que responde con precio y stock reales».
   - La línea 24 y la puerta del bloque 5 exigen «ningún servicio de pago», y la línea 187 dice que el adaptador local del modelo es uno guionado.
   - El documento nunca dice si en la reunión el agente es el modelo guionado (respuestas fijas) o DeepSeek, que cuesta dinero.
   - Si es el guionado, no está dicho qué demuestra la demo ante los socios. Si es DeepSeek, la regla se rompe.

5. **Major, líneas 235, 282 y 469.** El change `growth-seo-analytics` aparece en dos lugares incompatibles: la tabla de frentes lo ubica en el bloque «Piloto» (con la medida del `ref`), y «Después del lanzamiento» y «Fuera de alcance» lo dejan sin fecha. A la vez, el bloque 1 (línea 350) ya construye el guardado del `ref`.

6. **Major, líneas 269, 450 y 483.** El piloto se define de dos formas: la línea 450 dice que empieza cuando el número real está conectado; las líneas 269 y 483 dicen que «empieza con el simulador»; la línea 481 dice «No hay piloto» si no hay decisión de conexión. Tampoco queda claro si un piloto solo con simulador puede cumplir «30 conversaciones y 5 pedidos» (línea 460).

7. **Major, líneas 53, 130, 249 y 417.** El modo copiloto depende de algo que se puede recortar. La cola de aprobación es el recorte número 4 y el piloto corre en copiloto. No se dice dónde se activa el modo, cuál es su valor por defecto en el simulador y en la demo, ni si la cola se construye después de la reunión aunque es requisito del piloto.

8. **Major, líneas 106, 196-202 y 414.** Falta cómo escribe la persona a la clienta. En la opción A es desde la app del celular, y no se explica cómo detecta el sistema ese mensaje. En la opción B los chats «se leen en el panel», pero el bloque 4 (líneas 414-418) no incluye responder desde el panel. No se dice cómo se reanuda el agente después de pausarse.

9. **Major, líneas 122-123.** Las columnas del tablero no son claramente excluyentes: una conversación puede estar en «persona atendiendo» y con su pedido «apartado en espera de pago». «Cerrado» solo se define para conversaciones con pedido. Falta decir si un pago sobre una reserva vencida (línea 92) reabre una conversación ya cerrada y qué estado toma el pedido «vencido» al volver a apartarse.

10. **Major, líneas 94, 187 y 368.** El adaptador real de Meta se construye antes de elegir proveedor. La línea 176 dice que no se crea un puerto para un proveedor que todavía no se integra; el bloque 2 construye el adaptador «Cloud API de Meta»; la opción A puede ser un proveedor intermediario (línea 203) del que no se dice si usa la misma API; y la reunión elige después de cerrado el bloque 2.

11. **Nit, líneas 56, 120, 21-22, 187 y 448.** Términos usados antes de definirse o nunca definidos: «casos sembrados», «semilla», «bloque» (usado mucho antes de la línea 319), «piloto» (usado desde la línea 51, definido en la 448), «tablero» y «caso» (usados desde la 33, definidos en la 120), «caso» frente a «conversación», «resumen del pedido», «showroom», y «bento» y «masonry» (usados en la 50, explicados en la 135).

12. **Nit, líneas 91 y 94.** No se dice qué pasa al cumplirse el tope de 24 horas del congelamiento ni cada cuánto corre el barrido. La puerta de 60 s (línea 356) obliga a que corra con más frecuencia que eso.

13. **Nit, líneas 104 y 91.** «Todo adjunto en un chat con un par apartado» también atrapa adjuntos que no son comprobantes; no se dice qué ocurre con un adjunto en un chat sin par apartado; y el congelamiento se activa por «llega un comprobante» aunque el sistema solo detecta adjuntos.

14. **Nit, líneas 126 y 414.** No se dice quién cancela (los permisos de la línea 126 no lo asignan). Despacho «ve los pedidos confirmados para prepararlos», pero el estado «preparado» no existe hasta el piloto.

15. **Nit, líneas 208 y 91.** La ventana de 24 horas de WhatsApp puede chocar con el congelamiento de hasta 24 horas. No se dice qué ocurre si la persona necesita escribir pasada la ventana ni se menciona una plantilla para ese caso.

16. **Nit, líneas 420 y 374.** Los 20 casos sembrados prueban el validador (línea 381) y, si faltan chats reales, sirven también de medida de evaluación (línea 420). Medir con lo mismo que se usó para construir no es una prueba independiente, y el documento no lo advierte.

17. **Nit, línea 62.** «El desarrollador pasa a ser socio del negocio» queda sin contexto ni consecuencia en el resto del plan.

18. **Nit, línea 327.** El bloque 0 archiva `stock-movements-events` y completa «13 specs», sin explicar cuáles son ni por qué 13.
