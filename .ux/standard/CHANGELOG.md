# Standard changelog

The version of the standard increases with every change to `.ux/standard/`. Reports record the version they were made against.

## [0.8.0] — 2026-12-17
- `components.md`: sección nueva «Tablero y página de un registro en el celular» y tres filas en la tabla de piezas: pestañas con columnas deslizables (de a una en el teléfono, las tres desde 1024 px), barra de acción fija abajo con una sola acción principal, y mensaje breve único (`single`, con tono `done` o `warning`), que nunca cambia bajo el dedo.
- `components.md`: el detalle del pedido sale de la lista de ventanas pendientes de «Página o ventana»: ya es una página (`/pedidos/<id>`). Quedan el detalle del caso y la ficha de la clienta.
- No cambia colores, marca ni tokens.
- Requested by: equipo (change `dispatch-board`) · Reason: la pantalla «Despacho» y la página del pedido necesitan estas piezas, y el dueño pidió que se vea bien en el celular y que no haya ventanas para ver información.

## [0.7.0] — 2026-12-17
- `components.md`: regla nueva «Página o ventana». Ver información va en una página propia; una ventana solo sirve para decidir algo que no se puede deshacer o que mueve dinero, o para una tarea corta. Nombra las tres pantallas que todavía no la cumplen.
- `components.md`: regla nueva «Armonía primero». Celular primero; los tamaños mínimos son secundarios frente a las proporciones y a los textos en una línea, con un piso de 24 px.
- `users.md`: primer perfil real, «equipo»: celular casi siempre, 3 iPhone y 2 Android.
- `config.yaml`: `input: both`, densidad compacta en el panel; `touch-target-platform` y `fitts-spacing` pasan a sugerencia y `oversized-ui` a mayor.
- ux-kit 0.2.1 (conocimiento y scripts) y modern-web-guidance 1.0.5. No cambia colores, marca ni tokens.
- Requested by: dueño · Reason: el detalle del pedido en una ventana es incómodo; casi todo el uso es por celular, y los mínimos rígidos daban controles grandes y textos en dos líneas.

## [0.6.0] — 2026-12-17
- Glosario de `users.md`: se suma «Dispositivo» (celular o computadora con una sesión abierta), con «equipo» como término que no se debe usar para esto: en el panel «equipo» es el personal. No cambia colores, marca ni tokens.
- Requested by: equipo (change `long-sessions`, diálogo «¿Salir del panel?» y avisos de la entrada) · Reason: el panel y la tienda ahora hablan de «salir de este dispositivo» y «salir de todos mis dispositivos»; sin glosario cada pantalla podía decirlo distinto.

## [0.5.0] — 2026-12-16
- **Marca definitiva:** paleta nueva del dueño, azul noche `#1F2A3C` (acción y texto), bronce `#8A5A2B` (enlace, foco, acento), bronce claro `#C9995F` (solo sobre azul noche) y beige `#E8E6DA` (seleccionado), con fondo marfil `#FAFAF7`. Reemplaza al rosa `#C7305A`/`#E63F6E`, a sus degradados y al violeta. `brand.md` explica cómo se distinguen acción, enlace, seleccionado, foco, aviso y peligro. La advertencia pasa a `#B45309`. Logo VS vectorizado (`brand/`: monograma, vertical y horizontal claro y oscuro, nombre, íconos, favicons), con reglas de uso en `brand.md` (versión por fondo, espacio libre, tamaño mínimo, qué no hacer; el título del banner es un dibujo). Letra de títulos: Gilda Display (paquete `@fontsource/gilda-display`), solo en la entrada y en el título de página desde 24 px. Fondos finales: `#FAF9F5` de trabajo, `#FFFFFF` tarjetas, tablas y campos, `#E8E6DA` solo franjas de marca; seleccionado `#E3E7EE`; borde `#7A8394`; texto atenuado `#566073`; éxito `#166534`; hover `#344662`. El foco lleva 2 px de separación. Se retiran el tacón, la lámina rosa y sus íconos (quedan en el historial).
- `brand.md`: letra (Inter variable local, tokens `font-sans` y `font-title`), escala, familia de íconos (Lucide en línea), fotos y temas (solo claro).
- `tokens.json`: nueva paleta, sombras (`control`, `card`, `brand`, `popover`, ahora en azul noche), `font-family.title`, tokens `link`, `focus`, `tint`, `brand-light` y fondos suaves de estado, con 22 pares de contraste verificados.
- Nuevo `components.md`: cuándo usar cada pieza del panel, variantes, tamaños, estados, espacios, radios y sombras.
- Requested by: dueño (change `panel-ui-kit`; marca definitiva) · Reason: marcadores sin completar, piezas sin documentar y marca nueva.

## [0.4.0] — 2026-12-16
- Marca real: la tienda se llama Vera Shoes. `brand.md` documenta el nombre, el concepto del ícono y el uso del logo; `brand/` guarda el ícono, el ícono de aplicación, el de perfil, el logo horizontal claro y oscuro, la versión de un color y la lámina original. No cambia colores ni tokens (los códigos de la lámina ya eran los de `tokens.json`).
- Requested by: dueño del negocio (lámina de marca; change `vera-shoes-brand`) · Reason: el nombre «Clic Moda SC» era el del proyecto y el favicon era el de Astro.

## [0.3.2] — 2026-12-15
- Glosario de `users.md`: se suman «Caso», «Tomar», «Devolver al agente», «Comprobante recibido», «Borrador», «Clientas» y «Agente» con los términos que no se deben usar. No cambia colores, marca ni tokens.
- Requested by: equipo (change `admin-orders-crm`, ux-check de las pantallas Casos, Clientas, Agente y Simulador) · Reason: el panel nuevo usa estas palabras y las specs de `whatsapp-channel`, `sales-agent` y `admin-orders-crm` las definen; sin glosario cada pantalla podía decirlas distinto.

## [0.3.1] — 2026-12-15
- Glosario de `users.md`: «Recojo» pasa de «Retirar el pedido en el almacén» a «Retirar el pedido en el showroom, que es el almacén». No cambia colores, marca ni tokens.
- Requested by: equipo (change `order-delivery`) · Reason: la tienda y el panel dicen «showroom» a la clienta; el glosario decía solo «almacén» y los dos términos se mezclaban (hallazgo M2 de ux-check de `web-order-flow`).

## [0.3.0] — 2026-11-12
- Glosario inicial en `users.md` (Modelo, Talla, Color, Agotada, Últimas unidades, Consultar por WhatsApp, Preguntar cuándo vuelve, Catálogo, Inventario, Imágenes, Principal, Recojo) con los términos que no se deben usar. No cambia colores, marca ni tokens. Los perfiles de usuarios siguen sin definir (piden una entrevista con el cliente).
- Requested by: equipo (ux-plan-review de `shop-catalog`, PLAN-08) · Reason: los textos de la tienda y del panel necesitan un vocabulario único.

## [0.2.0] — 2026-11-11
- Colores corregidos para cumplir WCAG AA (los 9 pares de contraste pasan): `text-muted` #8a7a84 → #6b5a64; `action` #e63f6e → #c7305a (con texto blanco: 3.96:1 → 5.25:1); `success` #16a34a → #15803d; `warning` #d97706 → #92400e; `danger` #dc2626 → #b91c1c; `border` pasa a ser el borde de controles (#8a7a84, 3.89:1) y se agrega `border-subtle` (#ede7e9) para lo decorativo.
- Nuevos: `brand` (#e63f6e, solo decorativo) y los primitivos `neutral.500` y `amber.800`. brand.md: color de acción, marca como texto y colores de estado.
- Requested by: equipo (ux-discover, por partes) · Reason: 5 pares de contraste fallaban; se adoptan los valores que el admin ya aplicaba y verificó.

## [0.1.0] — 2026-11-10
- Initial standard created by ux-init / ux-discover.
- Requested by: ux-init (automatic) · Reason: initial setup
