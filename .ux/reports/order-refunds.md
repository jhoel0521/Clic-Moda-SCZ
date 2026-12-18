# ux-check — order-refunds (devoluciones de dinero: panel y tienda)

- **Date**: 2026-12-17 · **Skill**: ux-check · **Standard version**: 0.8.0
- **Apps / platforms**: admin y shop / web (teléfono a 360 px, iPhone 15 a 393 px y computadora a 1280 px) · **Stack**: astro + react + tailwind-v4
- **Method**: scan.mjs sobre los 15 archivos de pantalla del cambio y sobre todo lo cambiado en `apps/admin` y `apps/shop` (79 archivos; 0 hallazgos ocultos de líneas sin cambios) · contrast.mjs · lectura del código · lista de ux-laws · 62 capturas con datos sembrados (nombres largos y montos de cuatro cifras) en Chromium 360 px, WebKit iPhone 15 y Chromium 1280 px · Candidates: 7 confirmados y resueltos / 0 reclasificados / 0 descartados

## Verdict: READY

| ❌ Blocker | 🟠 Major | 🟡 Minor | 💡 Suggestion | ❔ Unverifiable |
|---|---|---|---|---|
| 0 | 0 | 0 | 0 | 0 |

## Summary
Sin hallazgos abiertos. El bloque «Devolución» tiene una sola acción principal por tarjeta («Registrar devolución», a todo el ancho) y «No hay nada que devolver» queda abajo y separado. Las tres hojas abren arriba, con su título y su aviso a la vista, y el botón que confirma se alcanza deslizando en 360 px y en el iPhone. Las tablas de montos ya separan los miles como la tienda («Bs 1.280,00»). El texto de «volver un paso» se anuncia una sola vez.

## Archivos revisados
- Panel (comunes): `styles/global.css`, `components/agente/ChatSimulator.tsx` (r7).
- Panel: `components/pedidos/RefundSection.tsx`, `RefundDialog.tsx`, `OpenRefundDialog.tsx`, `VoidRefundDialog.tsx`, `OrderPage.tsx`, `ActionBar.tsx`, `OrderHistory.tsx`, `OrderSummary.tsx`, `OrdersBoard.tsx`, `RestockNote.tsx`, `ReturnDialog.tsx`.
- Tienda: `components/OrderStatusBlock.astro`, `pages/pedido/[id].astro`, `pages/privacidad.astro`, `pages/cuenta/pedidos.astro`.

## Cambios de esta revisión (resueltos)
### [r1] El paso que vuelve se anunciaba dos veces — resuelto (era major: WCAG 4.1.3, lectura repetida)
Al volver un paso, «A-0012 volvió a …» salía en el mensaje breve (`role="status"`) y en el `<p class="sr-only" role="status">` de `OrderPage.tsx`. Ahora `useStepBack` (`useOrderActions.ts`) deja vacío el texto oculto y solo el mensaje breve lo dice; el foco sigue pasando a la acción siguiente. Lo visible no cambia. Pruebas: `OrderPage.test.tsx` y `ActionBar.test.tsx` comprueban que el texto aparece una sola vez.

### [r2] Montos de cuatro cifras sin separador de miles en el panel — resuelto (coherencia entre pantallas, WCAG 3.2.4 / Nielsen H4)
El panel decía «Bs 1280,00» y la tienda «Bs 1.280,00» para el mismo pedido. `money()` de `lib/orders.ts` ahora agrupa los miles con punto, igual que `formatBs` de la tienda. El campo del monto sigue sin puntos para editarlo cómodo (`parseMoney` acepta las dos formas). Prueba nueva en `lib/orders.test.ts`.

### [r3] Las hojas largas abrían desplazadas hasta abajo — resuelto (Peak-End / prevención de errores)
El foco inicial va a «Volver» (D7) y el navegador llevaba la vista hasta él: en 360 px y en el iPhone, «Registrar devolución» y «Cerrar con devolución» abrían sin su título ni el aviso «Primero devuelve el dinero y después regístralo: esta pantalla no envía nada.». `lib/modal.ts` enfoca sin mover la vista y vuelve la hoja arriba (también en el cuadro siguiente, porque WebKit la mueve después). El foco sigue en «Volver».

### [r5] «No hay nada que devolver» metido hacia la derecha — resuelto (aesthetic-consistency)
El enlace heredaba el relleno lateral del botón (`px-5`) y su texto quedaba 20 px más adentro que el resto de la tarjeta, con 8 px de margen extra encima. Ahora lleva `pl-0` (alineado con el texto y los botones) y `mt-1`: 16 px de caja lo separan de la acción de arriba (fitts-spacing para acciones opuestas). Comprobado en 360 px, iPhone 15 y 1280 px.

### [r6] Hueco doble en la página del pedido de la tienda — resuelto (spacing-scale)
Entre «Actualizar estado» y los pares había 40 px en vez de 20: el bloque de pago (`data-live="pay"`, `PayCta.astro`) queda vacío en un pedido pagado o cerrado, pero ocupaba un lugar de la columna y sumaba un segundo `gap-5`. No es intencional: ninguna spec pide ese espacio. Ahora lleva `empty:hidden` (el HTML del bloque vacío no tiene ni espacios, comprobado) y vuelve a aparecer solo cuando la lectura en vivo le pone contenido.

### [r4] Imágenes sin tamaño — resuelto (Core Web Vitals, sugerencia del escáner)
Las miniaturas de `OrdersBoard.tsx`, `OrderSummary.tsx` y `despacho/DispatchCard.tsx` llevan `width` y `height` iguales a su tamaño.

### [r7] Un toque justo debajo de un campo se perdía en el teléfono — resuelto (era major: Nielsen H3/H5, el botón no responde)
Con el foco en un campo, `global.css` escondía la barra de la acción y el menú inferior con `display: none`. Al tocar un botón que quedaba en la franja de abajo («Crear chat» del simulador, «Subir imagen», una fila del inventario), el foco salía del campo, el menú volvía en ese mismo instante bajo el dedo y el clic se iba al `body`: el formulario no se enviaba. Las pruebas e2e lo mostraron a 360 px y en el iPhone. Ahora se esconden con `visibility: hidden` al instante y vuelven 0,3 s después de salir del campo (`transition: visibility 0s linear 0.3s`), así que el toque termina antes. Con el teclado abierto siguen sin verse, y las casillas no cuentan, como antes. Prueba nueva en `styles/global.test.ts`.

## ✅ What passes
- fitts (touch-target-platform): «Registrar devolución», «Pedirle su QR», «Corregir», «No hay nada que devolver» y los botones de las hojas miden 48 px de alto; cada opción de las hojas se toca en toda su fila (44 px o más).
- fitts (fitts-spacing): 12 px entre botones; «No hay nada que devolver» va separado de la acción principal.
- fitts (fitts-reach): el botón que confirma queda en la zona del pulgar, al final de la hoja, sobre la zona segura del iPhone.
- hick (hick-options / primary-action-competition): una acción principal por bloque; con dos devoluciones, principal solo en la más antigua y «Pedirle su QR» una sola vez; dos o tres opciones por grupo.
- hick (hick-steps): la hoja más larga («Registrar») tiene tres campos.
- jakob: hojas, pestañas y mensajes iguales a «Despacho» y «Pedidos»; casillas y opciones de `components/ui/`, sin controles nativos nuevos.
- miller: la fila de «Por devolver» suma un solo dato en una línea («Por devolver Bs 1.280,00 · hace 4 días»).
- peak-end: al registrar, el bloque dice «Devuelto…»; para la clienta, «Te devolvimos Bs 1.280,00 el 17/12.» y «Gracias por tu confianza…».
- Textos largos: «María Fernanda Gutiérrez Villarroel» y nombres de 45 letras se parten en líneas sin cortarse ni salirse a 360 px; las pestañas ocupan tres filas a 360 px sin cortar nombres.
- Estados: vacío («No hay dinero por devolver»), por devolver, devuelto, devuelto con menos (con su nota), quitado («No había nada que devolver»), dos a la vez, en camino con un par devuelto (tienda).
- Tokens: solo tokens del tema; 0 colores, tamaños o valores sueltos.
- Contraste (contrast.mjs): `warning` #b45309 sobre `surface` 5,02:1 y `muted` #566073 6,33:1, ambos AA; el aviso «hace 4 días» lleva icono, no solo color.

## ❔ To verify
Ninguno.

## Standard drift
Ninguno: el escáner no encontró valores sueltos ni repetidos fuera de `tokens.json`.

## Next step
Ninguno.
