# Componentes del panel

Catálogo de piezas de `apps/admin/src/components/ui/` (shadcn/ui sobre Base UI, adaptado a `tokens.json`). Se ven todas, con sus estados, en `/componentes`. Reglas comunes: objetivo táctil de 48 px (44 px en las opciones de una lista con puntero fino), texto de 16 px, foco con anillo de 3 px `action` (global), color nunca como único indicador, sin valores sueltos, animación apagada con «reducir movimiento».

| Pieza | Cuándo usarla | Variantes y tamaños | Estados | Espacios, radio y sombra |
|---|---|---|---|---|
| Botón (`button`) | Una acción. Un solo `primary` por región | `primary` (azul noche), `secondary`, `danger` (rojo; borra o cancela), `ghost` (aspecto de enlace: bronce subrayado); `block` ocupa el ancho; con `icon`. Alto 48 px | normal, hover, pulsado (escala 0.98), foco, deshabilitado (50 %), `loading` (spinner, mismo ancho, `aria-busy`) | px 20, gap 8; `rounded-xl`; `primary` lleva `shadow-brand`, `secondary` `shadow-control` |
| Botón de ícono (`icon-button`) | Acción conocida sin texto (editar, borrar) | `default`, `danger`. 48 x 48 | normal, hover, foco, deshabilitado | `rounded-xl`; el nombre accesible va en `label` |
| Campo de contraseña (`password-input`) | **Todo campo de contraseña lleva este botón** (hoy: la entrada del panel) | igual que Campo, con un ojo de 48 x 48 px a la derecha (ícono ojo / ojo tachado, estilo Lucide) | empieza oculta; «Mostrar contraseña» / «Ocultar contraseña» (el nombre cambia, sin `aria-pressed`), `aria-controls` al campo, foco visible; no pierde lo escrito, el foco ni el cursor; no envía el formulario; vuelve a `password` al enviar; conserva `autocomplete`; el texto no pasa bajo el ícono (`pr-14`); se oculta el ojo propio de Edge | igual que Campo |
| Campo (`field`) | Texto de una línea | Etiqueta arriba (14 px, 600), ayuda y error debajo. Alto 48 px | normal, hover (borde `text`), foco, error (borde `danger` + ícono + texto, `role="alert"`), deshabilitado | gap 6 entre etiqueta, control y mensajes; `rounded-xl`, `shadow-control` |
| Área de texto (`textarea`) | Texto largo | igual que Campo, 3 filas | igual | py 12 |
| Desplegable (`select`) | De 6 a 10 opciones, o pocas si falta sitio. Con 2 a 5 usa opciones | Disparador de 48 px; lista de opciones de 48 px; con marcador («Todas») como opción elegible | normal, abierto (flecha girada), foco, error, deshabilitado | lista `rounded-xl`, `p-1.5`, `shadow-popover`; opciones `rounded-md` |
| Lista con buscador (`combobox`) | Más de 10 opciones (la usa el desplegable solo) | igual que el desplegable más un buscador de 48 px dentro | además: sin resultados («No hay resultados.») | igual |
| Casilla (`checkbox`) | Sí/no que se guarda con «Guardar» | fila de 48 px con ayuda opcional | normal, marcada, foco, error, deshabilitada | casilla 24 px, `rounded-md` |
| Opción (`option`) | De 2 a 5 opciones exclusivas, siempre dentro de `OptionGroup` con su pregunta | fila de 48 px | normal, elegida, foco, deshabilitada | círculo 24 px |
| Interruptor (`switch`) | Sí/no que se aplica al tocar | área de 48 x 64 px | apagado (`border`), encendido (`success`), deshabilitado | pista 56 x 32, `rounded-full` |
| Diálogo (`dialog`) | Decisión bloqueante o tarea corta. **Nunca para ver información** ni apilado: ver «Página o ventana» | `center` (preguntas) y `sheet` (hoja inferior en el teléfono, formularios) | abierto; el foco empieza en `data-safe` (la opción segura) | `rounded-3xl`, `shadow-popover`, relleno 20 |
| Etiqueta (`badge`) | Estado corto de un registro | `success`, `warning`, `danger`, `brand`, `neutral` | único | px 10, py 4, 12 px, `rounded-full` |
| Tarjeta (`card`) | Agrupa un registro o un bloque | única | única | `rounded-2xl`, borde `line`, `shadow-card`; relleno 16 (24 en pantallas anchas) |
| Aviso (`alert`) | Estado de la página que no desaparece solo | `error`, `warning` (`role="alert"`), `success`, `info` (`role="status"`) | único | `rounded-2xl`, relleno 16, ícono + texto |
| Estado vacío (`empty`) | Primer uso o sin resultados: qué va aquí y qué hacer | ícono en círculo `tint` de 56 px | único | relleno 24 x 40 |
| Pestañas (`tabs`) | Cambiar de vista dentro de una pantalla (no navegar entre pantallas) | lista con subrayado; pestañas de 48 px | normal, hover, activa (`action`, negrita, subrayado), foco | gap 4 |
| Menú (`menu`) | Acciones de una fila («⋯» con nombre accesible) | elementos con ícono; `danger` para borrar | normal, abierto, resaltado, deshabilitado | igual que la lista |
| Tabla (`table`) | Datos con varias columnas comparables | `Th` y `Td`, `numeric` a la derecha con cifras de ancho fijo | normal | `rounded-2xl`, desplazamiento horizontal dentro de la caja |
| Esqueleto (`skeleton`) | Carga de 1 a 10 s con la forma del contenido | libre por clase | pulso (apagado con «reducir movimiento») | `rounded-xl` |
| Mensaje breve (`toast`) | Confirmar una acción (6 s, con «Deshacer» opcional) | `single` (uno solo: el nuevo reemplaza al anterior) y tono `done` o `warning` | se queda con cursor o foco encima; con `single`, el nuevo espera si el dedo o el foco están encima, y su «Deshacer» no acepta toques los primeros 500 ms | `rounded-2xl`, `shadow-popover`, fondo `text`; en el teléfono va encima del menú o de la barra de acción (`--toast-bottom`) |
| Barra de acción (`ActionBar`) | La acción principal de una página de registro, al alcance del pulgar. Solo si hay una | única; abajo y fija | no se pinta con el foco en un campo de texto | `position: fixed` con relleno de zona segura |
| Pestañas con columnas (tablero) | Tres o pocas columnas con su número que en el celular se ven de a una | botones con `aria-current` en un `nav`; columnas con `scroll-snap` | marcada, columnas inactivas con `inert` | pestañas de una sola línea; cada columna se desplaza sola |

## Armonía primero

**Se diseña para el celular y después se adapta a la computadora. Si un tamaño mínimo rompe la armonía de la pantalla, gana la armonía.** Los tamaños de este archivo son un punto de partida, no una obligación.

- **Orden de decisión**: 1) se entiende de un vistazo; 2) proporciones y alineación; 3) tamaños recomendados.
- **Una sola línea**: botones, pestañas, filtros, etiquetas, códigos y precios no se parten. Si no caben, se acorta la palabra, se usa un ícono conocido o se quita algo; no se achica la letra hasta que no se lea ni se deja en dos líneas. Los nombres largos se cortan con «…» y se leen completos en la página del registro.
- **Nada desproporcionado**: en una tarjeta, el botón no pesa más que el contenido. El botón a todo el ancho es para la acción principal de una página, no para cada tarjeta de una lista.
- **El control puede verse más chico que su zona de toque**: un botón de 36 px puede tener 44 px de zona con relleno. Así queda proporcionado y sigue siendo fácil de tocar.
- **Lo que no se negocia**, porque estorba para usarlo: 24 px de zona de toque como piso, contraste AA, foco visible y letra de 16 px en los campos (con menos, el iPhone acerca la pantalla solo).
- **iPhone y Android**: respetar el borde inferior y la muesca (`env(safe-area-inset-*)`), alturas con `dvh` y nada importante debajo de la barra del navegador.
- **Se comprueba mirando**: capturas a 360 px (Android) y 390 px (iPhone, con WebKit) con nombres largos, precios de cuatro cifras y varios pares. Si algo se parte en dos líneas o desentona, no está listo aunque cumpla los tamaños.
- El panel de hoy usa controles de 48 px; pasa a densidad compacta cuando se trabaje cada pantalla.

## Página o ventana

**Ver información va en una página; una ventana (diálogo u hoja) solo sirve para decidir o para hacer algo corto.** Pregunta de control: ¿alguien querrá volver aquí, compartirlo o abrirlo en otra pestaña? Entonces es una página.

| Caso | Qué se usa |
|---|---|
| Ver un registro: pedido, clienta, caso, modelo | Página propia con su dirección (`/pedidos/<id>`) |
| Formulario largo, o que obliga a mirar otros datos | Página propia |
| Acción que se puede deshacer (marcar un paso) | Un toque, sin pregunta, y mensaje breve con «Deshacer» |
| Resultado de una acción o un error | Mensaje breve o aviso en la misma página, nunca una ventana |
| Acción que no se puede deshacer o que mueve dinero: confirmar un pago, cancelar, borrar, cerrar con devolución | Ventana que pregunta, con el registro y la consecuencia en palabras |
| Tarea corta que empieza y termina ahí, sin salir de la lista: un ingreso de stock, los filtros en el teléfono | Ventana (hoja inferior en el teléfono) |

- La página de un registro se abre con un enlace de verdad: funciona «atrás», se puede abrir en otra pestaña y se puede recargar.
- Al volver, la lista conserva su filtro, su búsqueda y su posición.
- Una ventana no abre otra ventana.
- Todavía no cumplen la regla: el detalle del caso (`casos/CaseDetail.tsx`) y la ficha de la clienta (`clientas/CustomersBoard.tsx`). Pasan a página cuando se trabaje cada pantalla; no se agregan ventanas nuevas de ese tipo. El pedido ya es una página (`/pedidos/<id>`): sale de la lista de ventanas pendientes.

## Tablero y página de un registro en el celular

- **Pestañas y columnas.** Las columnas se ven de a una, con las pestañas siempre a la vista: se cambia tocando una pestaña o deslizando. Cada columna se desplaza sola, así conserva su altura. No son `tablist`, porque las tres están siempre en la página. Desde 1024 px se ven las tres juntas.
- **Una acción por tarjeta.** El botón se ve más chico que su zona de toque (36 px visibles, 44 px tocables) y el enlace de la tarjeta queda debajo. Un botón nunca va dentro de un enlace.
- **Barra de acción.** La acción principal de una página queda abajo, fija, y reemplaza al menú inferior mientras se ve. Con un campo de texto enfocado no se pinta: el formulario tiene su propio «Guardar». La acción más pesada («Cerrar con devolución») queda al final de la página, lejos de ella.
- **Mensaje único.** Una acción que se puede deshacer confirma con un solo mensaje breve. Si llega otro, reemplaza al anterior, pero nunca bajo el dedo: espera a que se levante.
- **Tras un toque, la columna no se mueve.** Una lectura nueva no reordena las tarjetas mientras alguien toca, y un toque justo después de un cambio se ignora 500 ms, para que nadie toque otra tarjeta sin querer.

## Cómo se usan
- Cada pieza se importa por su archivo (`@/components/ui/select`), sin archivo barril, para que Base UI solo llegue a las pantallas que lo usan.
- Los desplegables dentro de un `<dialog>` se montan en ese diálogo (ver `popup.ts`).
- Marca: el logo sale siempre de `BrandMark` y la letra de `font-sans` y `font-title` (esta última, Gilda Display, solo en la entrada y en el título de cada página desde 24 px).
- Colores: acción = azul noche relleno; enlace = bronce subrayado (el `ghost` del botón); seleccionado = azul pálido (`tint`) con negrita y marca; foco = anillo bronce; peligro = rojo.
