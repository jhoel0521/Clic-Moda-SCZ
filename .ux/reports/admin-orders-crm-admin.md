# ux-check — admin-orders-crm (panel: Casos, Clientas, Agente, Simulador y aviso de casos sin tomar)

- **Date**: 2026-12-15 · **Skill**: ux-check (revisión con ojos nuevos, estática) · **Standard version**: 0.3.2
- **Apps / platforms**: admin / web (teléfono a 360 px con una mano, y escritorio) · **Stack**: astro + react + tailwind-v4
- **Method**: `scan.mjs --platform mobile` sobre 22 archivos (0 bloqueantes, 0 mayores, 1 menor candidato, descartado como falso positivo y aun así aclarado) · lectura de cada archivo contra `specs/` y D8 de `design.md` · lista de ux-laws · glosario. Sin render ni pruebas ejecutadas. Candidatos: 1 del escáner reclasificado; 13 hallazgos propios.

## Verdict: READY (a falta de la lista «To verify», que pide un navegador)

| Blocker | Major | Minor | Suggestion | Unverifiable |
|---|---|---|---|---|
| 0 | 0 | 0 | 2 | 9 |

Hallazgos de la revisión, todos corregidos: 0 bloqueantes, 3 mayores, 11 menores (ver abajo con su severidad original).

## Summary
El informe anterior era la lectura de quien escribió las pantallas y daba «0 mayores». La revisión encontró tres mayores reales para quien atiende con una mano a 360 px: el aviso de 5 minutos se perdía al desplazarse, tres tarjetas del agente empujaban la lista de «Esperan» fuera de la primera pantalla, y el diálogo de «Confirmar pago» empezaba con el foco en la acción que mueve dinero. Los demás eran estados y foco. Todo se arregló en el código; dos sugerencias quedan abiertas a propósito.

## Findings (severidad original; todos corregidos)

### Mayores
- **[M1] El aviso de 5 minutos se iba al desplazarse** · `AdminLayout.astro` · `UnclaimedAlert` · fitts/peak-end. La franja estaba en el flujo, bajo una cabecera fija solo del teléfono: con la página desplazada, quien no oye el sonido no veía el aviso. Arreglo: cabecera y franja van en un mismo contenedor fijo arriba (`sticky top-0 z-20`); la franja es más baja (`py-2`) para no comer pantalla.
- **[M2] En «Casos» a 360 px la lista de «Esperan» quedaba bajo tres tarjetas** · `CaseBoard.tsx` · hick / «qué hacer primero». El interruptor del agente, su estado y el sonido iban antes de las pestañas (~330 px). Arreglo: en el teléfono van después de las columnas (`max-lg:order-last`); desde 1024 px siguen arriba. La pestaña «Esperan» además lleva icono y texto oculto «N sin tomar hace más de 5 minutos» cuando hay casos pasados, y la tarjeta marcada ya no repite «Sin tomar» dos veces.
- **[M3] «Confirmar pago» recibía el foco al abrir el diálogo** · `ConfirmDialog.tsx` (lo usan Casos y Pedidos) · fitts-spacing / acción irreversible. Una tecla o un toque de más confirmaba el pago. Arreglo: el foco empieza en «Volver», como en `ConfirmPrompt` (devolver y cerrar ya lo hacían).

### Menores
- **[m1] «Cerrar» (la hoja) junto a «Cerrar chat»** · `CaseDetail.tsx`. Dos «Cerrar» con efectos distintos y a mano con prisa. Ahora la hoja dice «Volver a Casos».
- **[m2] El detalle no tenía «cargando» ni «Reintentar»; un fallo al refrescar era mudo** · `CaseDetail.tsx`. Ahora dice «Cargando…», «Reintentar» tras un fallo inicial y «Sin conexión: datos de las HH:MM» sin vaciar lo último.
- **[m3] Tomar un caso ajeno desde el detalle no decía quién lo tenía** · `CaseDetail.tsx`. Ahora anuncia «Ahora lo atiendes tú (lo tenía Ana)», igual que el tablero.
- **[m4] Tomar no era la acción principal de un caso sin dueño, sin borrador ni pedido** · `CaseDetail.tsx` (era la sugerencia s2). Ahora lo es.
- **[m5] «Corregir» dejaba el foco perdido** · `DraftReview.tsx`. El campo recibe el foco al abrir y «Cancelar» devuelve el foco a «Corregir».
- **[m6] «Guardado» seguía visible tras volver a escribir** · `AgentTextsEditor.tsx`. Se borra al editar.
- **[m7] «Volver al genérico» no anunciaba nada y su botón desaparecía con el foco puesto** · `AgentTextsEditor.tsx`. Anuncia «Vuelto al texto genérico» y lleva el foco al campo.
- **[m8] En Clientas, un fallo con resultados a la vista no ofrecía «Reintentar»; el número de resultados no se anunciaba** · `CustomersBoard.tsx`. Se suma «Reintentar» y una región con «N clientas».
- **[m9] «Ver casos» dentro de «Casos» no llevaba a ningún lado** · `UnclaimedAlert.tsx`. Se oculta en `/casos`.
- **[m10] El error o el aviso del tablero (p. ej. «Tomar» falló) quedaban arriba, fuera de la vista en el teléfono** · `CaseBoard.tsx`. Se acercan a la vista al aparecer.
- **[m11] Campo de archivo del simulador: el escáner no veía su `id`** · `ChatForms.tsx`. Falso positivo (tenía etiqueta); el `id` ahora va escrito directo.

### Sugerencias abiertas (no bloquean)
- **[s1] Cinco columnas a 1024 px junto a la barra lateral** quedan angostas. D8 fija 1024 px; mover el corte a 1280 px es un cambio de plan. Mirar en un navegador.
- **[s3] «Devolver al agente» del simulador no pide confirmación** (el del detalle de Casos sí). Es una herramienta del Gerente con chats de prueba que no salen a WhatsApp, y su e2e (`e2e/simulador.spec.ts`, fuera de este alcance) hace un solo toque. Si se quiere uniforme, hay que tocar ese e2e.

## Glosario
Se sumaron al glosario de `.ux/standard/users.md` (versión 0.3.2): Caso, Tomar, Devolver al agente, Comprobante recibido, Borrador, Clientas y Agente. Se buscaron en el código las palabras que no se deben usar (Ticket, Conversación, Asignar, Reclamar, Sugerencia, Bot, IA, Clientes, Contactos…): ninguna aparece en textos de pantalla. «Tomar», «Devolver al agente», «Comprobante recibido», «Borrador», «Clientas» y «Agente» se dicen siempre igual (tarjeta, detalle, avisos y diálogos). «Caso» se usa para la tarjeta y el tablero y «chat» para la conversación y sus verbos, como piden las specs («Cerrar chat», «Devolver el chat al agente»).

## ✅ What passes
- fitts (touch-target-platform): botones y pestañas `min-h-12`, filas `min-h-12`, enlaces `min-h-11`, interruptor 48 × 64 px, radios `size-6` con fila de 48 px.
- fitts (fitts-spacing): 16 px entre «Devolver al agente» y «Cerrar chat», entre «Aprobar y enviar» y «Rechazar», entre «Confirmar pago» y «Volver»; 12 px entre acciones de una tarjeta (spec: 8 px).
- Confirmar un pago: dos toques, diálogo con código, total y «Datos de las HH:MM», 409 y 404 con su texto y sin reintento, foco de vuelta a la tarjeta. Devolver y cerrar: confirmación con el foco en «Volver».
- Aviso de 5 minutos sin sonido y sin color: borde grueso + icono + «Sin tomar hace N min» en la tarjeta; franja con icono + texto + «Ver casos» en todo el panel (ahora fija); región viva que solo habla al cambiar el número; icono y texto en la pestaña.
- Sonido: opcional, se activa con un gesto, una vez por caso, «Toca la pantalla para oír los avisos» si el navegador lo bloquea, estado en texto («Sonido activado»).
- Quién ve qué: Casos y Clientas con `chats:work`, Agente con `texts:edit`, Simulador con `chats:simulate`; sin permiso, redirige al inicio; menú del teléfono con 4 enlaces y «Más» por prioridad.
- Estados: cargando, vacío con texto por columna, error con «Reintentar» y errores de campo bajo el campo con `aria-invalid`, en todas las pantallas.
- Tokens: solo clases del tema. Único literal fuera de tokens: `#fff9fb` en `theme-color` (igual a `bg`).

## ux-laws
| | Casos | Detalle | Clientas | Agente | Simulador |
|---|---|---|---|---|---|
| Fitts · tamaño y espacio | ✅ | ✅ | ✅ | ✅ | ✅ |
| Fitts · zona de alcance | ❔ | ❔ | ✅ | ✅ | ✅ |
| Hick · opciones | ✅ | ⚠️ | ✅ | ✅ | ✅ |
| Hick · CTA principal | ✅ | ✅ | ✅ | ✅ | ✅ |
| Jakob, Miller, Peak-End, Estética | ✅ | ✅ | ✅ | ✅ | ✅ |

⚠️ Detalle: con borrador y pedido apartado a la vez se ven hasta 9 botones, en secciones (caso, pedido, borrador, respuesta) de 3 como máximo cada una. Es un caso poco común y están agrupados; no se recortó para no quitar una acción de la spec.

## ❔ To verify (necesita un navegador)
1. A 360 px, sin desplazamiento horizontal en Casos, Clientas y Agente, y ningún control bajo 44 px (incluida la pestaña con icono).
2. Que la franja fija de 5 minutos no ocupe demasiado de una pantalla de 640 px con texto, «Ver casos» y el sonido a la vez.
3. Cinco columnas a 1024 px junto a la barra lateral (s1).
4. Contraste de `text-warning` y `text-muted` sobre `bg-tint` y `bg-surface`.
5. Que el lector de pantalla anuncie «N casos sin tomar» y «Pago confirmado: A-0012» una sola vez, y que en Casos con un caso pasado no hablen dos regiones a la vez de forma confusa (la franja y la del tablero).
6. Foco: «Volver» al abrir el diálogo de pago, retorno a la tarjeta, «Corregir» y «Volver al genérico»; Esc cierra los diálogos; un diálogo dentro de la hoja del detalle conserva el foco.
7. Que el tono suene una vez por caso tras un toque y no vuelva a sonar al pasar a «Casos».
8. Que un sondeo no mueva el foco ni cierre un diálogo con el teclado en pantalla abierto, y que `scrollIntoView` del aviso del tablero no salte de forma molesta.
9. Que el detalle de un caso con borrador deje ver la pregunta de la clienta sin desplazarse demasiado (el borrador va sobre los mensajes).

## Standard drift
Ninguno. Se actualizó el estándar: glosario con 7 términos (0.3.2).

## Next step
Correr las pruebas (`CaseBoard`, `CaseCard`, `CaseDetail`, `ConfirmDialog`, `cases.spec.ts`) y la lista «To verify».
