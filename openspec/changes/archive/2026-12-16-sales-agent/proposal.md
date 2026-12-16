# Proposal

## Why

Con el canal listo (`whatsapp-channel`), la etapa 4 de `openspec/ROADMAP.md` pide el agente que automatiza los pasos 4 a 6 de la línea de venta: busca el pedido por su código cuando la clienta escribe, le pasa los datos de pago, recibe el comprobante y lo deja a una persona. También atiende a quien escribe directo al chat con un código de carrito («Adoptadas por defecto»: «El agente atiende las dos entradas»).

El riesgo de un agente es que invente un precio, una talla o una disponibilidad, o que mande datos de la clienta a un tercero. Este change construye el agente con un validador que revisa cada respuesta, límites de pasos, de mensajes y de gasto, y casos de prueba, contra un modelo guionado. El adaptador de DeepSeek Flash se escribe completo y queda apagado hasta que exista la clave.

## What Changes

- **Contexto nuevo `agent` en la API**, que implementa el puerto del que responde de `whatsapp-channel`.
- **Puerto del modelo (`LanguageModelPort`)** con dos adaptadores: el guionado (pruebas y desarrollo, nunca en producción) y DeepSeek Flash (`deepseek-flash`, API compatible con OpenAI). Se elige con `AGENT_MODEL` (`off`, `scripted`, `deepseek`); sin clave, DeepSeek no se puede elegir y el agente queda apagado.
- **Herramientas:** buscar modelos, ver disponibilidad, buscar un pedido por su código, leer un carrito por su código, apartar par, resumen de los pedidos del chat y pasar a una persona. El servidor pone el teléfono y el chat en cada llamada; el modelo no los ve ni los elige.
- **Validador** de cada respuesta antes de enviarla: bloquea todo precio o disponibilidad que no salió de una herramienta en esta misma respuesta, toda talla que no salió en la conversación, el precio de un producto dicho de otro, toda cantidad de existencias, todo pago afirmado que el pedido no tiene y toda oferta que no está en los textos del negocio, también con números escritos en palabras. El caso pasa a una persona.
- **Pedido no encontrado:** si un código bien formado no da con un pedido del teléfono del chat, el servidor pasa el caso a una persona; el agente nunca dice que el pedido no existe.
- **Privacidad:** al modelo van el texto de la conversación, sin el teléfono ni el nombre del contacto (también si la clienta los escribe), y los resultados de las herramientas. Cada llamada al modelo queda registrada; su cuerpo se vacía a los 90 días y sus filas se borran con el chat. Antes de encender DeepSeek, `/privacidad` dice que el texto de los chats va a esa empresa.
- **Límites:** 6 pasos de herramienta por respuesta, 40 mensajes por chat al día, un límite global de llamadas al modelo por minuto, tope de gasto de US$10 al mes con alerta al 80 % y corte, y paso a una persona si el modelo falla o tarda.
- **Modos:** autónomo (envía) o copiloto (deja un borrador), por configuración. El primer mensaje del agente en un chat avisa que es un asistente automático.
- **Textos del negocio** (envíos, pagos, cambios, tallas, horarios, dirección): textos genéricos en un archivo del código hasta que los socios entreguen los suyos, con una tabla que `admin-orders-crm` permite editar.
- **Casos de prueba:** 20 escritos por quien construye y 20 por otro agente que no vio el validador, con un script de evaluación contra DeepSeek.
- **Pedidos:** dos casos de uso nuevos para el agente (`FindChatOrderUseCase`, `ListChatOrdersUseCase`) que solo devuelven la vista pública y comprueban el teléfono del chat.
- **Panel:** el estado del agente (modelo, modo y gasto del mes con su alerta) en «Simulador», y los textos de los motivos nuevos.

## Puerta de salida

La de la hoja de ruta, compartida con `whatsapp-channel`, copiada tal cual:

- la prueba de contrato del canal pasa con el simulador;
- un mensaje entrante repetido no produce una segunda respuesta, y una falla inyectada entre enviar y marcar no produce un segundo envío;
- un mensaje escrito como persona pausa al agente en 5 s o menos, y devolver el caso lo reanuda;
- en ninguna llamada registrada al modelo aparecen el teléfono ni el nombre del contacto;
- el validador bloquea 40 de 40 respuestas sembradas con un precio, una disponibilidad o una talla que no vino de una herramienta;
- DeepSeek Flash llama a las herramientas con argumentos válidos en 20 de 20 casos, en 3 corridas seguidas;
- respuesta del agente en 10 s o menos en el percentil 95, medida con DeepSeek sobre los 40 casos;
- un bucle sembrado se corta al sexto paso de herramienta, y 100 % de los adjuntos pasan a una persona.

Este change cierra los puntos 4, 5 y 8, y vuelve a comprobar los puntos 2 y 3 con el agente en lugar del respondedor fijo. Los puntos 6 y 7 piden llamar a DeepSeek de verdad: sus pasos están escritos y van en el grupo final «Espera la clave de DeepSeek»; el change no se archiva hasta pasarlos.

## Capabilities

### New Capabilities
- `sales-agent`: el bucle del agente, el puerto del modelo y sus adaptadores, los modos, el aviso de asistente, la derivación, los límites, el tope de gasto, la privacidad hacia el modelo y el registro de llamadas.
- `sales-agent-tools`: las herramientas, sus argumentos, lo que devuelven y las reglas que pone el servidor.
- `sales-agent-validator`: qué revisa el validador, qué bloquea y qué deja pasar.
- `sales-agent-evaluation`: los 40 casos, quién los escribe y cómo se mide contra DeepSeek.
- `agent-business-texts`: los textos del negocio, sus valores genéricos y su lectura.

### Modified Capabilities
- `data-retention`: las filas del agente se borran con su chat y los cuerpos de las llamadas al modelo se vacían a los 90 días.
- `shop-account-pages`: `/privacidad` dice que el texto de los chats va, sin el WhatsApp ni el nombre, a DeepSeek.

Los motivos de derivación nuevos se suman a la lista del dominio de `conversations` sin cambiar sus requisitos.

## Impact

- **API (`services/api`):** contexto `agent`; migración `1795400000002-CreateAgent` (`agent_runs`, `agent_model_calls`, `agent_tool_calls`, `agent_texts`); variables `AGENT_MODEL`, `AGENT_MODE`, `DEEPSEEK_*` y `AGENT_*` de límites; `orders` exporta tres casos de uso más; `privacy` vacía los cuerpos de las llamadas (`RETENTION_AGENT_LOG_DAYS`) y `retention_runs` suma una columna; `conversations.module.ts` recibe el que responde desde `app.module.ts`; `ARCHITECTURE.md` y `docs/database.dbml`.
- **Panel (`apps/admin`):** `AgentStatus.tsx` en «Simulador», textos de motivos y una ruta más en el proxy.
- **Tienda (`apps/shop`):** `/privacidad` nombra al proveedor del modelo (grupo «Espera la clave de DeepSeek», antes de encenderlo).
- **Operación:** `docs/operacion.md` dice que sin ese texto publicado no se enciende el modelo real.
- **Dependencias:** ninguna nueva; el adaptador de DeepSeek usa `fetch`.
- **Fase del roadmap:** etapa 4, «Automatizar con WhatsApp», segundo change.

## Out of scope

- El adaptador real de WhatsApp y el piloto.
- La evaluación con chats reales (la hace el piloto, o esta misma suite si llegan menos de 20 chats).
- Confirmar pagos o cancelar pedidos desde el agente: no puede (Reglas del agente).
- Crear una cuenta de clienta: el agente puede ofrecerla y nunca la crea.
- Editar los textos del negocio en el panel, el tablero y la cola de aprobación: `admin-orders-crm`.
- La prórroga de 30 minutos por adjunto: `admin-orders-crm`.
- Avisos a la clienta fuera de las 24 horas y por pasos de entrega.
