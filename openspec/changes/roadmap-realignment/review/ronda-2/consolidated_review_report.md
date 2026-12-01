# Informe consolidado de revisión — ronda 2

**Documentos revisados:**
- `openspec/changes/roadmap-realignment/roadmap-draft.md` (483 líneas; FeatureRange 1-318, DetailedRange 319-483), reescrito después de la ronda 1.
- `openspec/changes/roadmap-realignment/tasks.md` (36 líneas), la lista de tareas que se ejecuta a continuación.

**Fecha:** 2026-12-01
**Informes consolidados (en esta carpeta):** `zoom_out_report.md` (etapa 5), `comprehension_report.md` (etapa 6), `critic_report.md` (etapa 7), `intermediate_zoom_out_report.md` (etapa 8), `implementation_readiness_report.md` (etapa 9), `code_claims_report.md` (pasada extra sobre el código) y `tasks_readiness_report.md` (pasada extra sobre `tasks.md`).
**Comparación:** `review/ronda-1/consolidated_review_report.md`.

## 1. Resumen para quien decide

- **Roadmap:** no tiene Blockers, pero todavía no está listo para instalarse como `openspec/ROADMAP.md`. Antes de la tarea 3.1 hay que corregir los ítems de la lista 5(a) que tocan la reunión: M1 a M3, M5 a M8, M10, M12, M15 (la parte del simulador), M17, M19, M21 y M23 (la tarifa de Meta). M9 se corrige con un valor provisional. Las preguntas de la lista 5(b) van a la tabla «Abiertas» y no frenan la instalación.
- **tasks.md:** no se puede ejecutar tal cual. La tarea 3.5 borra relaciones reales de `docs/database.dbml` (Blocker T-B1). Las tareas 1.1 y 1.2 pueden correr ya. La 2.1 puede correr cuando termine con el `git add` que pide T-M2. Las demás necesitan antes sus correcciones.
- **Ítems consolidados:** 1 Blocker, 30 Major y 17 Nit, 48 en total, a partir de 125 hallazgos sueltos. Roadmap: 0 Blocker, 23 Major y 11 Nit. tasks.md: 1 Blocker, 7 Major y 6 Nit.
- **Frente a la ronda 1** (3 Blocker, 18 Major y 15 Nit, solo sobre el roadmap): los tres Blockers del roadmap ya no lo son. De los 21 ítems Blocker y Major de la ronda 1, 7 quedan resueltos, 14 en parte y ninguno sin resolver. Hay más Majors porque esta ronda comprobó el texto contra el código, revisó `tasks.md` y todos los revisores leyeron el contexto, salvo el de la etapa 6.
- **Lo más urgente:** cómo se reserva (M1: el texto choca con las restricciones de la base de datos), con qué modelo responde el agente en la reunión (M2) y la tarea 3.5 (T-B1).

## 2. Estado de los revisores

Las siete pasadas corrieron al mismo tiempo, a pedido del autor. Ninguna vio los hallazgos de otra y ningún documento se editó entre ellas. La etapa 8 recibió el consolidado de la ronda 1 para comprobar las correcciones. Fueron trece corridas de revisor en Claude Sonnet: todas terminaron y ninguna se reintentó. Cada informe de etapa lista los archivos que leyeron sus revisores.

| Pasada | Revisor | Estado | Límites de contexto |
|---|---|---|---|
| Etapa 5 | `egm-zoom-out` | completed | Leyó el roadmap completo, el estándar y los 8 archivos de contexto. Hizo búsquedas en el código. Recibió una ruta de persona que no existe, pero leyó la persona real. |
| Etapa 5 | `egm-inventive-catalyst` | completed | Leyó el roadmap y los 8 archivos de contexto. El código solo lo consultó por búsqueda. |
| Etapa 6 | `egm-comprehension` | completed | Leyó solo el roadmap, sin contexto, como pide la etapa. |
| Etapa 7 | `egm-design` | completed | Leyó el roadmap completo (el rango pedido era 1-318), los 8 archivos de contexto y el estándar. Hizo búsquedas en el código. |
| Etapa 7 | `egm-structural` | completed | Igual que `egm-design`. |
| Etapa 7 | `egm-style` | completed | Igual, con el estándar de estilo. |
| Etapa 8 | `egm-zoom-out` | completed | Leyó el roadmap, el consolidado de la ronda 1, `proposal.md`, `design.md`, `tasks.md`, `config.yaml` y `ARCHITECTURE.md`. No consta que leyera `auditoria.md`, `README.md` ni el `ROADMAP.md` anterior. |
| Etapa 9 | `egm-implementation-readiness` | completed | Leyó el roadmap completo, los 8 archivos de contexto y `stock-policy.ts`. |
| Etapa 9 | `egm-codebase-details` | completed | Leyó el roadmap y el contexto. De `seed-catalog.ts` leyó solo las primeras 60 líneas. En `AGENTS.md` solo contó las menciones de «next». |
| Etapa 9 | `egm-style` | completed | Leyó el roadmap y los 8 archivos de contexto. |
| Extra (código) | `egm-codebase-details` | completed | Del `ROADMAP.md` anterior y del `Dockerfile` leyó solo las primeras 12 líneas. Dejó 3 afirmaciones sin comprobar: `gh-pages`, `openspec/specs` y la numeración de las rebanadas. |
| Extra (tasks) | `egm-implementation-readiness` | completed | No ejecutó comandos, solo leyó. No leyó `review/ronda-1/`, `stock-movements-events/`, `customer-accounts/` ni los archivos de la skill. |
| Extra (tasks) | `egm-codebase-details` | completed | Igual que el anterior. No pudo correr el CLI de OpenSpec. |

**Totales que no coinciden con los encabezados.** La matriz de la sección 7 cuenta por encabezados.
- Etapa 7: el informe dice 12 Nit y los encabezados son 11. El último es una lista de afirmaciones verificadas, sin cambio pedido.
- Etapa 8: el resumen del revisor decía «2 Majors nuevos» y los encabezados son 6. El propio informe lo corrigió.
- Etapa 9: sus 12 Nit incluyen el 25, que no pide ningún cambio.

**Números de línea.** Se citan según el borrador de 483 líneas. La etapa 7 dice 484. El recorte 4 está en la línea 53: la etapa 7 lo cita como 54 y la etapa 8 (N11) como 52. Aquí está corregido.

## 3. Estado de los ítems de la ronda 1

La base es la tabla de la etapa 8. Donde otro informe de esta ronda la contradice, el estado se corrige y se cita el informe.

| Ítem | Etapa 8 | Estado final | Motivo de la corrección |
|---|---|---|---|
| B1 Alcance y fin de semana | Resuelto | **En parte** | Quedaron claros el fin de semana, la demo mínima, el orden de recorte y el riesgo de plazo. Pero E5-1 y E7-15 muestran que ningún recorte toca el núcleo del bloque 2, que es el más cargado (M3). |
| B2 Código del carrito | Resuelto | Resuelto | Tiene definición, dueño y bloque. Los huecos nuevos (en qué momento se consume, abuso del endpoint) son M12. |
| B3 Seguridad y privacidad | En parte | En parte | E7-13 lo confirma: las reglas están en el texto, pero ninguna puerta las mide (M13). |
| M1 Reserva | Resuelto | **En parte** | Ya tiene duración y regla de pago tardío. Pero el mecanismo que propone choca con las migraciones y el periodo del barrido no está fijado (E7-2, E9-4, E9-7; M1). |
| M2 Validador | Resuelto | **En parte** | La regla está escrita, pero el mecanismo se difiere sin plazo antes del bloque 2 (E5-10, E7-6; M19 y C2). |
| M3 Evaluación | Resuelto | **En parte** | Tiene pauta y conjunto retenido. Pero la muestra es pequeña, se mide con los mismos casos sembrados y la puerta del bloque 4 contradice la regla de cierre (E7-7, E9-11, E8-N7, E9-3; M6 y M20). |
| M4 Puertas sin infraestructura | Resuelto | **En parte** | La puerta del bloque 3 pide Lighthouse sin perfil ni herramienta en el repositorio (E9-2; M8). El piloto exige HTTPS (E8-N1; M22). |
| M5 Dependencias entre bloques | Resuelto | **En parte** | El bloque 3 depende del simulador del bloque 2 y no lo declara (E8-N3, E9-1, E7-21; M7). |
| M6 Producción el último día | Resuelto | Resuelto | |
| M7 Frentes de crecimiento | No resuelto del todo | **En parte** | El alcance ya se recortó. Queda la contradicción entre la línea 235 y las líneas 282 y 469 (M21). |
| M8 Un solo dueño por entregable | En parte | En parte | M21. |
| M9 Bento y masonry | Resuelto | Resuelto | Ningún hallazgo de esta ronda pide quitarlos. |
| M10 Imagen de entrada | Resuelto | Resuelto | El efecto del adjunto sobre la reserva es un ítem nuevo (M11). |
| M11 Webhook y bucle | Resuelto | **En parte** | El duplicado de entrada está resuelto. El de salida y la concurrencia por chat no (E5-11, E7-9; M18). |
| M12 Caso sin tomar | Resuelto | **En parte** | El aviso no llega a una pestaña en segundo plano ni a un celular bloqueado, y no hay plan fuera de horario (E5-8, E7-11; M16). |
| M13 Dos adaptadores para todo | Resuelto | Resuelto | La regla quedó bien escrita. Construir el adaptador de Meta antes de decidir entre A y B es un ítem nuevo (M17). |
| M14 Interruptor y tope de gasto | Resuelto | **En parte** | Están en el texto, pero ninguna puerta los mide. Lo dice la propia etapa 8 (M13). |
| M15 Medición del piloto | En parte | En parte | M22. |
| M16 Riesgos de Meta y cifras | Resuelto | Resuelto | Quedan detalles de las cifras (N8). La tarifa de Meta no figura como pedido externo (M23). |
| M17 Alternativas y coexistencia | Resuelto | **En parte** | Faltan las alternativas de la reserva y del validador, y algunos motivos no tienen cifra (E7-1; N10 y M1). |
| M18 «Día N» | Resuelto | Resuelto | |

Total: 7 resueltos, 14 en parte, ninguno sin resolver. La etapa 8 contaba 17 resueltos, 3 en parte y 1 sin resolver.

## 4. Ítems consolidados

**Criterio de severidad.** Es el mismo de la ronda 1:
- **Blocker:** deja sin definir qué se muestra el domingo 6 o vuelve inutilizable el documento.
- **Major:** hay que cambiarlo antes del bloque al que afecta.
- **Nit:** redacción o forma.

**Criterio para los mecanismos.** Se mantiene la resolución de la ronda 1 (R1/C1): el «cómo» es de cada change. Para cada mecanismo, el roadmap hace tres cosas:
1. Corrige o quita la afirmación equivocada.
2. Nombra la decisión como primer punto del design del change que corresponde.
3. Añade la línea de puerta que lo mide.

### Roadmap — Blocker

Ninguno. La etapa 9 dio cuatro Blockers (E9-1 a E9-4) y la etapa 6 uno (E6-1). Todos bajan a Major. El motivo está en cada ítem.

### Roadmap — Major

#### M1. La reserva prescribe un mecanismo que la base de datos no admite, y no dice qué recibe quien llama
- **Archivo:** `roadmap-draft.md`, «Reservas» (línea 94), bloque 1 (líneas 347 y 355-358) y «Reglas transversales» (línea 177).
- **Qué está mal:**
  - La línea 94 dice que reservar, liberar y vencer son «comandos nuevos sobre la cola de stock». La base hoy no lo admite:
    - `CK_stock_commands_type` y `CK_stock_movements_type` solo aceptan `RECEIVE`, `WITHDRAW` y `ADJUST` (migraciones `1794400000003`, línea 26, y `1794400000004`, línea 34).
    - `stock_movements` exige `delta <> 0`, y una reserva no cambia `on_hand`.
    - `COMMAND_TYPES` y `StockPolicy.decide` solo conocen esos tres tipos.
  - La cola responde 202 y se sondea cada 200 ms. Un comando en espera de reintento bloquea a los siguientes de su variante (`ARCHITECTURE.md`, línea 162). En cambio, la herramienta «apartar par» y la tienda necesitan saber en la misma petición si la reserva se aceptó o se rechazó.
  - Un contador `reserved` no dice de quién es cada reserva ni cuándo vence. Hace falta una fila por reserva con su vencimiento. La línea 177 lo insinúa sin decirlo.
  - Faltan además:
    - el periodo del barrido: con 60 s o más, la puerta de la línea 356 no se cumple por construcción;
    - que el barrido corra en las pruebas: el de imágenes se salta con `NODE_ENV=test`;
    - qué pasa con un carrito de varias variantes si se rechaza una;
    - que el límite de 2 reservas por teléfono aguante peticiones simultáneas: la cola serializa por variante, no por teléfono.
  - «El módulo de imágenes ya tiene un barrido de ese tipo» induce a error: ese barrido es un `setInterval` diario. El precedente útil es `StockCommandProcessor`.
- **Cambio:**
  1. Reescribir la línea 94: «Cada reserva se guarda con su vencimiento según el reloj del servidor. La primera decisión del design de `orders-reservations` es si se implementa como comando de la cola o como escritura transaccional síncrona. Las restricciones actuales de `stock_commands` y `stock_movements` no admiten reservar sin cambiarlas. El barrido sigue el patrón de `StockCommandProcessor`».
  2. Añadir a «Antes de empezar» del bloque 1: «design de `orders-reservations` con el mecanismo de reserva, la respuesta que recibe quien llama y el periodo del barrido».
  3. Añadir a la puerta tres comprobaciones:
     - la tercera reserva simultánea de un mismo teléfono se rechaza;
     - un carrito de varias variantes se aparta entero o no se aparta;
     - la prueba de 60 s corre con el barrido activo o con un reloj controlado.
  4. Añadir en «Alternativas descartadas» la fila contador frente a fila con vencimiento, y cola frente a transacción.
- **Quién lo planteó:** etapa 5 (`egm-inventive-catalyst` y `egm-zoom-out`, E5-3 y E5-16); etapa 6 (E6-12); etapa 7 (`egm-design`, E7-2 y E7-3); etapa 8 (E8-N8); etapa 9 (`egm-implementation-readiness` y `egm-codebase-details`, E9-4 y E9-7); pasada de código (CC-4a).
- **Severidad:** la etapa 9 dio Blocker, las etapas 5 y 7 Major y la etapa 8 Nit. Queda Major:
  - «0 pares vendidos dos veces» no corre riesgo: lo protegen `CK_stock_levels_reserved_le_on_hand` y la serialización por variante.
  - La demo puede apartar aunque la herramienta tenga que esperar el estado final.
  - Lo que está mal es una afirmación que orienta el bloque 1, que es el siguiente. Por eso encabeza la lista.

#### M2. No se dice con qué modelo responde el agente en la reunión, y «sin ningún servicio de pago» lo contradice
- **Archivo:** `roadmap-draft.md`, líneas 24, 31, 41, 187, 245, 364, 382-383, 443 y 475.
- **Qué está mal:**
  - La línea 24 y la puerta del bloque 5 (443) prohíben todo servicio de pago.
  - El adaptador local del modelo es guionado (187), pero el guion (31) y la demo mínima (41) presentan un agente que responde con datos reales.
  - El bloque 2 pide «cuenta de DeepSeek con saldo» (364), y la línea 475 dice que sin ella solo hay modelo guionado.
  - Las puertas de 20 de 20 llamadas válidas y de 10 s en el percentil 95 (382-383) no dicen con qué modelo se miden, cuántas corridas hacen ni cuántas fallas toleran.
  - La línea 245 dice «se cambia el adaptador» sin nombrar una alternativa.
- **Cambio:** decidir y escribir una de dos opciones.
  - (a) «DeepSeek es el único servicio de pago permitido en el ensayo y en la reunión».
  - (b) «La reunión usa el modelo guionado y el agente real se muestra con el resultado de la evaluación».

  Después, ajustar las líneas 24, 443 y 364. En las líneas 382-383, escribir «medido con DeepSeek, N corridas, 0 fallas toleradas», o decir que esas puertas quedan sin medir si no hay cuenta.
- **Quién lo planteó:** etapa 6 (E6-4); etapa 7 (`egm-design`, E7-8); etapa 8 (E8-N2); etapa 9 (`egm-implementation-readiness` y `egm-style`, E9-9; `egm-style`, parte de E9-21). Todos lo calificaron Major.

#### M3. Ningún recorte toca el núcleo del bloque 2, y no hay qué decir a los socios si el bloque 1 o el 2 no cierra
- **Archivo:** `roadmap-draft.md`, «Orden de recorte» (líneas 46-55), «Riesgos» (línea 265) y bloque 2 (líneas 362-387).
- **Qué está mal:** quedan cinco días y seis changes. La demo mínima ya contiene reservas, código, canal, agente con herramientas, validador y tablero. Los recortes solo sueltan piezas pequeñas. No se puede recortar ninguna de estas piezas, aunque la reunión no las necesita todas:
  - el validador completo;
  - el tope de gasto;
  - el límite diario de mensajes;
  - la pausa por chat;
  - el arnés de 20 casos.
- **Cambio:**
  1. Añadir al orden de recorte, después del punto 6, los recortes del bloque 2 que pasan al piloto: arnés completo, tope de gasto con alerta, límite diario por chat y pausa por chat. Para la reunión quedan el interruptor global, el tope de pasos y el validador.
  2. Añadir la fila de riesgo «el bloque 1 o el 2 no cierra antes del domingo», con lo que se presenta en ese caso.
  3. No se piden fechas ni horas por bloque: el autor ya decidió trabajar sin ellas.
- **Quién lo planteó:** etapa 5 (`egm-zoom-out`, E5-1); etapa 7 (`egm-design`, E7-15). Los dos lo calificaron Major.

#### M4. La cola de aprobación del modo copiloto se puede recortar, pero el piloto corre en copiloto
- **Archivo:** `roadmap-draft.md`, línea 53 (recorte 4), líneas 130, 249 y 416, y «Piloto» (líneas 448-462).
- **Qué está mal:** si se suelta la cola, el piloto no tiene dónde aprobar borradores ni con qué medir los «aprobados sin editar» (línea 462). Ningún bloque la recupera después.
- **Cambio:**
  - Añadir al recorte 4: «Si se recorta, es la primera tarea del piloto, y el piloto no empieza sin ella».
  - En el bloque 4 (línea 416), marcarla como recortable y remitir al orden de recorte.
- **Quién lo planteó:** etapa 5 (`egm-zoom-out` como Major y `egm-inventive-catalyst` como Nit, E5-4); etapa 6 (E6-7); etapa 7 (`egm-structural`, E7-17); etapa 8 (E8-N11, Nit); etapa 9 (`egm-style`, parte de E9-13).
- **Severidad:** Major, la más alta que recibió, porque el piloto se queda sin su instrumento de medida.

#### M5. El orden de recorte y las listas de los bloques no coinciden
- **Archivo:** `roadmap-draft.md`, líneas 35-55, 398, 416-418 y 433.
- **Qué está mal:**
  - El bloque 5 empieza con «bloques 1 a 4 cerrados, o recortados según el orden de recorte» (433). Pero la demo mínima exige el tablero del bloque 4, que no se recorta.
  - La línea 418 junta como recortables los puntos 2 y 3 del orden.
  - La línea 416 no marca la cola de aprobación (punto 4) como recortable.
  - El bloque 5 no dice qué hace si se recortó algo.
- **Cambio:**
  - Reescribir la línea 433: «bloques 1 a 4 cerrados; solo se recortan los ítems del Orden de recorte».
  - En los bloques, sustituir las listas de recortables por «recortables: puntos N del Orden de recorte».
- **Quién lo planteó:** etapa 9 (`egm-style`, E9-13); etapa 8 (nota en el estado de B1).

#### M6. La puerta del bloque 4 contradice la regla de cierre de los bloques
- **Archivo:** `roadmap-draft.md`, líneas 21, 420, 429 y 433.
- **Qué está mal:**
  - Un bloque se cierra cuando pasa su puerta (línea 21). Pero la última línea de la puerta del bloque 4 dice «bloquea el modo autónomo, no la demo» (429).
  - Por eso no queda claro si el bloque 4 está cerrado cuando la evaluación falla, y el bloque 5 exige que lo esté.
  - La línea 420 permite medir con casos sembrados; la 429 habla de «chats retenidos».
- **Cambio:** sacar la evaluación de la puerta del bloque 4 y ponerla en la puerta para lanzar del piloto, como condición del modo autónomo. Decir qué se mide si no hay chats reales.
- **Quién lo planteó:** etapa 9 (`egm-implementation-readiness` y `egm-style`, E9-3).
- **Severidad:** la etapa 9 dio Blocker. Queda Major porque el texto ya dice qué se quiso decir («no la demo»): es una contradicción que se corrige con una frase.

#### M7. El bloque 3 depende del simulador del bloque 2 y no lo declara
- **Archivo:** `roadmap-draft.md`, líneas 86, 179, 368-369, 391, 396 y 402.
- **Qué está mal:**
  - La puerta del bloque 3 mide el flujo «carrito, código y mensaje», y en la demo el botón abre el simulador.
  - El simulador lo construye el bloque 2, pero el bloque 3 solo pide el bloque 1 cerrado. Hoy `apps/admin` no tiene ninguna pantalla de chat.
  - El bloque 2 lleva interfaz de panel (simulador e interruptor) y no la marca como trabajo de interfaz con `ux-plan-review`.
- **Cambio:**
  - En «Antes de empezar» del bloque 3, añadir «el simulador del bloque 2». Otra opción es medir el bloque 3 con `wa.me` y probar el simulador en el bloque 5.
  - En el bloque 2, escribir «incluye pantallas de panel (simulador e interruptor); aplica la regla de interfaz».
- **Quién lo planteó:** etapa 7 (`egm-structural`, E7-21); etapa 8 (E8-N3); etapa 9 (`egm-implementation-readiness` y `egm-codebase-details`, E9-1).
- **Severidad:** la etapa 9 dio Blocker. Queda Major porque se corrige con una línea y la demo sigue siendo posible: con un solo desarrollador, «en paralelo» quiere decir intercalado.

#### M8. La puerta del bloque 3 no dice con qué perfil ni con qué datos se mide Lighthouse
- **Archivo:** `roadmap-draft.md`, líneas 391 y 403-404.
- **Qué está mal:**
  - Ningún `package.json` tiene Lighthouse ni `lhci`.
  - Faltan el dispositivo, el número de corridas, si cuenta la mediana o el peor caso, las páginas medidas y la línea base actual.
  - `db:seed:catalog` no siembra fotos, y el LCP depende de ellas.
  - «Rendimiento 90» puede leerse sin «o más».
- **Cambio:**
  - Añadir a «Antes de empezar» del bloque 3: «medición elegida (Lighthouse de Chrome o `npx lighthouse`), perfil móvil declarado, páginas medidas, catálogo con `db:seed:photos` y línea base de la tienda actual».
  - Escribir «90 o más» en cada umbral.
- **Quién lo planteó:** etapa 9 (`egm-implementation-readiness`, `egm-codebase-details` y `egm-style`, E9-2).
- **Severidad:** la etapa 9 dio Blocker. Queda Major porque Lighthouse viene en Chrome y corre con `npx` sin instalar nada en el repositorio. Lo que falta es el perfil y la línea base. Además, la parte visual del bloque 3 es lo primero que se recorta.

#### M9. No está escrito cómo paga la clienta ni qué relación hay entre reserva, pedido y entrega
- **Archivo:** `roadmap-draft.md`, «Cómo compra una clienta» (líneas 66-76) y líneas 93, 95, 112, 123 y 126.
- **Qué está mal:**
  - Entre «aparta el par» y «confirma el pago» falta cómo y dónde paga la clienta, y que envía el comprobante por el chat.
  - No se dice dónde queda la modalidad de entrega que pregunta el agente.
  - El paso 5 dice que el pedido «queda registrado» al confirmar el pago, pero el pedido ya existe como «apartado» (95).
  - No se dice si una reserva es un par o el carrito entero, así que «2 reservas activas» (93) admite dos lecturas.
  - No se dice quién cancela: la línea 126 asigna confirmar, no cancelar.
  - Despacho ve los pedidos confirmados, pero el estado «preparado» no existe hasta el piloto.
- **Cambio:**
  1. Añadir al paso 4 o al 5: «la clienta paga fuera del sistema (por ejemplo, transferencia o QR) y envía el comprobante por el chat».
  2. Escribir «el pedido nace como apartado cuando el agente aparta», «una reserva es una línea del pedido (un par)» o lo que se decida, y «la modalidad de entrega se guarda en el pedido».
  3. Añadir «cancelar» a la propuesta de permisos de la línea 126.
  4. Usar valores provisionales y llevar P1 y P8 a «Abiertas».
- **Quién lo planteó:** etapa 6 (E6-1, E6-2, E6-3 y E6-14).
- **Severidad:** la etapa 6 dio Blocker a E6-1. Queda Major porque el pago manual ya está dicho (línea 60) y la pasarela de pago está fuera de alcance (280). Falta un párrafo, no una decisión del sistema. Además, el revisor de la etapa 6 no tenía contexto.

#### M10. Las transiciones del pedido, la idempotencia y las reglas de reserva no tienen puerta ni bloque
- **Archivo:** `roadmap-draft.md`, líneas 89-95, 122-123, 348-360 y 412-418.
- **Qué está mal:**
  - El pedido tiene cuatro estados, pero no se escriben sus transiciones; por ejemplo, de vencido a apartado tras un pago tardío.
  - No se dice cómo se evita que dos personas confirmen el mismo pago, ni si confirmar y cancelar son idempotentes.
  - Ninguna puerta mide el congelamiento, el pago sobre una reserva vencida ni el paso de apartado a pago confirmado con su efecto en `reserved`.
  - «Se cambia desde el panel» (89) no tiene pantalla en ningún bloque.
  - Las columnas del tablero se solapan («persona atendiendo» frente a «apartado en espera de pago»), y no se dice si un pago tardío reabre una conversación cerrada.
- **Cambio:**
  1. Añadir al bloque 1 «tabla de transiciones del pedido en el design».
  2. Añadir a la puerta del bloque 1:
     - «confirmar dos veces el mismo pedido deja un solo pago confirmado»;
     - «un pago sobre una reserva vencida vuelve a apartar si el par está libre, y si no abre un caso»;
     - «confirmar el pago libera `reserved` y descuenta `on_hand` una sola vez».
  3. Si el congelamiento depende de tomar el caso, medirlo en el bloque 4.
  4. Cambiar «se cambia desde el panel» por «se cambia por configuración», o asignar la pantalla a un bloque.
  5. Decir qué columna gana cuando aplican dos.
- **Quién lo planteó:** etapa 6 (E6-9); etapa 7 (`egm-design`, E7-5); etapa 8 (E8-N4, la parte de reservas); etapa 9 (`egm-implementation-readiness`, E9-6).

#### M11. Cualquier adjunto congela la reserva, y eso anula el límite de 2 reservas
- **Archivo:** `roadmap-draft.md`, líneas 91, 104 y 276.
- **Qué está mal:**
  - El vencimiento se congela hasta 24 h «cuando llega un comprobante», pero el sistema solo detecta adjuntos (104). Cualquier foto retiene hasta 2 pares por teléfono durante 24 h.
  - No se dice qué pasa al cumplirse el tope de 24 h, ni con un adjunto en un chat sin reserva.
- **Cambio:** que congele solo una persona, al tomar el caso o al marcar «comprobante recibido». El adjunto da una prórroga corta con aviso. Escribir qué pasa al cumplirse el tope. La regla final la deciden los socios (P2).
- **Quién lo planteó:** etapa 5 (`egm-inventive-catalyst`, E5-7); etapa 6 (E6-13 como Nit, y parte de E6-12); etapa 7 (`egm-design`, E7-4).
- **Severidad:** Major. La etapa 6 dio Nit porque solo vio la ambigüedad, no el abuso.

#### M12. Código del carrito: no se dice cuándo se consume, y el endpoint no tiene límites
- **Archivo:** `roadmap-draft.md`, «Código del carrito» (líneas 78-86) y líneas 349, 357 y 371.
- **Qué está mal:**
  - «Un solo uso» no dice si el código se consume al leerlo o al apartar. Si se consume al leerlo, un reintento del bucle o una segunda lectura en el mismo chat lo pierden.
  - El endpoint es público, escribe en la base y no tiene sesión. Faltan límite de emisión, tamaño máximo del carrito, alfabeto y longitud del código, y purga de los carritos vencidos.
  - El código no se liga al teléfono que lo usa.
  - La etapa 5 pregunta, además, qué resuelve el código que no resuelva un mensaje prellenado con SKU y cantidades (ver C4).
- **Cambio:**
  - Escribir «el código se consume al apartar; leerlo varias veces en la misma conversación no lo consume».
  - Añadir al bloque 1 «límite de emisión por IP, tamaño máximo del carrito, código no adivinable y purga de vencidos», con su línea en la puerta.
- **Quién lo planteó:** etapa 5 (`egm-zoom-out`, E5-5); etapa 7 (`egm-design`, parte de E7-13); etapa 8 (E8-N5); etapa 9 (`egm-implementation-readiness`, E9-5 como Major y E9-17 como Nit).
- **Severidad:** Major, porque el momento de consumo cambia el contrato de la herramienta que usa el agente en el guion.

#### M13. Las reglas de seguridad y del agente están en el texto, pero ningún bloque las construye ni las mide
- **Archivo:** `roadmap-draft.md`, «Reglas del agente» y «Seguridad y datos» (líneas 102-118), bloque 2 (líneas 368-385) y línea 275.
- **Qué está mal:**
  - El bloque 2 no lista ni mide estas reglas:
    - ocultar al modelo el teléfono y el nombre;
    - el límite de 40 mensajes por chat;
    - el tope de US$10 con alerta;
    - el aviso «soy un asistente automático»;
    - la respuesta fija al derivar;
    - la derivación de adjuntos, que se mide en el bloque 4 pero se construye en el 2.
  - No dice que el servidor inyecta el teléfono y el chat en «apartar par», sin que el modelo los elija.
  - Con el tope global, un atacante con muchos teléfonos puede dejar sin agente a todos. Falta un límite global antes de llamar al modelo.
  - La línea 275 no dice que DeepSeek es un tercero fuera del país.
  - No hay retención ni borrado, ni se dice quién anonimiza.
- **Cambio:**
  1. Añadir estas reglas a «Se construye» del bloque 2, cada una con su línea de puerta. Por ejemplo:
     - «el modelo no recibe teléfono ni nombre en ninguna llamada registrada»;
     - «el mensaje 41 del día en un chat va a una persona»;
     - «al cortar el tope, todos los chats pasan a personas».
  2. Escribir que el servidor inyecta el teléfono y añadir un límite global.
  3. Llevar la retención a «Abiertas» (P7).
- **Quién lo planteó:** etapa 7 (`egm-design`, E7-13 salvo la parte del código); etapa 8 (estado de B3 y M14, y la parte del agente de E8-N4).

#### M14. No está definido dónde se guardan los comprobantes ni quién los ve
- **Archivo:** `roadmap-draft.md`, líneas 104, 126 y 427.
- **Qué está mal:**
  - Meta entrega los adjuntos con vigencia limitada, así que hay que descargarlos y guardarlos.
  - El módulo de medios es del catálogo público y su controlador exige el rol Gerente (`media-admin.controller.ts`, líneas 44-45). Atención, que confirma pagos, no podría ver un comprobante.
  - Son datos sensibles sin retención definida.
- **Cambio:** añadir una línea en el bloque 4 o en `whatsapp-channel`: «los adjuntos se guardan en almacenamiento privado, los ven quienes confirman pagos y se borran a los N días».
- **Quién lo planteó:** etapa 7 (`egm-design`, E7-12).

#### M15. No se dice cómo escribe una persona a la clienta ni cómo se detecta que escribió
- **Archivo:** `roadmap-draft.md`, líneas 32, 106, 196-208, 384 y 412-418.
- **Qué está mal:**
  - En la opción B no hay app y el panel no tiene dónde escribir: los chats «se leen en el panel» (202) y el bloque 4 no incluye responder.
  - En la opción A, detectar el mensaje de una persona exige ecos del proveedor, que no se mencionan ni están confirmados.
  - La puerta del bloque 2 («un mensaje humano pausa al agente en 5 s») no tiene forma de escribir como persona.
  - No se dice cómo se reanuda el agente.
  - La ventana de 24 h no está diseñada para los avisos del sistema («tu reserva venció», «pago confirmado») ni encaja con el congelamiento de 24 h.
- **Cambio:**
  1. En el bloque 2: «el simulador permite escribir como persona».
  2. En el bloque 4: «caja de respuesta en el panel», obligatoria para la opción B.
  3. Definir un único evento «mensaje humano saliente» con dos fuentes (panel y ecos de la app) y escribir cómo se reanuda el agente.
  4. Añadir una línea sobre plantillas para los avisos fuera de la ventana.
  5. En la tabla A/B (línea 202): «nada; los chats del agente se leen y responden en el panel».
- **Quién lo planteó:** etapa 5 (`egm-inventive-catalyst`, E5-9); etapa 6 (E6-8 y E6-15); etapa 7 (`egm-design`, E7-10, con la parte de los ecos en confianza baja); etapa 8 (E8-N6); etapa 9 (`egm-implementation-readiness` y `egm-codebase-details`, E9-10).

#### M16. El aviso de casos sin tomar depende de una pestaña abierta, y no hay plan fuera de horario
- **Archivo:** `roadmap-draft.md`, líneas 105, 125, 190, 231 y 426.
- **Qué está mal:**
  - El aviso sonoro no suena con la pestaña en segundo plano ni con el celular bloqueado, y el equipo usa el panel en el celular.
  - La respuesta fija promete atención «en unos minutos» sin plan para cuando no hay nadie: fuera de horario, durante el Live o con el tope o el modelo caídos.
  - No se dice si «aparece en 5 s» funciona por sondeo o en tiempo real.
- **Cambio:**
  - Para la reunión basta el aviso con la pestaña abierta.
  - Antes del piloto, escribir el horario, el mensaje fuera de horario y un canal de aviso que no dependa de la pestaña (opciones en P3).
  - Si se elige Web Push, anotar que es un tercer puerto (la línea 190 dice dos).
- **Quién lo planteó:** etapa 5 (`egm-inventive-catalyst`, E5-8, Major; `egm-zoom-out`, E5-13, Nit en sentido contrario); etapa 7 (`egm-design`, E7-11, con el comportamiento del navegador en confianza baja).
- **Severidad:** Major para el piloto. La contradicción con E5-13 se resuelve por momento (C3).

#### M17. El adaptador real de Meta se construye antes de decidir entre A y B, y sin prueba de contrato
- **Archivo:** `roadmap-draft.md`, líneas 54, 176, 186, 255, 368, 380 y 387.
- **Qué está mal:**
  - El bloque 2 construye «Cloud API de Meta», pero la conexión se decide en la reunión, y la opción A puede usar un proveedor con otra API.
  - La regla de la línea 176 exige la misma prueba de contrato contra los dos adaptadores. Pero la puerta (380) la corre solo con el simulador, y la prueba con Meta es opcional (387) y además recortable (54). El adaptador se entrega sin verificar.
  - La misma línea 176 dice que no se crea un puerto para un proveedor que todavía no se integra.
- **Cambio:**
  - Sacar el adaptador real del bloque 2 y hacerlo la primera tarea del piloto, después de elegir entre A y B. El bloque 2 queda con el puerto y el simulador.
  - Si se conserva, entregarlo con la prueba de firma e idempotencia contra un emisor local, y escribir en la línea 176 «contra el adaptador real cuando exista el número».
- **Quién lo planteó:** etapa 5 (`egm-zoom-out`, E5-2); etapa 6 (E6-10); etapa 7 (`egm-structural`, E7-19 y E7-20); etapa 9 (`egm-implementation-readiness`, E9-8).

#### M18. Una respuesta puede salir dos veces, y dos ejecuciones del agente pueden atender el mismo chat a la vez
- **Archivo:** `roadmap-draft.md`, líneas 106, 117, 379 y 384.
- **Qué está mal:**
  - La clave por mensaje evita procesar dos veces el mismo mensaje entrante.
  - No evita reenviar la respuesta si el proceso cae entre enviarla y marcarla como enviada. Meta no ofrece idempotencia al enviar.
  - Tampoco evita dos ejecuciones simultáneas del agente sobre el mismo chat.
  - La pausa no se comprueba justo antes de enviar.
- **Cambio:**
  - Añadir una línea al bloque 2: «el procesamiento se serializa por conversación; el mensaje saliente se guarda como pendiente antes de enviarse y, ante un fallo ambiguo, pasa a una persona; la pausa se comprueba antes de enviar».
  - Añadir a la puerta un caso con una falla inyectada entre enviar y marcar.
  - El mecanismo va al design de `whatsapp-channel`, apoyado en el outbox que ya existe.
- **Quién lo planteó:** etapa 5 (`egm-inventive-catalyst`, E5-11); etapa 7 (`egm-design`, E7-9).

#### M19. El validador depende de detectar cifras en texto libre, y su mecanismo no tiene plazo
- **Archivo:** `roadmap-draft.md`, líneas 102, 229, 364 y 381.
- **Qué está mal:** detectar «ciento veinte», «Bs 120», «la 38» o «te queda uno» es un problema abierto. La puerta de 20 de 20 casos sembrados solo mide lo que imaginó quien construyó el validador.
- **Cambio:**
  - Añadir a «Antes de empezar» del bloque 2: «design de `sales-agent` con el mecanismo del validador».
  - Anotar la opción de marcadores estructurados que resuelve el servidor.
  - Añadir a la puerta un conjunto de casos que el constructor no haya escrito.
- **Quién lo planteó:** etapa 5 (`egm-inventive-catalyst`, E5-10); etapa 7 (`egm-design`, E7-6). La etapa 8 consideró aceptable diferirlo (C2).

#### M20. La evaluación usa una muestra pequeña, los mismos casos con que se construyó y el mismo calificador
- **Archivo:** `roadmap-draft.md`, líneas 232, 237, 420, 429 y 460-462.
- **Qué está mal:**
  - Con 20 chats, un tercio para ajustar deja unos 13 casos. «90 %» tolera un solo error y «0 inventados» casi no demuestra nada.
  - Si no llegan chats, se mide con los mismos 20 casos sembrados que sirvieron para construir el validador.
  - Califica el desarrollador, que además es socio. La muestra de 10 que revisa otra persona no figura en la puerta.
  - Las líneas 232 y 462 usan el mismo 90 % para métricas distintas.
- **Cambio:**
  - Escribir que, con menos de 30 casos, la cifra es indicativa y no una garantía, y decirlo en la reunión.
  - Poner en la puerta la muestra de 10 revisada por otra persona.
  - Aclarar en la línea 462 que mide otra cosa.
- **Quién lo planteó:** etapa 6 (E6-16, Nit); etapa 7 (`egm-design` y `egm-style`, E7-7); etapa 8 (E8-N7, Nit); etapa 9 (`egm-implementation-readiness` y `egm-style`, E9-11).
- **Severidad:** Major, porque de esta evaluación depende el modo del lanzamiento.

#### M21. Varios frentes tienen dos dueños, o ninguno
- **Archivo:** `roadmap-draft.md`, tabla de frentes (líneas 225-235) y líneas 22, 282, 350, 397, 408, 431-444, 455 y 469.
- **Qué está mal:**
  - `growth-seo-analytics` figura en «Piloto» (235), pero las líneas 282 y 469 lo dejan sin fecha.
  - El `ref` se construye en el bloque 1 y se mide en el piloto, bajo otro change.
  - La evaluación del agente se asigna a `sales-agent` en el bloque 4, que pertenece a `admin-orders-crm`.
  - Las etiquetas para compartir:
    - el bloque 3 las construye sin nombrar ninguna página nueva;
    - la tabla las asigna a `growth-seo-analytics`;
    - la vista previa del piloto (455) no tiene dueño.
  - El bloque 5 dice «sin change» (233), en contra de la línea 22. El arranque con adaptadores elegidos por configuración y los datos de la demo no tienen dueño.
- **Cambio:**
  1. Medir el `ref` en la puerta del bloque 1.
  2. Asignar la evaluación a un solo change.
  3. Quitar la fila de `growth-seo-analytics` de la tabla o marcarla «después del lanzamiento».
  4. Nombrar la página nueva o quitar «etiquetas para compartir en las páginas nuevas».
  5. Asignar el arranque local a `whatsapp-channel` o a `sales-agent`, y los datos de la demo a quien corresponda. Escribir en la línea 22 que el bloque 5 es la excepción.
- **Quién lo planteó:** etapa 6 (E6-5); etapa 7 (`egm-structural`, E7-16 y E7-18); etapa 8 (estado de M7 y M8); etapa 9 (`egm-implementation-readiness` y `egm-codebase-details`, E9-12; `egm-codebase-details`, E9-23 como Nit).

#### M22. El piloto se define de dos formas, y su puerta no se puede cumplir como está descrita
- **Archivo:** `roadmap-draft.md`, líneas 269, 387, 448-462 y 481-483.
- **Qué está mal:**
  - El texto se contradice sobre cuándo empieza el piloto. La línea 450 dice que con el número real conectado. Las líneas 269 y 483 dicen que con el simulador. La línea 481 dice «no hay piloto».
  - Con el simulador no hay clientas reales, así que «30 conversaciones y 5 pedidos» no se cumple.
  - Un número real, incluso el de prueba, exige un servidor con HTTPS, y la producción se monta dentro del piloto.
  - «Se extiende» no tiene tope ni dice quién decide.
  - «0 pares vendidos dos veces» y «0 borradores inventados» no dicen cómo se miden.
- **Cambio:**
  - Separar el piloto en dos pasos: (1) despliegue con HTTPS y número conectado; (2) siete días de medición.
  - Quitar «empieza con el simulador» de las líneas 269 y 483.
  - Llevar el tope de la extensión a «Abiertas» (P5) y escribir el denominador de cada cero.
- **Quién lo planteó:** etapa 6 (E6-6); etapa 8 (E8-N1 y estado de M15); etapa 9 (`egm-implementation-readiness` y `egm-style`, E9-18, Nit).
- **Severidad:** Major, la más alta que recibió, porque tal como está escrita la puerta para lanzar no se puede alcanzar.

#### M23. Costos, capacidad y límites de escala sin estimar
- **Archivo:** `roadmap-draft.md`, líneas 99, 114-115, 203-206, 227, 261-276 y 439, y la tabla de pedidos externos.
- **Qué está mal:**
  - El único número de carga es «50 reservas simultáneas».
  - Faltan:
    - conversaciones por día y tokens por conversación;
    - la ráfaga de un Live;
    - los límites del proveedor del modelo;
    - el tamaño de los textos que van en las instrucciones;
    - qué pasa con dos instancias del barrido, o con el webhook caído mientras Meta reintenta.
  - La hoja de costos llega en el bloque 5 y no hay umbral de rentabilidad frente a ventas de menos de 5 mil Bs.
  - La tarifa de Meta está «por confirmar» y no figura en los pedidos externos.
- **Cambio:**
  1. Añadir una fila «límites de escala» a «Riesgos».
  2. Pedir la tarifa por mensaje de Meta como pedido externo, con plazo «la reunión».
  3. Preparar la hoja de costos del paso 4 del guion con el costo mensual máximo que fijen los socios (P6).
- **Quién lo planteó:** etapa 7 (`egm-design` y `egm-structural`, E7-14).

### Roadmap — Nit

#### N1. El bloque 1 crea a la clienta «con su primer mensaje», pero el canal llega en el bloque 2
- **Archivo:** `roadmap-draft.md`, líneas 76 y 346.
- **Cambio:** escribir «en el bloque 1, el caso de uso de crear clienta, probado directamente; desde el bloque 2 lo invoca el canal». La etapa 5 sugiere además guardar solo el teléfono en el pedido y en la conversación hasta que exista la pantalla de clientes (recorte 2).
- **Quién lo planteó:** E5-12 (`egm-zoom-out`), E8-N10 y E9-16 (`egm-implementation-readiness`).

#### N2. Afirmaciones sobre el código que hay que precisar
- **Archivo:** `roadmap-draft.md`, líneas 140, 143, 171, 178, 190 y 312.
- **Qué está mal:**
  - La línea 312 dice que el hook corre `pnpm check`, y no es así. `.husky/pre-commit` corre `verify:projects`, `lint-staged` (secretos solo en lo que está en staging), `lint:all`, `test:all` y `build:all`. La línea 178 sí es correcta.
  - «Ningún comando la mueve» (140) es correcto. Pero `reserved` ya lo leen `StockPolicy`, el panel y el evento `StockApplied`.
  - «Ni despliegue» (143) ignora los tres `Dockerfile` que ya existen.
  - «No duplican reglas» (171) choca con `computeCrop` y con la paleta, que el panel copia a propósito (`ARCHITECTURE.md`, líneas 178 y 190).
  - «Eventos que la API ya publica» (190) solo cubre `stock.applied`, que no tiene suscriptores en producción.
- **Cambio:**
  - Línea 312: «el control que corre el contrato de proyectos, secretos en staging, lint, pruebas y build».
  - Línea 140: «ningún comando de la cola crea ni libera reservas».
  - Línea 143: «Dockerfiles listos; sin despliegue de producción».
  - Línea 171: añadir «salvo las copias acotadas que documenta `ARCHITECTURE.md`».
  - Línea 190: «eventos que la API publica o publicará».
- **Quién lo planteó:** pasada de código (CC-1, CC-2, CC-3 y CC-4b); etapa 7 (`egm-style` y `egm-design`, E7-25; `egm-design`, E7-26).
- **Severidad:** la pasada de código dio Major a CC-1. Baja a Nit porque ninguna decisión ni puerta depende de esa frase: la tarea 5.1 corre `pnpm check` por separado.

#### N3. El objetivo promete más de lo que el plan sostiene
- **Archivo:** `roadmap-draft.md`, líneas 11-14 y 480.
- **Cambio:**
  - «Responde en 10 s o menos» en lugar de «al instante».
  - «Sin perder contactos ni llamadas; la opción A pierde las listas de difusión».
  - En la línea 480, «la única que no depende de la respuesta del proveedor» en lugar de «la única segura».
- **Quién lo planteó:** E7-23 (`egm-style`) y E9-22 (`egm-style`).

#### N4. Términos sin definir o usados antes de definirse
- **Archivo:** `roadmap-draft.md`, glosario (líneas 302-317) y líneas 56, 62, 120, 176, 298-299 y 327.
- **Qué está mal:**
  - Se usan antes de definirse: «casos sembrados», «semilla», «bloque», «piloto», «tablero», «caso» frente a «conversación», «showroom», «bento» y «masonry».
  - No están en el glosario: «número de prueba de Meta» y «resumen del pedido».
  - «El día del pago» (176) no dice de qué pago se trata.
  - «El cliente» y «los socios» (298-299) nombran al mismo grupo.
  - «El desarrollador pasa a ser socio» (62) no tiene consecuencia en el resto del texto.
  - «13 specs» (327) no dice cuáles.
- **Cambio:**
  - Ampliar el glosario.
  - Línea 176: «hasta que los socios compren el servicio».
  - Usar «socios» en las líneas 298-299.
  - Relacionar la línea 62 con quién califica la evaluación (237).
  - Remitir las «13 specs» a `tasks.md` 2.2 y 2.3.
- **Quién lo planteó:** E6-11, E6-17 y E6-18; E7-30 (`egm-style`); E9-19 (`egm-style`).

#### N5. Estructura y formato
- **Archivo:** `roadmap-draft.md`, líneas 147-169, 196, 212-221, 241-259, 278-282 y 302-319.
- **Qué está mal:**
  - Los valores por defecto de las líneas 248-249 figuran como decisiones cerradas.
  - «Cerradas», «Abiertas» y «Coexistencia» van en negrita, no como encabezados.
  - El diagrama no tiene etiqueta de lenguaje y sus comentarios van sin acentos.
  - Hay celdas vacías en la tabla de alternativas.
  - Metas y no metas quedan separadas por unas 270 líneas.
  - El glosario va antes del plan por bloques.
- **Cambio:**
  - Crear la categoría «Adoptadas por defecto» y usar H3.
  - Usar ` ```text ` y poner los acentos.
  - Repetir la decisión en cada fila de la tabla.
  - Llevar el glosario al final.
- **Quién lo planteó:** E7-22 (`egm-style` y `egm-structural`); E7-27 y E7-28 (`egm-structural`).

#### N6. Repeticiones, historial interno y redacción de las precondiciones
- **Archivo:** `roadmap-draft.md`, líneas 3, 16, 50, 130, 135, 321, 338, 342, 364, 372, 391, 398, 410, 433, 437 y 443-444.
- **Qué está mal:**
  - «Corregida tras la revisión del plan» (3) es historial interno.
  - Se repiten frases: «lo primero que se recorta» (50, 135 y 398), «sin fecha ni hora» (21, 247 y 321) y «borradores siempre» (130 y 372).
  - La línea 338 se lee como parte de la puerta.
  - Las precondiciones usan «cerrado», «propuesto» y «cerrados, o recortados» con matices distintos, y la línea 364 junta cuatro condiciones.
  - En la puerta del bloque 5, «flujo» no está definido y falta «con Docker levantado» para `pnpm check:full`.
- **Cambio:**
  - Dejar cada afirmación en un solo lugar.
  - Quitar la línea 338.
  - Escribir las precondiciones en lista, con un solo término.
  - Línea 443: «sin pasos manuales fuera del guion». Línea 444: añadir «con Docker levantado».
- **Quién lo planteó:** E7-29 (`egm-style` y `egm-structural`); E9-20, E9-21 y E9-24 (`egm-style`).

#### N7. No se dice qué pasa con los changes del plan anterior
- **Archivo:** `roadmap-draft.md`, líneas 284-292.
- **Cambio:** añadir una línea sobre qué pasa con `reservations-whatsapp-checkout` y `shop-catalog`, y otra que diga que «compartir el carrito por un enlace» se resuelve ahora con el código del carrito.
- **Quién lo planteó:** E5-15 (`egm-zoom-out`).

#### N8. Cifras de terceros sin fuente, sin equivalencia en Bs o que caducan
- **Archivo:** `roadmap-draft.md`, líneas 203, 206 y 268.
- **Cambio:**
  - Dar la equivalencia en Bs de los US$59, marcada como estimación.
  - En la línea 206, poner la fuente y la fecha de consulta, o «no verificado».
  - Valorar mover las cifras a la hoja de costos del bloque 5.
- **Quién lo planteó:** E5-14 (`egm-zoom-out`); E7-24 (`egm-style` y `egm-structural`).

#### N9. El «archivo de semilla» con los textos del negocio no existe y nadie lo crea
- **Archivo:** `roadmap-draft.md`, líneas 52, 364 y 476.
- **Cambio:** nombrar el change que crea el archivo y quién escribe los textos genéricos. No repetir el pedido externo en la precondición.
- **Quién lo planteó:** E9-15 (`egm-codebase-details` y `egm-style`).

#### N10. Las alternativas descartadas no comparan costos ni riesgos
- **Archivo:** `roadmap-draft.md`, líneas 187, 210-221, 245 y 271.
- **Qué está mal:**
  - Faltan filas para:
    - el mecanismo de reserva;
    - el vencimiento por barrido o perezoso;
    - copiloto frente a autónomo;
    - el bucle del modelo frente a un flujo determinista para la entrada por código.
  - Algunos motivos no tienen cifra, como «son pocas páginas».
  - La fila 219 no menciona que el bucle comparte proceso con la cola.
  - «Elegido» (187) choca con el condicional de las líneas 245 y 271.
- **Cambio:**
  - Añadir las filas de la reserva y de la entrada por código, con su costo y su riesgo.
  - Fila 218: conservar el motivo, porque es una decisión del socio por costo, y añadir la condición de las líneas 245 y 271.
  - Línea 187: «elegido por el socio por costo; sigue si pasa las pruebas del bloque 2».
- **Quién lo planteó:** E7-1 (`egm-design`, `egm-structural` y `egm-style`).
- **Severidad:** `egm-design` dio Blocker y la etapa 7 Major. Baja a Nit por tres razones:
  - la alternativa de mayor riesgo, la reserva, ya se exige en M1;
  - DeepSeek es una decisión del socio que se mantiene;
  - lo demás es redacción.

#### N11. Las puertas están en dos sitios, y el roadmap trae mecanismos de implementación
- **Archivo:** `roadmap-draft.md`, tabla de frentes (líneas 225-235) frente a las puertas de los bloques; líneas 104-105, 117 y 368. Se compara con `design.md` D4.
- **Qué está mal:** las dos listas de puertas ya difieren. El bloque 3 añade LCP, CLS y «sin JavaScript», y el bloque 4 añade los adjuntos y Playwright.
- **Cambio:** que la tabla «Frentes» remita a la puerta de cada bloque en lugar de repetirla. Los mecanismos se resuelven con el criterio de la sección 4 (C1).
- **Quién lo planteó:** E5-6 (`egm-zoom-out`, Major); E7-31 (`egm-style`, Nit).
- **Severidad:** Nit. Los changes y la tarea 3.1 toman las puertas de los bloques, así que la diferencia no hace construir nada mal.

### tasks.md — Blocker

#### T-B1. La tarea 3.5 borra «hasta el final del archivo» y se lleva relaciones reales
- **Archivo:** `tasks.md`, tarea 3.5 (línea 21); `docs/database.dbml`, líneas 197-345.
- **Qué está mal:**
  - Después del bloque del prototipo (líneas 197-320) está «RELACIONES (FOREIGN KEYS)».
  - Las líneas 326-327 (`users.id < user_roles.user_id` y `users.id < user_role_events.user_id`) son de tablas implementadas. Quien consolida lo comprobó en el archivo.
  - La verificación compara solo los nombres de `Table`, así que no detecta la pérdida.
  - Tampoco se dice qué `Ref` añadir para las 4 tablas nuevas.
- **Cambio:**
  1. Acotar el borrado a las líneas 197-320 y a las `Ref` de las tablas del prototipo (329-345). Conservar las líneas 326-327.
  2. Listar las `Ref` nuevas: `media_variants` con `media_assets`, y `product_photos` con productos y con `media_assets`.
  3. Ampliar la verificación: las dos `Ref` siguen y toda `Ref` apunta a una tabla que existe.
  4. Escribir el comando de comparación de tablas y decir si se corrigen las notas desfasadas, como «rebanadas 4 y 5».
- **Quién lo planteó:** pasada de tasks (`egm-implementation-readiness` y `egm-codebase-details`, T-1).
- **Por qué Blocker:** ejecutada al pie de la letra, la tarea deja un archivo incorrecto y su propia verificación lo da por bueno.

### tasks.md — Major

#### T-M1. Los commits de 2.4, 3.6 y 4.1 no dicen qué rutas agregar
- **Archivo:** `tasks.md`, tareas 2.4, 3.6 y 4.1.
- **Qué está mal:** la skill (215 archivos) y este change viajan sin seguimiento. Un `git add -A` los mete en commits que no les corresponden.
- **Cambio:** listar las rutas de cada commit y verificarlas con `git show --stat HEAD`, como en la 1.1. En la 3.6, `review/` incluye `ronda-1/` y `ronda-2/`.
- **Quién lo planteó:** T-2.

#### T-M2. La verificación de la tarea 2.3 con `git diff` no se puede ejecutar
- **Archivo:** `tasks.md`, tareas 2.1 y 2.3.
- **Qué está mal:**
  - Si no hay `git add` al terminar la 2.1, el diff mezcla el archivado con los propósitos.
  - `movement-types` y `stock-events` son archivos nuevos y no aparecen en `git diff`.
- **Cambio:**
  - Al final de la 2.1, correr `git add openspec/specs openspec/changes`.
  - En la 2.3, usar `git diff` sobre lo que no está en el índice y `grep -l "^TBD" openspec/specs/*/spec.md`, que debe salir vacío.
- **Quién lo planteó:** T-3.

#### T-M3. `openspec validate --all` puede fallar con este mismo change
- **Archivo:** `tasks.md`, tarea 5.1; `roadmap-draft.md`, línea 335.
- **Qué está mal:** el change no tiene deltas, y nada confirma que el validador respete `skip_specs: true`.
- **Cambio:** antes de la 5.1, correr `openspec validate roadmap-realignment` y escribir qué hacer si falla.
- **Quién lo planteó:** T-4. Los revisores no pudieron ejecutar el CLI.

#### T-M4. La puerta del bloque 0 no tiene cifra, y la verificación de la 3.1 falla sobre el borrador
- **Archivos:** `roadmap-draft.md`, líneas 321-338; `tasks.md`, tarea 3.1.
- **Qué está mal:**
  - La 3.1 exige una cifra en la puerta de cada bloque, y la del bloque 0 no tiene ninguna.
  - El bloque 0 no tiene «Antes de empezar», aunque la línea 321 dice que todos lo tienen.
  - Su puerta no comprueba lo que el bloque entrega: la rama publicada, `database.dbml`, los propósitos y la skill.
  - «Ni una hora de entrega» no se puede comprobar con un comando.
- **Cambio:**
  - Añadir a la puerta del bloque 0:
    - «`openspec list --specs` muestra 20 capacidades»;
    - «0 propósitos provisionales»;
    - «`pnpm skills:check` pasa»;
    - «`parked/customer-accounts` publicada».
  - En la línea 321, escribir «los bloques 1 a 4».
  - En la 3.1, quitar «ni una hora de entrega» o dar el patrón de búsqueda.
- **Quién lo planteó:** T-5 (Major); E8-N9 (Nit); E9-14 (`egm-implementation-readiness`, `egm-codebase-details` y `egm-style`, Nit).
- **Severidad:** Major, porque la tarea 3.1 falla tal como está escrita.

#### T-M5. La tarea 3.2 no trae el texto nuevo, y su verificación pasa aunque no cambie nada
- **Archivo:** `tasks.md`, tarea 3.2; `openspec/config.yaml`, líneas 10, 18, 20 y 26.
- **Qué está mal:** la tarea no dice qué líneas cambian. Quedan sin tratar tres frases que el roadmap contradice: «posible primer cliente» (10), «cupones por Live» (18) y «consola del Live» (26). Quien consolida lo comprobó.
- **Cambio:**
  - Dar el texto nuevo o la lista de qué se reemplaza y qué se borra.
  - Citar D5 tal cual.
  - Añadir dos comprobaciones: `grep -c "pendiente de decidir" openspec/config.yaml` igual a 0, y un `grep` de los términos nuevos.
- **Quién lo planteó:** T-6; nota de contexto de la etapa 8 (E8-C5).

#### T-M6. Las tareas 3.3 y 3.4 no tienen el contenido redactado, y sus verificaciones son frágiles
- **Archivo:** `tasks.md`, tareas 3.3 y 3.4.
- **Cambio:**
  - En la 3.3: citar la regla de `modern-web-guidance` del roadmap (línea 179) y decir que se quitan las líneas 1-5 de `AGENTS.md`, entre las marcas `BEGIN/END:nextjs-agent-rules`. El texto nuevo no puede contener «next».
  - En la 3.4: apuntar a la sección «Estado de lo construido al 2026-12-01» y cambiar «el enlace abre» por `grep -c "openspec/ROADMAP.md" README.md` mayor que 0.
- **Quién lo planteó:** T-7.

#### T-M7. No se dice cuándo se marcan las casillas de `tasks.md`
- **Archivo:** `tasks.md`, tareas 3.6, 4.1 y 5.1; `design.md` D7.
- **Qué está mal:** marcar `[x]` después de la 3.6 deja cambios en `git status` en la 4.1 y obliga a un quinto commit, en contra de los «cuatro commits» de D7.
- **Cambio:** incluir la actualización de `tasks.md` en el commit de la 4.1, o declarar el quinto commit en D7.
- **Quién lo planteó:** T-8.

### tasks.md — Nit

- **T-N1. La revisión de credenciales «a mano» de la 1.1 no es verificable.** Añadir un comando. Puede ser `secretlint` sin su archivo de exclusiones, tras confirmar el nombre de la opción, o un `grep` de patrones de claves. (T-9)
- **T-N2. Faltan comprobaciones en la 1.2 y la 2.1.** Añadir `git status --short` a la 1.2, y el comando `git switch -c chore/roadmap-realignment main` a la 2.1. (T-10)
- **T-N3. `AGENTS.md` nombra en la 3.6 una skill que se versiona en la 4.1.** Es aceptable dentro del mismo PR. Si `skills:check` falla, correr `pnpm skills:link`. (T-11)
- **T-N4. Las tareas 2.2 y 2.3 no tienen plantilla, y la 2.2 y la 3.5 pueden pasar de 2 horas.** Dar una plantilla de una frase o partirlas. (T-12)
- **T-N5. `design.md` y `proposal.md` están desactualizados.** Corregirlos antes del commit de la 3.6. (T-13, E8-C1 a E8-C4)
  - D4 (`design.md`, línea 43): «puerta medible por bloque», sin «fechas».
  - `design.md`, línea 12: la ruta es `review/ronda-1/consolidated_review_report.md`.
  - D10 (línea 62) y `proposal.md` (líneas 13 y 36): «seis informes» pasa a «informes de las rondas 1 y 2».
- **T-N6. Falta el `git push` antes del PR, y no se dice dónde guardar los avisos de la 2.3.** Añadir `git push -u origin chore/roadmap-realignment` y una nota en la descripción del PR. (T-14)

### Contradicciones entre revisores

- **C1. ¿Más mecanismo en el roadmap, o menos?**
  - E5-6 pide sacar los mecanismos del roadmap, según `design.md` D4.
  - E5-3, E5-10, E5-11, E7-2, E7-5, E7-9 y E9-4 piden más detalle.
  - **Resolución:** la misma de la ronda 1 (R1/C1). El roadmap corrige lo que afirma mal, nombra la decisión como primer punto del design de cada change y añade la línea de puerta. El detalle va al change.
- **C2. ¿Es aceptable diferir el validador?**
  - La etapa 8 lo acepta (estado de M2).
  - E5-10 y E7-6 piden fijarlo antes del bloque 2.
  - **Resolución:** se difiere al design de `sales-agent`, y ese design pasa a ser precondición del bloque 2 (M19).
- **C3. El aviso sonoro.**
  - E5-8 y E7-11 piden un aviso que llegue con el celular bloqueado.
  - E5-13 pide sacarlo de la puerta del bloque 4.
  - **Resolución por momento:** para la reunión basta el aviso con la pestaña abierta; antes del piloto se decide el canal (P3). Web Push sería un tercer puerto, en contra de la línea 190.
- **C4. El código del carrito.**
  - E5-5 propone, como opción, enviar SKU y cantidades en el mensaje y prescindir del código.
  - La ronda 1 (B2) exigió definir el código, y el roadmap lo mantiene.
  - No es una contradicción entre revisores de esta ronda, pero las direcciones se oponen. **Decide el autor.** Si mantiene el código, aplica M12.
- **C5. El adaptador de Meta.**
  - E5-2 y una de las opciones de E9-8 lo mueven al piloto.
  - La otra opción de E9-8 lo mantiene, con una prueba contra un emisor local.
  - Las dos opciones están en M17. Se recomienda moverlo, porque es lo que pide la línea 176.

## 5. Quién resuelve cada ítem

### (a) El autor puede corregirlos solo

Son contradicciones, afirmaciones equivocadas o frases que faltan.
- **Roadmap:**
  - M1 a M8, M10, M12, M17, M18, M19, M20 y M21.
  - M13, salvo la retención; M14, salvo el plazo de borrado; y M22, salvo el tope de extensión.
  - M2: el autor elige entre las opciones a y b.
  - M9, con valores provisionales.
  - M15, en todo lo que no depende de P4.
  - M23, salvo el costo máximo.
  - Todos los Nit, N1 a N11.
- **tasks.md, design.md y proposal.md:** T-B1, T-M1 a T-M7 y T-N1 a T-N6.

### (b) Necesitan una decisión de los socios

Cada pregunta va a la tabla «Abiertas» (líneas 253-259) con un valor inicial. No frenan la instalación del roadmap.
- **P1 (M9). ¿Cómo paga la clienta y cómo se registra la entrega?** Opciones, combinables:
  - transferencia o QR, con el comprobante por chat;
  - pago al recoger en el showroom;
  - pago contra entrega a domicilio.
- **P2 (M11). ¿Qué congela el vencimiento de una reserva?**
  - (a) Solo que una persona tome el caso o marque «comprobante recibido».
  - (b) Lo anterior y además cualquier adjunto, con una prórroga corta (15 a 30 min) y aviso al equipo.
  - (c) Cualquier adjunto, hasta 24 h. Es lo que dice hoy el roadmap, con riesgo de acaparamiento.
- **P3 (M16). ¿Qué horario de atención hay, qué recibe la clienta fuera de él y cómo se avisa al equipo de un caso sin tomar?**
  - (a) Solo un sonido en el panel abierto.
  - (b) Un aviso al celular con Web Push. Es gratis, pero en iPhone exige instalar el panel y suma un tercer puerto.
  - (c) Un mensaje al número del equipo.
- **P4 (M15). Si se elige la opción B, ¿el equipo acepta responder desde el panel y no desde la app?**
  - Sí: se añade la caja de respuesta al bloque 4.
  - No: se descarta B.
- **P5 (M22). Si en 7 días no hay 30 conversaciones y 5 pedidos, ¿cuánto se extiende el piloto y quién lo corta?**
  - (a) Tope de 14 días.
  - (b) Se baja la meta.
  - (c) Sin tope; decide el Gerente.
- **P6 (M23). ¿Cuál es el costo mensual máximo aceptable?**
  - (a) Solo el modelo y el servidor, con la opción B.
  - (b) Lo anterior más los US$59 del proveedor, con la opción A.
- **P7 (M13 y M14). ¿Cuánto tiempo se guardan los chats y los comprobantes, y quién ve los comprobantes?**
  - Plazo: 30 días, 90 días, o hasta cerrar el pedido más N días.
  - Quién los ve: Atención y Gerente, o solo Gerente.
- **P8 (M9). ¿Quién cancela un pedido?** Atención y Gerente, o solo Gerente. Se añade a la fila «Quién toma casos y confirma pagos».

## 6. Qué afecta a la reunión del domingo 6 y qué solo al piloto o al lanzamiento

**Afectan a la reunión del domingo 6:**
- **Todo tasks.md** (T-B1, T-M1 a T-M7, T-N1 a T-N6). Es el bloque 0 y ningún bloque empieza antes de que cierre, así que cada tarea mal escrita retrasa todo el calendario hasta el domingo.
- **M1.** Las reservas del bloque 1.
- **M2.** Qué agente se muestra.
- **M3.** Qué se recorta si no alcanza el tiempo.
- **M5 y M6.** Cuándo empieza el ensayo del bloque 5.
- **M7.** El botón de la tienda abre el simulador.
- **M8.** La puerta del bloque 3.
- **M9 y M10.** El paso 3 del guion: tomar el caso y confirmar el pago.
- **M12.** El código que lee el agente en el paso 2.
- **M15, parte del bloque 2.** El simulador permite escribir como persona.
- **M17.** Sacar el adaptador de Meta libera tiempo antes del domingo.
- **M19.** El validador está en la puerta del bloque 2.
- **M21, parte del bloque 5.** El arranque local y los datos de la demo necesitan dueño.
- **M23.** La hoja de costos y la tarifa de Meta para el paso 4.
- **P1, P4 y P6.** Conviene llevarlas a la reunión, porque se contestan junto con la elección entre A y B.

**Solo afectan al piloto o al lanzamiento:**
- **Majors:** M4, M11, M13, M14, M15 (las opciones A y B reales), M16, M18, M20 y M22.
- **Preguntas:** P2, P3, P5, P7 y P8.
- **Nits del roadmap,** N1 a N11. Ninguno cambia lo que se muestra.

## 7. Matriz de trazabilidad

**Identificadores:**
- E5, E6, E7 y E9: etapas 5, 6, 7 y 9.
- E8: etapa 8. La N marca un hallazgo nuevo y la C una nota de contexto.
- CC: pasada sobre el código.
- T: pasada sobre tasks.md.

Dentro de cada informe, los encabezados se numeran en el orden en que aparecen. «Sin acción» marca las entradas que no piden cambios.

| ID | Hallazgo (resumen) | Severidad original | Ítem |
|---|---|---|---|
| E5-1 | El alcance no cabe y ningún recorte toca el bloque 2 | Major | M3 |
| E5-2 | Adaptador de Meta antes de decidir entre A y B | Major | M17 |
| E5-3 | Reservas: barrido y cola asíncrona | Major | M1 |
| E5-4 | El recorte 4 rompe el piloto en copiloto | Major | M4 |
| E5-5 | El código del carrito no demuestra que hace falta | Major | M12 (y C4) |
| E5-6 | Dos fuentes de puertas y mecanismos en el roadmap | Major | N11 (y C1) |
| E5-7 | El congelamiento por adjunto anula el límite | Major | M11 |
| E5-8 | El aviso sonoro no llega a un celular bloqueado | Major | M16 (y C3) |
| E5-9 | Opción B sin chat en el panel | Major | M15 |
| E5-10 | El validador depende de cifras en texto libre | Major | M19 (y C2) |
| E5-11 | Falla entre enviar y marcar | Major | M18 |
| E5-12 | El cliente como entidad anticipa un recorte | Nit | N1 |
| E5-13 | El aviso sonoro es un extra | Nit | M16 (y C3) |
| E5-14 | Datos del proveedor que caducan | Nit | N8 |
| E5-15 | No hay regla para los changes viejos | Nit | N7 |
| E5-16 | Observación sobre el barrido de imágenes (línea 94) | Nota | M1 |
| E6-1 | Falta el pago en el flujo | Blocker | M9 |
| E6-2 | ¿Cuándo existe el pedido? | Major | M9 |
| E6-3 | ¿«2 reservas» son pares o carritos? | Major | M9 |
| E6-4 | El agente de la demo contradice «sin servicios de pago» | Major | M2 |
| E6-5 | `growth-seo-analytics` en dos lugares | Major | M21 |
| E6-6 | El piloto se define de dos formas | Major | M22 |
| E6-7 | El copiloto depende de un recorte | Major | M4 |
| E6-8 | Cómo escribe la persona | Major | M15 |
| E6-9 | Columnas del tablero no excluyentes | Major | M10 |
| E6-10 | Adaptador de Meta antes de elegir proveedor | Major | M17 |
| E6-11 | Términos sin definir | Nit | N4 |
| E6-12 | Tope de 24 h y frecuencia del barrido | Nit | M1 (la parte del tope, en M11) |
| E6-13 | Un adjunto no es un comprobante | Nit | M11 |
| E6-14 | Quién cancela; Despacho sin «preparado» | Nit | M9 |
| E6-15 | Ventana de 24 h frente al congelamiento | Nit | M15 |
| E6-16 | Casos sembrados para construir y para medir | Nit | M20 |
| E6-17 | «El desarrollador pasa a ser socio» sin consecuencia | Nit | N4 |
| E6-18 | «13 specs» sin explicar | Nit | N4 |
| E7-1 | Alternativas sin trade-offs | Major (Blocker según `egm-design`) | N10 |
| E7-2 | La reserva sobre la cola choca con el código | Major | M1 |
| E7-3 | El límite de 2 por teléfono no es atómico | Major | M1 |
| E7-4 | El congelamiento anula la defensa contra el acaparamiento | Major | M11 |
| E7-5 | Estados sin transiciones ni idempotencia | Major | M10 |
| E7-6 | El mecanismo del validador se difiere | Major | M19 |
| E7-7 | Evaluación sin potencia ni independencia | Major | M20 |
| E7-8 | La demo con modelo guionado se presenta como real | Major | M2 |
| E7-9 | Concurrencia por chat y duplicados salientes | Major | M18 |
| E7-10 | Sin vía para que escriba una persona; ventana de 24 h | Major | M15 |
| E7-11 | Aviso que depende de la pestaña; sin plan fuera de horario | Major | M16 |
| E7-12 | Comprobantes: almacenamiento y acceso | Major | M14 |
| E7-13 | Seguridad: inyección del teléfono, tope, código y retención | Major | M13 (la parte del código, en M12) |
| E7-14 | Costos y escala sin estimar | Major | M23 |
| E7-15 | Cronograma sin dimensionar | Major | M3 |
| E7-16 | El frente de evaluación tiene change y bloque cruzados | Major | M21 |
| E7-17 | El recorte 4 deja al piloto sin su mecanismo | Major | M4 |
| E7-18 | El `ref` se construye en el bloque 1 y se mide en el piloto | Major | M21 |
| E7-19 | Prueba de contrato obligatoria y opcional a la vez | Major | M17 |
| E7-20 | Adaptador real ambiguo entre A y B | Major | M17 |
| E7-21 | El bloque 3 depende del simulador | Major | M7 |
| E7-22 | Valores por defecto presentados como decisiones cerradas | Nit | N5 |
| E7-23 | El objetivo promete que no se pierde nada | Nit | N3 |
| E7-24 | Cifras de terceros sin equivalencia | Nit | N8 |
| E7-25 | «Ningún comando la mueve» es impreciso | Nit | N2 |
| E7-26 | «Eventos que la API ya publica» | Nit | N2 |
| E7-27 | Metas y no metas separadas; glosario antes del plan | Nit | N5 |
| E7-28 | Formato del diagrama y de las tablas | Nit | N5 |
| E7-29 | Historial y repeticiones | Nit | N6 |
| E7-30 | Términos ambiguos | Nit | N4 |
| E7-31 | Frentes y puertas duplicados | Nit | N11 |
| E7-32 | Afirmaciones verificadas | Nit | Sin acción |
| E8-N1 | El piloto exige lo que el propio piloto construye | Major | M22 |
| E8-N2 | «Sin servicios de pago» frente a DeepSeek | Major | M2 |
| E8-N3 | El bloque 3 depende del bloque 2 | Major | M7 |
| E8-N4 | Reglas que ningún bloque construye | Major | M10 (reservas) y M13 (agente) |
| E8-N5 | Cuándo se consume el código de un solo uso | Major | M12 |
| E8-N6 | Quién escribe como persona | Major | M15 |
| E8-N7 | Circularidad de los casos sembrados | Nit | M20 |
| E8-N8 | Reserva de varias variantes sin atomicidad | Nit | M1 |
| E8-N9 | Puerta del bloque 0 sin cifra | Nit | T-M4 |
| E8-N10 | Clienta creada antes de que exista el canal | Nit | N1 |
| E8-N11 | Un recorte contradice una decisión cerrada | Nit | M4 |
| E8-C1 | `design.md`, línea 12: ruta de `review/` | Nota | T-N5 |
| E8-C2 | `design.md` D4: «fechas, por día» | Nota | T-N5 |
| E8-C3 | `design.md` D10: «seis archivos» | Nota | T-N5 |
| E8-C4 | `proposal.md`, líneas 13 y 36 | Nota | T-N5 |
| E8-C5 | `config.yaml`, líneas 18, 20 y 26 | Nota | T-M5 |
| E8 (tabla de la ronda 1) | Estado de B1 a M18 | — | Sección 3 (el comentario sobre el bloque 5 y el recorte, en M5) |
| E8 §4 | Comprobaciones de código | — | Sin acción |
| E9-1 | El bloque 3 depende del simulador | Blocker | M7 |
| E9-2 | Lighthouse no se puede medir | Blocker | M8 |
| E9-3 | La puerta del bloque 4 contradice la regla de cierre | Blocker | M6 |
| E9-4 | Reservar sobre una cola asíncrona | Blocker | M1 |
| E9-5 | Momento de consumo del código | Major | M12 |
| E9-6 | Reglas de reserva fuera de la puerta | Major | M10 |
| E9-7 | Periodo del barrido | Major | M1 |
| E9-8 | Adaptador de Meta sin prueba de contrato | Major | M17 (y C5) |
| E9-9 | Puertas con modelo aleatorio; precondición de DeepSeek | Major | M2 |
| E9-10 | Pausa sin vía para que escriba la persona | Major | M15 |
| E9-11 | Evaluación: muestra pequeña y calificador | Major | M20 |
| E9-12 | Bloque 5 sin change propio | Major | M21 |
| E9-13 | Recorte del bloque 5 y lista de recortes | Major | M5 (la parte del copiloto, en M4) |
| E9-14 | Bloque 0 sin «Antes de empezar»; puerta débil | Nit | T-M4 |
| E9-15 | El archivo de semilla de los textos no existe | Nit | N9 |
| E9-16 | Clienta creada antes del canal | Nit | N1 |
| E9-17 | Endpoint del código sin límites | Nit | M12 |
| E9-18 | Piloto: duración, tope y medición | Nit | M22 |
| E9-19 | «Número de prueba de Meta» fuera del glosario | Nit | N4 |
| E9-20 | Frases de flujo y precondiciones | Nit | N6 |
| E9-21 | Términos subjetivos en la puerta del bloque 5 | Nit | N6 (la parte del servicio de pago, en M2) |
| E9-22 | «Única segura» sin respaldo | Nit | N3 |
| E9-23 | Etiquetas en «páginas nuevas» | Nit | M21 |
| E9-24 | Referencias cruzadas de recorte | Nit | N6 |
| E9-25 | Lo que está bien | Nit (sin acción) | Sin acción |
| CC-1 | El hook no corre `pnpm check` | Major | N2 |
| CC-2 | «No duplican reglas» frente a `ARCHITECTURE.md` | Nit | N2 |
| CC-3 | «Ni despliegue» frente a los Dockerfiles | Nit | N2 |
| CC-4 | Matices: (a) barrido diario; (b) quién lee `reserved` | Nit | (a) M1; (b) N2 |
| CC (sin comprobar) | `gh-pages`, `openspec/specs`, rebanadas y datos externos | — | Sin acción |
| T-1 | La 3.5 borra relaciones | Blocker | T-B1 |
| T-2 | Rutas de los commits | Major | T-M1 |
| T-3 | `git diff` en la 2.3 | Major | T-M2 |
| T-4 | `validate --all` con este change | Major | T-M3 |
| T-5 | La 3.1 falla en el bloque 0 | Major | T-M4 |
| T-6 | Texto de la 3.2 | Major | T-M5 |
| T-7 | Las tareas 3.3 y 3.4 | Major | T-M6 |
| T-8 | Casillas y número de commits | Major | T-M7 |
| T-9 | Revisión de credenciales a mano | Nit | T-N1 |
| T-10 | Comprobaciones de la 1.2 y la 2.1 | Nit | T-N2 |
| T-11 | Skill nombrada antes de versionarse | Nit | T-N3 |
| T-12 | Redacción libre y tamaño de tarea | Nit | T-N4 |
| T-13 | D4 contradice D9 y la 3.1 | Nit | T-N5 |
| T-14 | Push y avisos del PR | Nit | T-N6 |

Total: 125 hallazgos sueltos (E5 16, E6 18, E7 32, E8 16, E9 25, CC 4, T 14). Ninguno queda sin asignar.

## 8. Hallazgos erróneos, no aplicables o ajustados

- **E9-4: la frase «solo ADJUST consulta `reserved`» es errónea.** `WITHDRAW` rechaza cuando `units > level.available`, y `available` es `onHand - reserved` (`stock-policy.ts`, línea 18; `stock-level.entity.ts`, líneas 53-54). El resto del hallazgo es válido y está en M1.
- **E7-2 y E9-4: comprobados.**
  - `CK_stock_commands_type` y `CK_stock_movements_type` solo admiten tres tipos, y `CK_stock_movements_delta` exige `delta <> 0` (migraciones `1794400000003`, línea 26, y `1794400000004`, líneas 34-35).
  - La línea 162 de `ARCHITECTURE.md` confirma que un comando en espera de reintento bloquea a los siguientes de su variante.
- **E7-1: no aplica la parte que pide comparar otros modelos o quitar la fila de DeepSeek.** DeepSeek Flash lo eligió el socio por costo, esa decisión se mantiene y el modelo queda detrás de un puerto. Sí aplica la corrección de redacción entre «Elegido» (187) y el condicional (245 y 271), incluida en N10.
- **E7-15: no aplica la parte de fechas de «estimar esfuerzo por bloque».** El autor trabaja de corrido, sin fechas por bloque, y el único punto fijo es la reunión. Sí aplica decir qué se presenta a los socios si el bloque 1 o el 2 no cierra (M3).
- **Bento y masonry.** Ningún hallazgo de esta ronda pide quitarlos. Siguen en el plan porque los pidieron los socios, y son lo primero que se recorta.
- **E5-8 y Web Push.** Por la regla del autor, todo proveedor externo entra por un puerto. Web Push sería un tercer puerto, en contra de la línea 190, así que queda como opción de P3 y no como cambio directo.
- **Severidades ajustadas.** Los motivos están en cada ítem. Los demás Nit que absorbió un Major figuran en la matriz de la sección 7.
  - E9-1, E9-2, E9-3 y E9-4 bajan de Blocker a Major (M7, M8, M6 y M1).
  - E6-1 baja de Blocker a Major (M9).
  - E7-1 baja de Blocker (según `egm-design`) a Nit (N10).
  - CC-1 y E5-6 bajan de Major a Nit (N2 y N11).
  - Suben de Nit a Major, entre otros, E8-N7, E6-16, E9-18, E9-17, E8-N9 y E9-14, además de la calificación de `egm-inventive-catalyst` en E5-4.
- **T-1: comprobado.** En `docs/database.dbml`, `Ref: users.id < user_roles.user_id` y `Ref: users.id < user_role_events.user_id` están en las líneas 326-327, después del bloque del prototipo. El archivo documenta 15 tablas y las migraciones crean 19.
- **CC-1: comprobado en parte.** `.husky/pre-commit` corre `verify:projects`, `lint-staged`, `lint:all`, `test:all` y `build:all`, no `pnpm check`. La línea 178 del roadmap es correcta, porque los secretos se revisan en lo que está en staging. Solo la línea 312 está mal.
- **E8-C5 y T-6: comprobados.** `openspec/config.yaml` dice «posible primer cliente» (línea 10), «cupones por Live» (18), «Cuentas por correo: pendiente de decidir» (20) y «consola del Live» (26).
- **Citas de línea.** La etapa 7 dice que el archivo tiene 484 líneas; tiene 483. El recorte 4 está en la línea 53, no en la 52 ni en la 54.
- **Sin comprobar por ningún revisor ni por quien consolida:**
  - que `openspec validate` respete `skip_specs: true` (T-M3);
  - que `gh-pages` publique la demo;
  - el precio de 360dialog y la regla de Meta del 2026-10-01;
  - que la coexistencia envíe ecos de los mensajes escritos desde la app (E7-10, confianza baja).
