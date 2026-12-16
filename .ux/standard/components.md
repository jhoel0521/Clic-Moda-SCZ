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
| Diálogo (`dialog`) | Decisión bloqueante o tarea corta. Nunca apilado | `center` (preguntas) y `sheet` (hoja inferior en el teléfono, formularios) | abierto; el foco empieza en `data-safe` (la opción segura) | `rounded-3xl`, `shadow-popover`, relleno 20 |
| Etiqueta (`badge`) | Estado corto de un registro | `success`, `warning`, `danger`, `brand`, `neutral` | único | px 10, py 4, 12 px, `rounded-full` |
| Tarjeta (`card`) | Agrupa un registro o un bloque | única | única | `rounded-2xl`, borde `line`, `shadow-card`; relleno 16 (24 en pantallas anchas) |
| Aviso (`alert`) | Estado de la página que no desaparece solo | `error`, `warning` (`role="alert"`), `success`, `info` (`role="status"`) | único | `rounded-2xl`, relleno 16, ícono + texto |
| Estado vacío (`empty`) | Primer uso o sin resultados: qué va aquí y qué hacer | ícono en círculo `tint` de 56 px | único | relleno 24 x 40 |
| Pestañas (`tabs`) | Cambiar de vista dentro de una pantalla (no navegar entre pantallas) | lista con subrayado; pestañas de 48 px | normal, hover, activa (`action`, negrita, subrayado), foco | gap 4 |
| Menú (`menu`) | Acciones de una fila («⋯» con nombre accesible) | elementos con ícono; `danger` para borrar | normal, abierto, resaltado, deshabilitado | igual que la lista |
| Tabla (`table`) | Datos con varias columnas comparables | `Th` y `Td`, `numeric` a la derecha con cifras de ancho fijo | normal | `rounded-2xl`, desplazamiento horizontal dentro de la caja |
| Esqueleto (`skeleton`) | Carga de 1 a 10 s con la forma del contenido | libre por clase | pulso (apagado con «reducir movimiento») | `rounded-xl` |
| Mensaje breve (`toast`) | Confirmar una acción (6 s, con «Deshacer» opcional) | único | se queda con cursor o foco encima | `rounded-2xl`, `shadow-popover`, fondo `text` |

## Cómo se usan
- Cada pieza se importa por su archivo (`@/components/ui/select`), sin archivo barril, para que Base UI solo llegue a las pantallas que lo usan.
- Los desplegables dentro de un `<dialog>` se montan en ese diálogo (ver `popup.ts`).
- Marca: el logo sale siempre de `BrandMark` y la letra de `font-sans` y `font-title` (esta última, Gilda Display, solo en la entrada y en el título de cada página desde 24 px).
- Colores: acción = azul noche relleno; enlace = bronce subrayado (el `ghost` del botón); seleccionado = azul pálido (`tint`) con negrita y marca; foco = anillo bronce; peligro = rojo.
