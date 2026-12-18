# Resolución de la ronda 1

Los 43 hallazgos están corregidos en el plan: 0 bloqueantes, 0 mayores y 0 menores abiertos. No se tocó código. `openspec validate --all --strict` pasa.

| Hallazgo | Dónde quedó |
|---|---|
| DB-01, 02 | D7: reversa en orden, `CHECK`, tipos, índices e historial; 2.1 |
| DB-03, 04, 37 | D1 (`returnChange`); OD «Closed from the road», «Closed on the road with pairs», «Closed twice with other data»; AO «Close from the road», «Closed meanwhile by someone else» |
| DB-05 | D6; 4.1 y 4.2 |
| DB-06 | D3 (`ReturnRestockPort`), D6; OD «Staff see whether each returned pair is back in stock»; AO «A closed order says whether each pair is back in stock»; 2.6, 7.5 y 10.1 |
| DB-07 | D1 (`at`); OD «Retry after someone redid the step»; Risks |
| DB-08 | D1, orden de comprobaciones; 1.2 |
| DB-09, 10, 11, 39 | D5, tablas del contrato; D3, firma; OD «Only the name changes»; 3.1, 3.3 y 3.6 |
| DB-12, 13 | OD «Already on the road», «Only the city changes», «Reported twice»; AO «Order on the road»; D2 |
| DB-14, 15 | D3 y D4; DB «Too many orders» |
| DB-16 | Migration Plan, Risks; 10.1 y 11.2 |
| DB-17 | SAP, los dos requisitos; 9.2. El borrado a pedido va en su propio cambio |
| DB-18, 36 | SC, textos nuevos, «Step the shop does not know» y «The order page says how the order is delivered»; D13 |
| DB-19, 20, 21 | D9, D10 y D11; DB «Two whole cards», «iPhone edges»; AO «Short order», «Nothing left to do», «Keyboard open», «Message over the bar»; 5.2, 5.3 y 11.3 |
| DB-22 | D8, tabla de nombres, copiada en DB y AO |
| DB-23, 24, 25 | D10; DB «Request that never answers», «Finger never lifted», «Cards keep their place while the board refreshes» |
| DB-26, 27, 29 | D9 y D12; DB «Columns are not pages», «Only the visible column is reachable»; AO «From a case», «Opened in a new tab», «Customer no longer on that page» |
| DB-28 | D11; AO «Slow reading after an action» |
| DB-30 | DB «Terminal orders leave together», cuatro escenarios nuevos |
| DB-31, 32, 33, 41, 42 | `tasks.md` |
| DB-34, 35, 38, 40, 43 | OD «Changed when it is already packed»; DB «The most urgent order goes first»; D14; AO «Unsafe link»; glosario, frases devueltas y cita hasta 14 días |

Las correcciones de `comprobacion.md` se aplicaron junto con su hallazgo.

## Lo que respondió el dueño (2026-12-17)

- **Borrar datos a pedido:** «se borrar su nombre no lo registros de una venta. como un delte on null».
- **Textos:** el de un pedido cerrado «se ecucha muy raro»; pide «hacer ineneria e y p[sicologia de ventas».
- **Aparece uno de dos pares:** «hay que gestionar deboluciones. si ella quiere paga. hay 2 forma devolvemos el dinero o una nota de devlucion en nuestras cajas».

## Lo que se decidió con eso

- El borrado a pedido y las devoluciones son funciones nuevas y van en dos cambios propios. El de devoluciones se publica junto con este.
- Los textos de la tienda se escribieron de nuevo.

## Queda para cuando se construya

Un iPhone y un Android de verdad: barra de abajo, teclado, gesto de atrás y letra grande (11.3). No se puede comprobar leyendo.
