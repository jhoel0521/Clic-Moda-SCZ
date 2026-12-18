# Resolución de la ronda 2

Corrección de los hallazgos de `consolidated_review_report.md`, con fecha 2026-12-16. El dueño pidió corregirlos todos. No hay una tercera revisión: quien coordina comprobó cada arreglo contra el código.

## Conteo

| Severidad | Hallazgos | Resueltos |
|---|---|---|
| Mayor | 5 | 5 |
| Menor | 16 | 16 |

Ninguno se resolvió bajando su severidad.

## Mayores

| Hallazgo | Qué cambió | Dónde |
|---|---|---|
| LO2-01 `data: ''` | Cada mensaje es exactamente `{ type, data: '' }`; se prueba el objeto y el texto crudo. Comprobado en Chromium: sin `data` el mensaje no llega | D2; 1.3, 2.8 |
| LO2-02 cierre a los 30 minutos | Los 5 s valen con la conexión abierta. Una conexión sana que se cierra se reabre en 5 s o menos, sin pasar a leer cada 10 s. Requisito nuevo «The order page reconnects by itself» | `shop-checkout`; D7; 4.8 |
| LO2-03 usuarios de la forma vieja de fotos | Nombrados todos, tras buscarlos en el repositorio. La ayuda de las pruebas revisa la respuesta y crea un producto de dos colores | D12; `proposal.md`; 3.3, 3.4, 5.3 |
| LO2-04 escenarios sin prueba | Cada uno pasa a la prueba que lo demuestra. El 403 va en `check:proxy` | 2.4, 2.5, 3.6, 4.8, 4.10 |
| LO2-05 tareas grandes | Partidas las tres, y también la 1.1 y la 3.5: de 38 a 44 tareas | `tasks.md` |

## Menores

| Hallazgo | Qué cambió | Dónde |
|---|---|---|
| LO2-06 corte antes de las cabeceras | `proxyLive` recibe `request.signal` | D6; `shop-checkout`; 4.5 |
| LO2-07 `database.dbml` | Ruta desde la raíz; `product_photos` entra a la lista de la prueba | 2.2, 3.2 |
| LO2-08 id repetido y dos pestañas | El repetido conserva su lugar y su fecha; lo de dos pestañas, en Risks | D10; 4.1 |
| LO2-09 unidad de los segundos | Segundos de Unix, UTC | D10 |
| LO2-10 «mismo color» | La regla completa está en los specs y en la tabla de casos | `product-photos`, `order-desk`; D12 |
| LO2-11 `/pedido/<id>` | Corregidas las dos líneas | `shop-checkout`, `production-deployment` |
| LO2-12 texto sin JavaScript | Separados el texto que pone el guion y el enlace del HTML | 4.6 |
| LO2-13 demo | El requisito vale para producción; la demo queda en el seguimiento | `production-deployment` |
| LO2-14 requisito de la página | Pasó a `shop-checkout`; el 404 dice que no ocupa lugar | `live-updates`, `shop-checkout` |
| LO2-15 reglas sin escenario | Cuatro escenarios nuevos | `shop-catalog-pages`, `product-photos`, `shop-checkout` |
| LO2-16 foto del listado | MODIFIED de «The shop lists products with filters» | `shop-catalog-pages`; 8.3 |
| LO2-17 nombres sueltos | `RECENT_COOKIE`, `sameColor`, los tres resultados de `addOrder` y `data-live-url` | D7, D10, D12; 4.9 |
| LO2-18 pasos de quien coordina | Dicho quién hace cada grupo; alternativa al pedido del dueño | `tasks.md` |
| LO2-19 términos | «Aviso», «Señal» y «Leer» definidos; `colorFirst`, /64 y «Foto 1» aclarados | Términos, D6, D13; `live-updates`; 6.1 |
| LO2-20 promesa del chat | «Reutiliza»; la parte 3 suma su ruta, su tema y sus topes | Goals; `proposal.md`; 2.10 |
| LO2-21 reclamo actual | Dice qué hace hoy | `proposal.md` |

## Lo que la revisión no vio

Salió al buscar en el repositorio cada uso de lo que el plan cambia:

- **El agente de ventas.** `ChatOrderResult` quita el `id` porque es el enlace secreto. El código de enlace también lo es y el plan no lo decía: ahora hay un requisito con dos escenarios (`order-link`), D8 y la 2.4.
- **`check:proxy` no corre en `check:full`.** La 8.4 lo corre aparte, y su pedido de mentira lleva `linkCode` (4.2).
- **`PhotoRef` solo guarda un uuid.** El color va en un objeto de valor nuevo, `ProductPhoto`, y la 3.1 nombra todo lo que hay que adaptar.
- **Las pruebas de `scripts/` de la tienda corren sin navegador.** El foco y la galería se prueban en los flujos reales (8.1 y 8.3).

## Comprobado corriendo algo

- `EventSource` en Chromium con `data: ''` y sin `data`.
- La regla de Caddy sobre el `Caddyfile` real, con la imagen del compose: es válida, `/pedido/…/vivo` sale sin comprimir y las demás rutas, comprimidas.

## Queda para la construcción

- Que los avisos pasen sin demora por Caddy con la tienda y la API reales: 8.5.
- Lo mismo en la demo, que usa Traefik: al publicarla.
