## Why

El dueno probo el panel y dijo que los desplegables nativos (`<select>`) son horribles; pidio un catalogo de componentes de uso libre, bien organizado y con estilos, y que se vea cuidado. Hoy todas las piezas del panel viven en un solo archivo (`ui.tsx`), no hay una pagina donde verlas juntas y `brand.md` y `tokens.json` tienen la tipografia, los iconos y los temas sin completar. El dueno eligio shadcn/ui (variante Base UI, licencia MIT).

## What Changes

- El panel adopta shadcn/ui con Base UI y adapta su tema a los tokens propios (`apps/admin/src/styles/global.css`): ningun color suelto ni gris por defecto.
- `src/components/ui.tsx` se divide en `src/components/ui/`, un archivo por pieza con sus variantes (boton, boton de icono, campo, area de texto, desplegable, lista con buscador, casilla, opcion, interruptor, dialogo, etiqueta, tarjeta, aviso, estado vacio, pestanas, menu, tabla, esqueleto de carga y mensajes breves).
- Los seis usos de `SelectField` pasan al desplegable nuevo (teclado completo, buscador desde 11 opciones, objetivo tactil de 48 px, texto de 16 px, funciona dentro de dialogos).
- Las pantallas de `src/components/` se ordenan en carpetas por area con `git mv`.
- Pagina de muestra `/componentes` (con sesion, fuera del menu, enlace discreto desde Configuracion) con todas las piezas, variantes y estados.
- `.ux/standard`: se completan los marcadores de `brand.md`, se amplia `tokens.json` (sombras, tamanos, fondos suaves de estado, familia de iconos) y se agrega `components.md`; registro en el `CHANGELOG` (0.5.0).
- Fuera de alcance: redisenar pantallas (el dueno aprueba antes la muestra), cambiar reglas de negocio, la tienda.

## Capabilities

### New Capabilities

- `admin-ui-kit`: catalogo de piezas de interfaz del panel, su organizacion, su tema y la pagina de muestra.

### Modified Capabilities

Ninguna.

## Impact

- `apps/admin`: dependencias nuevas (`@base-ui/react`, `class-variance-authority`, `clsx`, `tailwind-merge`, fuente Inter), `components.json`, alias `@/`, `src/components/**`, `src/pages/componentes.astro`, `src/styles/global.css`, pruebas unitarias y de navegador.
- `.ux/standard`: `brand.md`, `tokens.json`, `components.md`, `CHANGELOG.md`.
- JavaScript por pantalla: Base UI solo entra a las islas que usan desplegables, menus o pestanas.
