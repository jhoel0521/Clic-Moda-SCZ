# Resolución de la ronda 2

Los 29 hallazgos de `consolidated_review_report.md` (0 bloqueantes, 6 mayores y 23 menores) se comprobaron uno por uno en el plan y en el código. Los 29 eran ciertos y los 29 están corregidos. No queda ninguno abierto ni se bajó una severidad para cerrarlo.

En once, el arreglo del informe se quedaba corto o abría otra falla. La última columna dice qué se cambió.

OD es `order-delivery`, AO `admin-orders` y DB `dispatch-board`.

| R2 | Dónde quedó | Cambio frente al informe |
|---|---|---|
| 01 | D1, D5, OD «Required data sent as null», 1.4, 3.3 | Lo ajeno al modo no se mira: un recojo con una dirección mal escrita se guarda, como hoy. Cada campo sale una sola vez. El 422 se lanza dentro de `modify`, para que no se guarde nada |
| 02 | D11, 7.1, 7.6, 7.7 | El `grep` del informe encontraba la palabra «pedido» de `lib/orders.ts:143`; se afinó |
| 03 | D9, 6.3 | Una sola medida de «detenido», 200 ms, sin `scrollend`. `inert` no cambia con cada toque, solo al desplazarse |
| 04 | D11, AO «Keyboard open» y «Checkbox touched», 5.3, 11.3 | El oyente del teclado solo actúa en el teléfono, tras una bajada de más de 150 px y sin zoom: así no quita el foco al ampliar la página |
| 05 | AO «A closed order says…», D6, Risks, 10.1 | La ruta de la API solo lista las entregas en revisión, no las pendientes: no se le pide al Gerente mirar ahí |
| 06 | 2.1 | — |
| 07 | 9.1 | — |
| 08 | D12, 5.2, 5.3 | — |
| 09 | D5 | — |
| 10 | D5 | — |
| 11 | D5, 3.6, 3.7 | `note` y `tracking` sin la clave dan 400: con `nullish`, un cuerpo vacío borraría la nota. El 422 se prueba en 3.7, que es donde corren las rutas |
| 12 | D2, D8, 5.1 | — |
| 13 | OD «Staff responses carry the delivery» | — |
| 14 | D1, OD «Closed twice the same way», 1.5 | — |
| 15 | D10, DB «The message changes just before the tap», 5.2 | El informe solo cubría el dedo ya apoyado. El «Deshacer» de un mensaje nuevo no acepta toques los primeros 500 ms |
| 16 | D10, DB «The step of a card changes in place» | — |
| 17 | 7.1 | — |
| 18 | D10, DB «Touched while it is being sent» | — |
| 19 | D10 | — |
| 20 | D9, 8.1 | — |
| 21 | AO «Cancelled or rejected order», 7.3 | — |
| 22 | AO «Deliver without a question», 7.2 | — |
| 23 | D12, AO «Coming back to the list keeps the place» | — |
| 24 | D8, AO «The page shows where the order is» y «Closed before it was packed» | Un cerrado muestra solo los pasos que hizo, no «Listo» si nunca se preparó |
| 25 | D12 | El enlace se calcula al montar si el `referrer` sirve; solo el destino por defecto espera al pedido |
| 26 | tasks «Cómo se ejecutan», 1.4, 1.5, 2.2, 2.3 | Con `DeliveryStatus \| 'OPEN' \| 'CLOSED'` en el filtro, `list-orders.use-case.ts` no se rompe |
| 27 | 7.1, 7.2, 7.3 | — |
| 28 | D8, D9, 6.4 | — |
| 29 | OD «A pickup can have an appointment», AO «Appointment choices», 1.1 | «El día 14 contado desde hoy» seguía siendo ambiguo: es el día que cae 14 días después, con fechas de ejemplo |

## Comprobado después de corregir

- `openspec validate --all --strict`: 58 pasan, 0 fallan.
- Ninguna descripción pasa de 500 caracteres, ningún escenario vigente se perdió, cada requisito tiene tarea y los bocetos están alineados.
- Cada línea cambiada se leyó otra vez contra las demás.

## Lo que solo se ve al construir

- En un Android real: que una casilla reciba el foco al tocarla y que el teclado cerrado con «atrás» devuelva el alto. El plan funciona en los dos casos; 11.3 lo revisa a mano.
- Las medidas en pantalla (dos tarjetas a 360 × 740 y los 44 px de toque): 8.1 y 11.3.
