# Proposal

## Why

La etapa 4 de `openspec/ROADMAP.md` automatiza los pasos 4 a 6 de la línea de venta por WhatsApp. Antes del agente hace falta el canal: recibir y guardar cada mensaje una sola vez, en orden por conversación, enviar cada respuesta como mucho una vez y dejar que una persona tome el chat en cualquier momento. Todavía no hay número ni conexión de WhatsApp elegida (decisión abierta de los socios), así que el canal se construye detrás de un puerto y se prueba con un simulador en el panel, como manda la regla «Todo proveedor externo entra por un puerto con dos adaptadores».

Es el primero de los tres changes de la etapa 4 y va antes de `sales-agent` y de `admin-orders-crm`.

## What Changes

- **Contexto nuevo `conversations` en la API.** Conversación por número de WhatsApp, con su registro de mensajes entrantes y salientes, sus estados (agente atendiendo, espera a una persona, persona atendiendo, cerrada) y el motivo de cada derivación.
- **Puerto del canal (`ChannelPort`)** con su adaptador local, el simulador, elegido por `CHANNEL_ADAPTER`. Una suite de contrato que después correrá también contra el adaptador real.
- **Entrada una sola vez y en orden.** Un mensaje repetido del proveedor no se guarda dos veces. Cada conversación se procesa de a un mensaje, con un reclamo por plazo, fuera de toda transacción larga.
- **Salida como mucho una vez.** La respuesta se guarda pendiente, pasa a «enviando» antes de llamar al canal y a «enviada» después. Si no se sabe si salió, no se reintenta: el caso pasa a una persona.
- **Pausa por chat e interruptor global.** Un mensaje escrito como persona pausa al agente en ese chat; «Devolver al agente» lo reanuda. Un interruptor apaga el agente: los chats que esperan respuesta pasan a personas al apagar, y los demás cuando la clienta vuelve a escribir, sin respuesta automática.
- **Adjuntos.** Todo adjunto pasa a una persona sin que nadie lo interprete y se guarda en la base, fuera de las imágenes públicas del catálogo. Se descarga con cabeceras que impiden que el navegador ejecute nada.
- **Borrado por plazo de los chats.** La pasada diaria de `privacy-retention` borra también los chats de quien nunca compró, con sus mensajes y adjuntos, en su mismo modo (simulación por defecto). `/privacidad` lo dice.
- **Respuesta fija al derivar:** «Te atiende una persona del equipo en unos minutos», una vez por derivación.
- **Puerto del que responde (`ConversationResponderPort`).** En este change lo implementa un respondedor que siempre deriva; `sales-agent` pone el agente en su lugar.
- **Panel:** pantalla «Simulador» (`/simulador`), donde se escribe como clienta o como persona, se adjunta un archivo, se pausa y se devuelve el chat y se usa el interruptor.

## Puerta de salida

La de la hoja de ruta, compartida con `sales-agent`, copiada tal cual («Etapa 4», «`whatsapp-channel` y `sales-agent`»):

- la prueba de contrato del canal pasa con el simulador;
- un mensaje entrante repetido no produce una segunda respuesta, y una falla inyectada entre enviar y marcar no produce un segundo envío;
- un mensaje escrito como persona pausa al agente en 5 s o menos, y devolver el caso lo reanuda;
- en ninguna llamada registrada al modelo aparecen el teléfono ni el nombre del contacto;
- el validador bloquea 40 de 40 respuestas sembradas con un precio, una disponibilidad o una talla que no vino de una herramienta;
- DeepSeek Flash llama a las herramientas con argumentos válidos en 20 de 20 casos, en 3 corridas seguidas;
- respuesta del agente en 10 s o menos en el percentil 95, medida con DeepSeek sobre los 40 casos;
- un bucle sembrado se corta al sexto paso de herramienta, y 100 % de los adjuntos pasan a una persona.

Este change cierra los puntos 1, 2, 3 y la segunda mitad del 8 («100 % de los adjuntos pasan a una persona»). Los demás los cierra `sales-agent`; los puntos 2 y 3 se vuelven a comprobar allí con el agente real.

## Capabilities

### New Capabilities
- `chat-channel`: el puerto del canal, el simulador, la entrada sin duplicados, la salida como mucho una vez, la ventana de 24 horas y los adjuntos privados.
- `chat-conversations`: la conversación y sus mensajes, su orden de proceso, sus estados, la derivación con respuesta fija, la pausa por chat, «Devolver al agente» y el interruptor global.
- `admin-chat-simulator`: la pantalla «Simulador» del panel, su lugar en el menú, sus permisos y el proxy.

### Modified Capabilities
- `data-retention` (de `privacy-retention`): suma el borrado por plazo de los chats y su texto en `/privacidad`.
- `shop-account-pages`: «Qué guardamos» de `/privacidad` nombra los chats con la tienda.

## Impact

- **API (`services/api`):** contexto `conversations` (tres capas, `testing/`), migración `1795400000001-CreateConversations`, variables `CHANNEL_ADAPTER`, `CONVERSATION_POLL_MS`, `CONVERSATION_WORKER`, `CONVERSATION_LEASE_SECONDS` y `CHANNEL_ATTACHMENT_MAX_BYTES`, `ARCHITECTURE.md` y `docs/database.dbml`; en `privacy`, el repositorio, el informe y las dos columnas nuevas de `retention_runs`.
- **Panel (`apps/admin`):** `/simulador`, isla `ChatSimulator.tsx`, componente `AgentSwitch.tsx`, permisos `chats:work` y `agent:switch`, rutas del proxy y un enlace en el menú.
- **Tienda (`apps/shop`):** `/privacidad` nombra los chats y su plazo.
- **Fase del roadmap:** etapa 4, «Automatizar con WhatsApp», primer change.

## Out of scope

- El adaptador real de WhatsApp (Cloud API o un proveedor con coexistencia) y su webhook: se construye en «Piloto y lanzamiento del agente», cuando los socios elijan la conexión.
- Plantillas para escribir fuera de las 24 horas.
- El agente, el modelo, el validador y los límites del agente: `sales-agent`.
- Tablero de casos, tomar un caso, caja de respuesta del tablero, «en cobro», pantalla de clientas y cola de aprobación: `admin-orders-crm`.
- Borrar los chats de quien sí compró (Open Questions de `design.md`).
- La segunda fase de las cuentas y `growth-seo-analytics`.
