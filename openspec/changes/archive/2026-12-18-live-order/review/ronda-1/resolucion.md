# Resolución de la ronda 1

Corrección de los hallazgos de `consolidated_review_report.md`, con fecha 2026-12-16. Cada línea dice qué cambió y dónde. Nadie ha vuelto a revisar el plan después de estos cambios.

## Decisiones del dueño

Respondió «si es logico» a las tres recomendaciones:

1. Los pedidos del navegador entran también al iniciar sesión en una cuenta que ya existía.
2. El navegador recuerda cada pedido 30 días desde que se hizo.
3. Por ahora el equipo no puede devolver un pedido que otra persona agregó a su cuenta. La clienta lo sigue viendo por su enlace.

## Conteo

| Severidad | Hallazgos | Resueltos | Declinados |
|---|---|---|---|
| Bloqueante | 1 | 1 | 0 |
| Mayor | 17 | 17 | 0 |
| Menor | 18 | 17 (LO-24 en parte) | 1 (LO-21) |

Ningún hallazgo se resolvió bajando su severidad.

## Bloqueante y mayores

| Hallazgo | Qué cambió | Dónde |
|---|---|---|
| LO-01 `pg` sin tipos | Ya no se usa `pg` directo: el aviso vive en la memoria de la API (LO-20) | `design.md` D3, D5; `tasks.md` 1.1 |
| LO-02 errores y lugares en `@Sse` | Método `async` con `@SseSignal`; el lugar se toma en un paso síncrono antes de devolver el flujo y se suelta con la señal; `ready` es lo primero | D4, D5; 1.2, 2.7 |
| LO-03 límite por IP | Contador propio para abrir avisos, escrito en el spec; IPv6 agrupada por /64; cálculo corregido | `live-updates`, `web-checkout`; D5, D8; 2.7 |
| LO-04 escucha muerta | No hay conexión de escucha (LO-20) | D3 |
| LO-05 azar y 50 bits | `encodeBits(bytes, chars)` con 7 bytes; `node:crypto` en la migración; `varchar(10)`, nombres y CHECK exactos | D8, Migration Plan; 2.1, 2.2 |
| LO-06 reintento de la página | `EventSource`, cierre antes de abrir otra, reintento a los 30 a 35 s para todo error | D7; `shop-checkout`; 4.6 |
| LO-07 «30 días» | Cada pedido guarda su fecha y se olvida a los 30 días; se dice que hoy son 7 | D10; `shop-checkout`, `shop-account-pages`; 4.1 |
| LO-08 cierre ordenado | Sale el requisito; queda la reconexión de la página. El cierre en Docker pasa a Open Questions | `live-updates`; `design.md` |
| LO-09 tope por IP y vida máxima | 20 conexiones por IP y 30 minutos por conexión | `live-updates`; D4; 1.1, 1.2 |
| LO-10 siembras con `link_code` | Lista cerrada de los archivos que cambian y de los que no, con su motivo | 2.2, 2.3 |
| LO-11 datos de prueba de la tienda | `linkCode` va en los pedidos de prueba de cinco archivos: el stub no arma pedidos, devuelve los que cada prueba le da. El stub suma `account-link` y `color` | 4.2, 4.7, 5.1 |
| LO-12 ids que no son uuid | Los cuatro archivos se listan; la prueba «Older order page» se reescribe | 4.2 |
| LO-13 tareas de más de 2 horas | 2.3, 3.2, 4.4, 4.5 y 7.1 partidas: de 29 a 38 tareas | `tasks.md` |
| LO-14 decisiones abiertas | Firmas, códigos de error, plazos, avisos, esquema de respuesta y ayudas de prueba escritos | D4, D5, D6, D11, D12; 1.1, 2.6, 2.8, 4.4, 4.7, 8.1 |
| LO-15 promesa de 5 s | 5 s para estado, paso y modalidad; 60 s para la hora del apartado y las líneas; 404 si el pedido se borró | `shop-checkout`; D2, D3, D7 |
| LO-16 caso `MINE` | Escenario «Order already in my account» y regla para los demás casos | `shop-checkout`; 4.8 |
| LO-17 comparar colores | «Mismo color» sin distinguir mayúsculas. No se usó la igualdad exacta que proponía el informe: un producto puede tener «Negro» y «negro» en tallas distintas | D12; `order-desk`; 3.1, 3.5 |
| LO-18 ruta de la tienda y proxy | Requisito «The shop relays live notices»; escenarios de las filas de D7; Caddy no comprime la ruta | `shop-checkout`; D6; 4.4, 4.6, 7.1 |

## Menores

| Hallazgo | Qué cambió | Dónde |
|---|---|---|
| LO-19 migraciones al publicar | Los dos caminos, y la ventana de segundos aceptada con su motivo | Migration Plan |
| LO-20 aviso en memoria | Adoptado | D3, D4, D5; grupo 1 |
| LO-22 glosario | Tabla «Términos» | `design.md` |
| LO-23 terminología | «Código del pedido» y «código de enlace» en los textos nuevos | specs, `design.md`, `proposal.md` |
| LO-24 escenarios mal ubicados | «Late payment…» pasa a «The order page refreshes itself»; la invitación usa el código de enlace. «Older order page» se queda: ver abajo | `shop-checkout` |
| LO-25 escenarios sin tarea | OL, «Order without stock», «Order made before creating the account», «Card content» y «Sold out sizes and colors» citados; sigla OL; 2.8, 3.4 y 4.8 listan escenarios | `tasks.md` |
| LO-26 requisitos vigentes | MODIFIED del límite de lecturas y de los formularios protegidos, con escenario | `web-checkout`, `shop-checkout` |
| LO-27 respaldo con el id | Quitado; la excepción del carrito vacío está nombrada | D9; 4.2 |
| LO-28 contrato de fotos | Escenario «Old request shape» con 400; color en minúsculas en la posición | `product-photos`, `shop-catalog-pages` |
| LO-29 regla de foto por color | Una tabla de casos que recorren las pruebas de la API y de la tienda | D12; 3.5, 5.1 |
| LO-30 código en los registros | Hoy ni Caddy ni la tienda guardan registro de accesos; anotado por si se activa | Risks |
| LO-31 pedido agregado por otra persona | Decisión del dueño anotada | Risks; `proposal.md` |
| LO-32 concurrencia | Tomar el lugar es un paso síncrono, sin carrera posible; los topes están en el contrato y hay escenario «Two changes at once» | D4; 1.1, 2.6 |
| LO-33 cierre de pestaña tras el proxy | Escenario «Page closed behind the proxy»; la demo, en el seguimiento | `production-deployment`; 8.5 |
| LO-34 pago tardío sin pares | Escenario «Late payment without pairs» | `shop-checkout`; 4.6 |
| LO-35 estructura | «Depende de» donde se cruzan carriles, alternativas en D2, D10 y D13, y Open Questions | `design.md`, `tasks.md` |
| LO-36 estilo | Plazos en palabras en los textos nuevos de los specs, cifras iguales y frases partidas. El texto vigente copiado en los MODIFIED no se reescribe | todos |

## Declinados, con su motivo

- **LO-21, partir el change.** El informe lo marca como opcional. El dueño pidió la foto por color dentro de este paso y aceptó corregir el plan sin partirlo.
- **LO-24, mover «Older order page».** Es un escenario vigente de ese requisito. Moverlo obliga a quitarlo de un requisito que sigue valiendo, y no cambia qué se construye.
- **LO-07, quitar de la cookie los pedidos ya reclamados.** Es una parte de la propuesta del informe. No protege nada, porque la API no deja que otra cuenta reclame un pedido que ya tiene dueña, y rompería el enlace al último pedido del carrito vacío.
