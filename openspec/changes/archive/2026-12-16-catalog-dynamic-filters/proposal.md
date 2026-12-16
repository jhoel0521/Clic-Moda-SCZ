## Why

Los filtros del catalogo son un solo valor por grupo y `/filters` devuelve listas fijas sin conteos. El dueno pidio filtros como los de cualquier ecommerce: casillas por grupo, con la cantidad al lado de cada opcion y que se ajusten a lo que la clienta ya filtro. Eso exige que la API acepte varios valores por grupo (talla, categoria, color, precio), que talla, color, precio y disponible se cumplan en la misma variante, y que `/filters` cuente modelos con los filtros de los otros grupos.

## What Changes

- `GET /public/catalog` y `GET /public/catalog/filters` aceptan los mismos filtros, repetibles: `category`, `size`, `color`, `price=<min>-<max>` (Bs), `available`, `q`. Un solo valor sigue funcionando.
- **BREAKING** (solo para la tienda, que se adapta al mismo tiempo): `GET /public/catalog/filters` ahora responde `{ total, categories, sizes, colors, prices, availableCount }` con conteos de modelos; `sizes` deja de ser una lista de textos.
- Talla, color, precio y disponible se cumplen en la misma variante; `available` deja de mirar el producto entero.
- El color (texto libre) se agrupa por familia: la primera palabra si es un color base conocido.
- Los tramos de precio se calculan del catalogo publicado completo (uno por precio si hay 5 o menos; si no, hasta 5 tramos redondos).
- El agente de ventas sigue buscando por talla; ahora "talla y disponible" se cumple en la misma variante.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `public-catalog`: filtros repetibles y de la misma variante, `/filters` dinamico con conteos, color por familia, tramos de precio y cache por consulta.

## Impact

- `services/api/src/catalog`: dominio (`color-family`, `price-brackets`, `catalog-facets`, `catalog-criteria`), puerto `PublicCatalogReader` (`list` y `filters(criteria)`), lector SQL y lector en memoria, casos de uso, DTO y controlador HTTP.
- `services/api/src/agent/infrastructure/catalog/catalog-lookup.adapter.ts`: usa la nueva consulta con listas.
- `apps/shop` consume el nuevo contrato (lo hace otro agente).
- Sin migraciones: no cambia el esquema.
