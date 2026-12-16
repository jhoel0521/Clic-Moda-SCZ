## 1. Estandar

- [x] 1.1 Completar `brand.md` (letra, escala, iconos, fotos, temas, info) y ampliar `tokens.json`
- [x] 1.2 Agregar `components.md` y registrar la version 0.5.0 en el `CHANGELOG`

## 2. Base

- [x] 2.1 Alias `@/`, `components.json`, dependencias con version exacta, `src/lib/utils.ts`, fuente Inter
- [x] 2.2 Tema en `global.css` (tokens, sombras, animaciones) y revisar el codigo de la CLI

## 3. Piezas

- [x] 3.1 Piezas de `src/components/ui/` (una por archivo) y quitar `ui.tsx`
- [x] 3.2 Desplegable y lista con buscador dentro y fuera de dialogos

## 4. Pantallas

- [x] 4.1 Reemplazar `SelectField` en sus seis usos y ajustar las pruebas
- [x] 4.2 Ordenar `src/components/` por area con `git mv`
- [x] 4.3 Pagina `/componentes` y enlace desde Configuracion

## 5. Marca y contrasena

- [x] 5.1 Paleta nueva (azul noche, bronce, beige), logo VS con `BrandMark`, Gilda Display en la entrada y los titulos de pagina
- [x] 5.2 Campo de contrasena con ojo (`password-input`) en la entrada del panel y en `/componentes`
- [x] 5.3 `docs/operacion.md`: quitar el boton «Cambiar contrasena» que no existe

## 6. Comprobacion (pendiente: la prueba unica final)

- [x] 6.1 Unitarias, lint, `astro check`, build; pruebas de navegador del panel
- [ ] 6.2 JavaScript por pantalla antes y despues; capturas a 360 y 1280 px
- [ ] 6.3 `ux-check` y `web-design-guidelines`
