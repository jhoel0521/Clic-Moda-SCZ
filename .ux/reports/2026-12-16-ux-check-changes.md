# ux-check: cambios de marca, panel y filtros (2026-12-16)

Alcance: todo lo cambiado en apps/shop y apps/admin (218 archivos). Estándar: ver `.ux/standard/CHANGELOG.md`.

Veredicto: 0 bloqueantes, 0 mayores, 0 menores reales.

El escáner dio 11 bloqueantes, 23 mayores y 5 menores como candidatos. Se abrió cada uno y todos son falsos positivos:

- WEB-IMG-ALT: cadenas de pruebas (`<img src=x onerror=...>`), comentarios y expresiones regulares, no imágenes.
- WEB-ICON-NAME: `IconButton` recibe `label` (nombre accesible); el botón de MovementTypesBoard contiene el texto de `TypeSummary`.
- WEB-INPUT-LABEL / AUTOCOMPLETE: la etiqueta llega por la propiedad `label` de `Field`, `Select` y `AccountField`; comentarios; el `<select>` de orden no es un dato personal.
- PRJ-PALETTE: colores literales de muestras de producto (datos), derivación de paleta y vistas previas; no son estilos.

Corregido por la revisión visual: «Ver» y el número pegados en el botón del panel de filtros, etiquetas de talla en dos líneas, enlaces pegados al texto en Entrar, desalineación de «Buscar», título de la portada tocando los zapatos, color suave gris, formulario de Configuración estrecho en el panel.

Lista de leyes UX: Fitts (objetivos de 44 px en teléfono, comprobado en pruebas de navegador) y Hick (casillas por grupo, un solo CTA primario) cumplidas.
