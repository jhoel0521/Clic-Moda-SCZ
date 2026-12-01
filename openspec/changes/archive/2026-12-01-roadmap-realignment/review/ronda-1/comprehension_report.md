# Comprehension Report

**Target:** `openspec/changes/roadmap-realignment/roadmap-draft.md` (líneas 1-184 y 185-336)
**Etapa:** 6 (Comprehension Test) · **Revisor:** `egm-comprehension` (Sonnet) · **Estado:** completed
**Contexto entregado:** ninguno; el revisor leyó solo el documento.

## What this proposes

El documento propone convertir la tienda actual (un catálogo con un botón de consulta por WhatsApp) en una tienda que vende por WhatsApp con un agente de IA. El agente responde con datos reales de la API, aparta el par y pide los datos de entrega. Una persona confirma el pago. Todo se construye en 5 días (2 al 6 de dic) con adaptadores locales y gratuitos. El domingo 6 los socios ven la demo y deciden si pagan número, dominio y servidor. Después viene una semana de piloto (7 al 13) con el agente en modo copiloto, y el lanzamiento el lunes 14 solo si pasan las puertas medibles. También se piden cosas a los socios, a un proveedor y a Meta en fechas concretas.

## How the existing system works, per this document

Hay una API NestJS con arquitectura hexagonal. Tiene login del personal con tres roles, catálogo (categorías, modelos, variantes de color y talla, precios, fotos), inventario con cola de comandos atómica, tipos de movimiento y eventos de dominio con reintentos, imágenes y configuración. Ya existe la columna `reserved` en existencias y el catálogo público la resta. El panel Astro maneja inventario, productos, categorías, imágenes, configuración y tipos de movimiento. La tienda Astro tiene portada, catálogo paginado con filtros, detalle con consulta por WhatsApp, contacto, sitemap, datos estructurados y una cookie `ref`. No existen reservas, pedidos, clientes, canal de WhatsApp, agente, tablero, carrito ni despliegue.

## Hallazgos

1. **Major. Líneas 3, 12, 187 y 225-336 (numeración de días).** El texto dice «el día 5 (domingo 6)», pero el Día 0 es el martes 1 y el Día 1 es el miércoles 2. Los lectores nuevos tienen que deducir que «día N» es el N-ésimo día de trabajo desde el miércoles. El cuerpo usa «día 2», «día 4» y «día 5» sin fecha: línea 110 («desde el día 2»), línea 111 («evaluación del día 4»), líneas 158-160 y línea 12. La línea 187 sí lo explica, pero queda 100 líneas después del primer uso. Conviene poner una definición o un mapa día-fecha al inicio.

2. **Major. Líneas 9, 18 y 304 («decisión de cómo conectar el WhatsApp real»).** Los términos «coexistencia», «Cloud API directo con Meta», «proveedor» y «número de prueba de Meta» aparecen en la línea 110 y en las decisiones abiertas. Nunca se explica qué es la coexistencia, por qué importa para mantener el WhatsApp Business y las llamadas, ni qué diferencia hay entre las dos opciones. Un lector nuevo no puede entender la decisión abierta más importante. Falta un párrafo corto o un enlace.

3. **Major. Línea 36 y línea 253 («código que la API valida»).** No se dice qué contiene el código, cómo se genera, qué valida la API ni qué pasa si es inválido. También se confunde con el código `ref` del enlace (líneas 66 y 214). No queda claro si son el mismo código o dos distintos.

4. **Major. Líneas 36 y 101 («aparta el par por un tiempo corto»).** El tiempo de la reserva nunca se da. La línea 52 dice «en el tiempo definido» para un caso sin tomar, y tampoco da el valor ni dice dónde se define. Quien implemente no sabe si son minutos u horas. Tampoco se explica cómo se relaciona el vencimiento con el pago manual, que es el mayor riesgo declarado (línea 27).

5. **Major. Líneas 52, 113 y 112 («avisa al Gerente»).** El aviso al equipo aparece como adaptador con elección «después del piloto». Mientras tanto el tablero debe «avisar al Gerente». No se aclara por qué canal se avisa durante el piloto. Además el tablero lista 5 columnas, pero los estados del pedido de la línea 213 son otros 6. No se explica cómo se relacionan las columnas del caso con los estados del pedido.

6. **Major. Línea 64 («cola de comandos atómica») y líneas 100, 101, 207.** La «cola de stock que ya existe» es el centro del Día 1. El documento solo la nombra, sin decir qué hace ni cómo se extiende para reservas (por ejemplo, si `reserved` se actualiza por esa cola). Para el riesgo principal el lector tiene que confiar sin entender el mecanismo.

7. **Major. Línea 46 (validador) y línea 241.** El validador bloquea si un precio no vino de una herramienta. No se dice si también cubre stock y tallas. La línea 280 pide «0 precios o stock inventados», así que cubrir stock parece necesario, pero la regla habla solo de precios y la línea 241 solo prueba precios. Tampoco se dice cómo detecta un precio en texto libre.

8. **Major. Líneas 111 y 139 (DeepSeek Flash).** Se llama «Elegido» y «cerrada», pero se condiciona a la evaluación del día 4 y a una prueba de imagen el día 2. No se explica por qué el modelo debe aceptar imágenes. Además la línea 149 dice «Sin tope» de gasto, mientras que no se estima el costo del modelo, aunque la demo incluye «costos mensuales» (línea 19).

9. **Major. Líneas 147 y 39.** La decisión abierta «Entradas del agente» vence el 2 dic con valor por defecto «las dos». El guion de demo, la línea 39 y los hitos ya asumen que son las dos, y la tabla de abiertas contradice la línea 39 («El agente atiende las dos entradas»). Hay que decir si el valor por defecto ya está tomado.

10. **Major. Líneas 123 y 267-284 (alcance del Día 4).** Un solo día (sábado 5) cubre tablero, pedidos, clientes, textos y reglas, cola de aprobación y evaluación con 40 chats. Los riesgos (línea 161) dicen que el sábado y el domingo «no se trabaja», pero el plan programa construcción esos días. El texto es contradictorio y el lector no sabe si se trabaja o no.

11. **Major. Líneas 128 y 313 («servidor MCP», «solicitudes de listado», «feed de productos»).** MCP aparece en el frente de ChatGPT y Claude y no se define. Tampoco se explica qué es el «feed de productos» ni a quién se envían las «solicitudes de listado». La línea 128 lo ubica en `growth-seo-analytics`, pero el Día 3 no lo incluye y el MCP pasa a la semana piloto. Hay un desajuste.

12. **Major. Líneas 123 y 126-127 frente al plan por día.** El Día 0 usa `pnpm check` y el Día 1 usa `pnpm check:full`. No se explica la diferencia entre los dos comandos. Tampoco se explica el hook de commit (línea 102) ni qué son `.ux/`, `ux-plan-review`, `ux-check` y `modern-web-guidance` (línea 103). Son términos propios del proyecto sin definición ni enlace.

13. **Major. Línea 171 y línea 11.** La razón para estacionar `customer-accounts` («WhatsApp ya identifica a la clienta por su teléfono») no explica cómo se maneja la identidad cuando la clienta llega de la tienda y no del chat. No se describe cómo se vincula el carrito (en el navegador) con el teléfono antes de que abra WhatsApp. Es el hueco central del flujo: ¿en qué momento se crea el cliente y con qué dato?

14. **Major. Líneas 56 y 311-318 («copiloto» frente a la puerta de lanzamiento).** La puerta de lanzamiento exige «90 % o más de respuestas aprobadas sin editar», pero no se dice en qué modo opera el agente el lunes 14 (autónomo o copiloto). La línea 157 dice «No se lanza en autónomo», lo que implica que el lanzamiento podría ser autónomo. La línea 148 pone la autonomía como decisión abierta. Falta decir qué modo entra el lunes 14.

15. **Major. Línea 329 («primeros 1.000 al mes»).** Se menciona un límite de 1.000 mensajes en Meta sin explicar. El método de pago «bloquea el envío después de los primeros 1.000», cosa que aparece solo ahí.

16. **Nit. Líneas 24 y 156.** «Menos de 5 mil Bs» frente a «US$59» de mensualidad: no se da la equivalencia en la misma moneda, así que el lector no puede juzgar el riesgo.

17. **Nit. Líneas 3 y 60.** «Bento» y «masonry» son términos de diseño que no se explican.

18. **Nit. Líneas 52, 99 y 195.** «Gerente» aparece como rol y se usa en la línea 52, pero «Despacho» y «Atención» no se describen y no se dice quién toma los casos o confirma pagos.

19. **Nit. Líneas 41-48 frente a línea 281.** «100 % de comprobantes derivados» presupone que el agente reconoce un comprobante, que llega como imagen. No se explica cómo se reconoce (por el modelo o por el tipo de adjunto).

20. **Nit. Línea 195 y línea 189.** «Completar el propósito de 13 specs» y «contexto de `openspec/config.yaml`»: términos de OpenSpec sin enlace. El lector nuevo no sabe qué es un «change» ni una «spec».

**Cierre del revisor:** no hubo secciones que no pudiera parafrasear. Los huecos principales son los de conexión del flujo (hallazgos 3, 4, 13 y 14) y los términos del proyecto sin definir (2, 11 y 12).
