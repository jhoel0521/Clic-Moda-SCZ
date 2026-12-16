# Revisión de UX — tienda, change customer-accounts

- **Fecha**: 2026-12-15 · **Skill**: ux-check · **Versión del estándar**: 0.3.0
- **Apps / plataformas**: shop (web, móvil primero) · **Stack**: astro + tailwind-v4
- **Método**: `scan.mjs` (25 archivos, 0 hallazgos) y lectura del código · Candidatos: 1 confirmado / 0 reclasificados / 0 descartados
- **Alcance**: `pages/cuenta/**`, `privacidad.astro`, `AccountField`, `AccountInvite`, `AccountNavLink`, `AccountUnavailable`, `SaveToListForm`, `AccountLayout`, `carrito.astro`, `pedido/[id].astro`, `p/[slug].astro`, `Pagination`, `ProductCard`, `StoreHeader`, `StoreFooter`.

## Veredicto: LISTO CON NOTAS

| Bloqueante | Mayor | Menor | Sugerencia | No verificable |
|---|---|---|---|---|
| 0 | 0 (1 corregido) | 0 | 0 | 2 |

## Resumen
El escáner no marcó nada en los 25 archivos. La lectura encontró una separación de 4 px entre dos enlaces de 48 px en `/cuenta/entrar` (Fitts); se corrigió a 8 px. Todos los controles usan `min-h-12` (48 px), los formularios funcionan sin JavaScript y cada pantalla tiene una sola acción principal. Las medidas en navegador se hicieron el 2026-12-15 (ver «Medidas»).

## Hallazgos
### [UX-1] Separación de 4 px entre «Ver el catálogo» y «Escribir a la tienda» — mayor, CORREGIDO
- **Dónde**: `apps/shop/src/pages/cuenta/entrar.astro` (sección de ayudas).
- **Regla**: `fitts-spacing` · Fitts. **Evidencia**: `gap-1` entre dos párrafos con enlaces de 48 px.
- **Arreglo aplicado**: `gap-2` (8 px).

## ✅ Lo que cumple
- Fitts: botones y enlaces de `min-h-12`; «Quitar de mi lista» a 8 px de la tarjeta y fuera de su enlace; «Cerrar sesión» separado 24 px; en `datos` los dos formularios van a 24 px.
- Hick: ninguna pantalla pasa de 7 opciones; una acción principal por pantalla (entrar, crear, perfil, datos, confirmar); «Guardar en mi lista», «Crear cuenta» y «Entrar con Google» son secundarias con borde.
- Jakob: `autocomplete` correcto (`email`, `current-password`, `new-password`, `name`, `tel`), «Cuenta» con icono de usuario.
- Miller: el WhatsApp se muestra agrupado (`7123 4567`); los pedidos se paginan de a 20.
- Peak-End: «Contraseña cambiada» y «Datos guardados» con `role="status"`; la invitación va después de la acción principal.
- Estados: API caída (`AccountUnavailable` con «Reintentar»), listas vacías con siguiente paso, errores junto a su campo con `aria-describedby`.
- Tokens: solo clases del tema (`brand`, `muted`, `danger`, `line`); sin colores literales.

## Medidas en el navegador (2026-12-15)
`apps/shop/e2e/controls.spec.ts` (Chromium con `isMobile`, API real), a 360 y 390 px, en `/cuenta/entrar`, `/cuenta/crear`, `/cuenta`, `/cuenta/perfil`, `/cuenta/datos`, `/cuenta/pedidos`, `/cuenta/deseos` (con sesión creada en la prueba) y `/p/<slug>` con sesión: `scrollWidth` igual al ancho, ningún control de menos de 44 px y ningún par de vecinos a menos de 8 px. La cabecera en teléfono («Header on a phone») se midió en todas ellas.
- Hallazgo corregido: «política de privacidad» en `/cuenta/crear` medía 37 px de alto; ahora es `inline-block min-h-11 py-3` (44 px).
- Hallazgo corregido: en la cabecera la lupa y «Cuenta» estaban a 4 px; ahora 8 px (`gap-2`).
- Zona de alcance de «Guardar en mi lista» (`fitts-reach`): en el detalle con sesión, con la barra fija inferior, el botón queda al menos 8 px por encima de la barra y sin taparse al llegar al final de la página.

## ❔ Por verificar
Solo en un teléfono real o con lector de pantalla: el alcance del pulgar con una mano (la prueba mide posición, no comodidad) y cómo un lector de pantalla anuncia «Guardar en mi lista».

## Desvío del estándar
Ninguno. `inventory` solo trae dos valores arbitrarios (`3rem`, `1200px`), ya existentes.

## Siguiente paso
Ninguno pendiente en la tienda.
