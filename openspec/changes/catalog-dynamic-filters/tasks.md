## 1. Dominio

- [x] 1.1 `color-family` (familia y clave de color) con pruebas
- [x] 1.2 `price-brackets` (tramos y lectura de `price`) con pruebas
- [x] 1.3 `catalog-criteria` y `catalog-facets` (`computeFilters`) con pruebas
- [x] 1.4 Puerto `PublicCatalogReader`: `list` con criterios y `filters(criteria)`

## 2. Adaptadores

- [x] 2.1 Lector SQL: filtros de la misma variante por parametro y `filters` en una consulta
- [x] 2.2 Lector en memoria con la misma semantica
- [x] 2.3 Contrato compartido de pruebas (filtros dinamicos) para ambos lectores

## 3. Aplicacion y HTTP

- [x] 3.1 Consultas y casos de uso (`ListPublicCatalogQuery`, `ListPublicFiltersQuery`, formato de dinero)
- [x] 3.2 DTO y controlador: parametros repetibles, `price` validado (400), `/filters` con los mismos filtros
- [x] 3.3 Adaptar al agente de ventas

## 4. Pruebas finales (se corren una sola vez, al final)

- [x] 4.1 Ejecutar unitarias, e2e en serie, lint y build
- [x] 4.2 Ejecutar la prueba de rendimiento (`public-catalog-filters-perf`) y anotar el tiempo; si pasa de 100 ms, mejorar (2026-12-16: mediana 46,9 ms y p95 53,1 ms con 500 modelos y 4.000 variantes)
