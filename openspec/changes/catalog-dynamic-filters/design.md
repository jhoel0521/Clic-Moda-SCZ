## Context

El listado filtra por una categoria, una talla y texto, y `available` mira el producto entero mientras `size` mira otra variante aparte (un par 36 agotado y un par 37 disponible pasaban "36 + disponible"). `/filters` devuelve categorias con conteo y una lista de tallas.

## Lo que dijo el dueno (2026-12-16)

- «en los filtros en los catalogos jamas un ecommerce usa select, siempre usan check. dinamicos que se ajustan a lo que estoy filtrando».
- Sus tres ejemplos: casillas por grupo; la cantidad al lado de cada opcion («Azul (5)»); grupos de genero, talla, color y precio.

## Lo decidido por el equipo

- **Mismos filtros en listado y `/filters`**, repetibles en la URL; el `total` de ambos coincide siempre.
- **Dentro de un grupo se suma, entre grupos se cruza; talla, color, precio y disponible en la misma variante** (un unico `EXISTS` sobre la variante en SQL).
- **`count` son modelos.** El conteo de cada opcion aplica los filtros de los otros grupos, no el propio; `total` aplica todos. Se devuelven todas las opciones del catalogo publicado, tambien con 0; la tienda decide cuales esconder.
- **Orden estable**, independiente de los filtros: categorias por nombre, tallas por numero, colores por cantidad en el catalogo y luego nombre, precios de menor a mayor.
- **Color por familia**, funcion pura de dominio: sin mayusculas, tildes ni espacios de mas; si la primera palabra es un color base conocido la familia es esa palabra, si no el texto completo. `key` es un slug sin tildes y `name` conserva la tilde. Sin color no hay opcion. Se anadieron a la lista pedida: crema, turquesa, violeta, guinda, coral, bronce, salmon, durazno y champagne.
- **Tramos de precio** del catalogo publicado completo: con 5 precios distintos o menos, uno por precio; con mas, hasta 5 tramos de ancho redondo (1, 2, 5, 10, 20, 50... Bs), cada uno de `[limite, siguiente - 0,01]`, el ultimo hasta el limite superior; un tramo vacio se funde con el anterior. Un `price` mal escrito responde 400.
- **El genero no esta**: no existe en el modelo de datos (ni categoria ni atributo), asi que no hay grupo de genero; se agrega cuando exista el dato.
- **Calculo de los conteos en el dominio.** `filters` lee en UNA consulta todas las variantes activas de los modelos publicados (con el stock) y `computeFilters` (funcion pura) cuenta; el lector SQL y el de memoria comparten esa logica. El listado, que si necesita paginar, filtra en SQL; el contrato compartido de pruebas comprueba que ambos coinciden. El color pedido se resuelve a los textos reales de la base (una consulta de `DISTINCT color`, solo si se filtra por color).
- **Sin N+1 y todo valor por parametro SQL**; el filtro de precio y de color usan `BETWEEN`/`ANY` con parametros.
- **Cache**: la cache HTTP (`Cache-Control` 15 s y `ETag` del cuerpo) es por URL, asi que la consulta ya forma parte de su clave; no hay cache propia en el servidor.
- **Maximo 20 valores por grupo**; mas es 400.

## Risks / Trade-offs

- `/filters` lee todas las variantes publicadas en cada llamada (4.000 filas medidas en la prueba de rendimiento); si el catalogo crece mucho habra que pasar el conteo a SQL.
- `available` cambia de significado (de producto a variante): es el comportamiento esperado, pero cambia resultados con productos que tienen solo algunas tallas agotadas.
- El contrato de `/filters` rompe al cliente anterior; la tienda se adapta en el mismo lote.
