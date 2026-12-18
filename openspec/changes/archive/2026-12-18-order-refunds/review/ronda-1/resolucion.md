# Resolución de la ronda 1

Los 38 hallazgos están corregidos en el plan: 0 bloqueantes, 0 mayores y 0 menores abiertos. No se tocó código ni se corrió ninguna prueba. `openspec validate order-refunds --strict` pasa, con los dos avisos de siempre: `dispatch-board` todavía no está archivado.

Se comprobó con un script, no a ojo:

- Las 46 descripciones de requisito miden 500 caracteres o menos. La más larga es OD «Each order keeps its delivery history», con 500.
- Los 46 requisitos están citados en una tarea, y cada escenario que una tarea nombra existe.
- No quedan «Devolver dinero», «Dejar por devolver», «Quitar devolución», «No debes dinero», «te lo devolvemos completo», `radio-group` ni la spec `customer-order-history`.

| Hallazgo | Dónde quedó |
|---|---|
| OR-01 | D2 (registrar, corregir y quitar con `key`), D4 (cuerpos, `no`, `at`), D6 (`last_key`), D7 y D9; OR «Opening a refund twice leaves one», «Two people never register the same refund unnoticed», «A wrong registration goes back to due» y «A refund without money to give back is voided», con siete escenarios nuevos; 1.3, 2.4, 3.9, 6.3 y 6.4 |
| OR-02 | D2 (`order-confirm.ts`) y D9; OR «A payment on a closed order is due back», dos escenarios nuevos; OL «Confirming the payment in other states», requisito nuevo en el delta; 1.4 |
| OR-03 | D6 (relleno y reversa), D9 y «Migration Plan»; OR «Orders closed before this change owe their money»; 2.2, 8.1 y 9.2 |
| OR-04 | D9; AO «With an open problem»; 6.4 |
| OR-05 | D5 y Risks; AO «Pair still being added» y «Pair not added»; 6.3 |
| OR-06 | D4 (`PublicOrderView`) y D8; WC «The public order view carries no personal data»; SC «The order page says where her money is»; 3.5 y 3.6 |
| OR-07 | D4 (`OrderDispatchData`, `outUnits`); 3.3 |
| OR-08 | D2 y D4 (`REFUND_NOT_FOUND`); 3.1 |
| OR-09 | D4: errores por ruta, cuerpos `nullish`, `kind` y `refundDue` para Despacho; DK «Row read by Dispatch»; 3.1 y 3.6 |
| OR-10 | OR «Refund notes never leave the staff routes» |
| OR-11 | AO «Each order has its own page», «The page keeps one main action within reach» y «A delivery step is marked from the order page»; OD «Returned pairs go back to stock once». Los cuatro, copiados enteros de `dispatch-board`, con un escenario nuevo cada uno; 1.4, 6.1 y 6.4 |
| OR-12 | OD: tres descripciones, ahora de 480, 486 y 500 caracteres |
| OR-13 | D3 (subconsultas, orden del grupo y resta del tablero); DK «Refund group»; 2.5 |
| OR-14 | D6 (`ON DELETE CASCADE`); 2.2 |
| OR-15 | Contexto y D7: se usa `Option`. La tarea 5.2 se borró |
| OR-16 | D7, tabla de textos de cada 409; AO «Already registered», «Corrected meanwhile», «It had been removed meanwhile» y «Already given back»; 6.1 |
| OR-17 | D7 y D9; AO «The order page has a refund block» («Two refunds at once»); 6.1 y 6.7 |
| OR-18 | D7 (`unitsLeft`, una casilla por par, un solo motivo); AO «Line of two pairs» y «Cancelled order with a payment»; 5.1, 6.2, 6.4 y 6.5 |
| OR-19 | D7 (botones apilados, `parseMoney`, teclado del monto); 5.1 |
| OR-20 | D2 y D9; OR «Money can be given back for another reason», tres escenarios nuevos; AO «A refund is registered from the page» («Rebate or two parts»); 1.2, 1.3 y 6.3 |
| OR-21 | D1 y D8; SC, los dos requisitos de la devolución, sin «completo» |
| OR-22 | D8 (tipos y firmas); 7.1 |
| OR-23 | SAP «The privacy page names the refund data»; 7.3, con los tres textos |
| OR-24 | «Anotar dinero por devolver» en todo el plan; AO «What each role sees on the Orders screen», «Money is given back without closing the order» y «A refund can be corrected or removed»; D7 |
| OR-25, 26, 27 | `tasks.md`: archivos que faltaban, firmas de `Order`, textos de los 422 y siete tareas partidas. Quedó numerado de corrido: 36 tareas |
| OR-28 | «Mis pedidos» no lleva devoluciones. Se borró su spec y su requisito de SC; salió de la propuesta y de las tareas |
| OR-29 | D6 (`CHECK` del medio, de las notas y de `opened_by`); OR «The database keeps the rule» |
| OR-30 | D5 (`refundNo` puede faltar); 4.1 |
| OR-31 | D4 (claves prohibidas); 3.5 |
| OR-32 | AO «What each role sees on the Orders screen» («Dispatch reads a refund») |
| OR-33 | D4 y D7 (`serverNow`); DK «Server time»; AO «Phone clock is wrong»; 3.4, 5.1 y 6.6 |
| OR-34 | D9 y Risks; AO «Order still to be prepared» |
| OR-35 | Risks |
| OR-36 | Propuesta; «Palabras de este documento» |
| OR-37 | 3.1, 6.5, y la capa de 3.7 a 3.9 |
| OR-38 | AO «Nothing pending» y «Ask for her QR»; D7 |

## Lo que cambió frente al informe

Son los cinco puntos de `comprobacion.md`, más tres ajustes al aplicar.

- **OR-03.** La tienda y el panel se publican juntos, después de la API, y el equipo revisa «Por devolver» enseguida. `dispatch-board` no deja publicar el panel antes. El riesgo que queda está en Risks.
- **OR-01.** `last_key` guarda solo el último intento. El caso de dos correcciones seguidas se acepta y está en Risks.
- **OR-06.** La vista pública con devoluciones es un tipo nuevo, `PublicOrderView`. La lista de la cuenta sigue con `PublicOrderResult`.
- **OR-04.** D9 suma «Se cerró el pedido equivocado».
- **OR-14.** La prueba «borrar un pedido borra su historial» de `dispatch-board` tiene que fallar por el mismo motivo. Se arregla allá, al correr sus pruebas.
- **OR-02.** D9 suma qué hacer si se confirma un pago de un cancelado cuya devolución se quitó: el caso vuelve y se cierra al corregirla y registrarla o quitarla otra vez.
- **OR-34.** El texto queda «Si el almacén ya lo está empacando, avísale.», sin «por el chat del equipo»: ese chat no existe.
- **OR-28.** El plan nombra «Mis pedidos» tres veces en `design.md`, solo para decir que no cambia, y una en SC, en un escenario que viene de `dispatch-board`.

## Decisión D-1

Queda la opción A: el par que se marca «Vuelve a la venta» se suma solo al inventario, igual que en el cierre. Está en «Lo que se decidió en este plan» de `design.md`.

## Lo que no se comprobó

- Ninguna prueba, `tsc`, lint ni Docker: la computadora está ocupada.
- Las citas de código que el informe marca «no comprobado» y que no están en `comprobacion.md`.
