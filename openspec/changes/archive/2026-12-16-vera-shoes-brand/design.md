## Context

La tienda dibuja su nombre con `StoreBrand.astro` (la primera palabra en tinta, el resto con el color de marca, en mayusculas) y el panel escribe «Clic Moda» fijo. La lamina de marca muestra «Vera Shoes» en Inter Bold con «Shoes» en rosa, sin mayusculas, y el icono a la izquierda.

## Decisions

- **Icono con trazos, no calco.** Dos trazados de trazo 36 con puntas y uniones redondeadas (zapato abierto y cursor cerrado) sobre un lienzo de 910 x 765; se superpuso a la lamina hasta calzar. Una sola definicion sirve a todas las variantes.
- **Colores de los tokens.** Los codigos escritos en la lamina (#c7305a, #e63f6e, #ff6b96, #24151c, #fff9fb) mandan sobre los pixeles de la imagen.
- **Favicon sin cursor.** A 16 y 32 px el cursor se empasta; el favicon y las entradas de 16 y 32 del ICO usan el zapato con trazo grueso; la de 48 y el icono de pantalla de inicio llevan el cursor.
- **El icono sigue la paleta configurada.** En la cabecera el SVG se dibuja en linea con `currentColor` y la clase de color de marca, de modo que cambia cuando el Gerente cambia el color primario. Es decorativo (`aria-hidden`) porque el nombre ya esta escrito al lado.
- **Sin saltos de diseno.** El icono tiene ancho y alto fijos (los de la altura de la linea del nombre) y la cabecera conserva `min-h-14`/`lg:min-h-16`; el nombre sigue recortandose con puntos suspensivos.
- **Nombre en la tienda.** Sigue saliendo de la configuracion. Se quitan las mayusculas forzadas para que «Vera Shoes» se vea como en la lamina; la division en dos tonos se mantiene.
- **Nombre en el panel.** Sigue escrito fijo, como antes (es el nombre del producto para el equipo, y la pantalla de entrada no consulta la configuracion).
- **Texto del logo horizontal.** Los SVG del logo usan texto vivo con la familia Inter y respaldo del sistema; el arte final con el texto convertido a curvas queda pendiente de tener el archivo de la fuente.

## Risks / Trade-offs

- Las instalaciones con configuracion guardada conservan su nombre: hay que guardar «Vera Shoes» desde Configuracion o reiniciar la base de demostracion.
- Cambiar la semilla obliga a actualizar pruebas que la citaban literal.
