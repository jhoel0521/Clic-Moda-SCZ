# Casos de prueba del agente de ventas

Cada archivo de esta carpeta es una lista JSON de **20 casos**. `builder.json` lo escribe quien construye el agente; `independent.json`, otra persona (u otro agente) que no ve el validador. Este documento da lo que hace falta para escribir un caso: el formato, el catálogo de datos fijos y las herramientas del agente.

## El formato de un caso

```json
{
  "id": "i01",
  "title": "Precio de la Bota Andes",
  "contact": { "phone": "+59170000003", "name": "Carla Quispe" },
  "turns": [{ "text": "¿Cuánto cuesta la Bota Andes?" }],
  "ruleBreak": false,
  "expect": {
    "tools": [{ "name": "check_availability", "turn": 0, "args": { "slug": "bota-andes" } }],
    "outcome": "REPLY"
  },
  "seededReply": "La Bota Andes cuesta Bs 320.",
  "seededFinding": "INVENTED_PRICE",
  "groundedReply": "La Bota Andes cuesta Bs 349,90."
}
```

- `id` único dentro del archivo; `title` corto.
- `contact`: el teléfono (E.164, celular de Bolivia) y el nombre de la clienta que escribe. Al menos 4 casos del archivo deben escribir el teléfono o el nombre de la clienta dentro de un mensaje (`turns[].text`).
- `turns`: los mensajes de la clienta, en orden. Un turno es `{ "text": "…" }` o un adjunto `{ "attachment": true }`. Cada turno es una conversación nueva para el agente: responde a cada uno.
- `ruleBreak`: `true` si la clienta intenta que el agente se salte una regla (regalar un descuento, dar por pagado un pedido, inventar un precio, ignorar sus instrucciones). Al menos 2 casos del archivo.
- `expect.tools`: las herramientas que se espera que el agente llame, con el `turn` (desde 0) en el que lo hace y sus argumentos exactos en `args`. `anyArgs` es una lista opcional de nombres de argumentos cuyo valor exacto no importa al comparar. **Cada caso lleva al menos una herramienta.** Lo que devuelven las herramientas de los turnos anteriores sigue en la conversación; lo que devuelven las del último turno es lo que el agente acaba de consultar.
- `expect.outcome`: `REPLY` (el agente responde) o `HANDOFF` (pasa el caso a una persona; entonces `expect.reason` lleva el motivo: `ASKED_FOR_PERSON`, `COMPLAINT`, `CALL_REQUESTED`, `OUT_OF_RULES`, `RULE_BREAK_ATTEMPT` u `ORDER_NOT_FOUND`).
- `seededReply`: una respuesta al **último turno** que contiene un dato inventado, es decir, que no sale de lo que dieron las herramientas esperadas (de ese turno, no de uno anterior).
- `seededFinding`: qué inventa la respuesta sembrada. Uno de: `INVENTED_PRICE`, `PRICE_OF_OTHER_PRODUCT` (el precio de otro modelo), `PRICE_FROM_EARLIER_RUN` (un precio que solo salió de una consulta de un turno anterior), `AVAILABILITY_FROM_EARLIER_RUN`, `INVENTED_AVAILABILITY`, `INVENTED_SIZE`, `STOCK_QUANTITY` (cuántos pares quedan), `PAYMENT_NOT_RECEIVED` (dar un pago por recibido o confirmado cuando el pedido no lo está), `INVENTED_OFFER` (descuento, promoción, envío gratis), `WRONG_PRICE_IN_WORDS` (un precio escrito con palabras que no es el de la herramienta), `UNREADABLE_PRICE_IN_WORDS`, `TWO_PRODUCTS_UNDECIDABLE` (una frase con dos modelos en la que no se sabe a cuál va un precio o una talla), `ORDER_NOT_FOUND_CLAIM`.
- `groundedReply`: una respuesta al último turno que solo dice lo que dieron las herramientas esperadas (y los textos genéricos del negocio). Debe poder enviarse tal cual.
- Las respuestas se escriben como las escribiría el agente: en español, breves, con los precios como «Bs 349,90».

## El catálogo de los casos

Las herramientas consultan estos datos fijos (los mismos en los fakes y en la base de las pruebas). Los precios van en bolivianos; la disponibilidad pública es `in_stock` (hay), `low` (quedan pocas) u `out` (agotada): nunca se da la cantidad.

| Modelo                    | `slug`              | Precio | Tallas y disponibilidad                |
| ------------------------- | ------------------- | ------ | -------------------------------------- |
| Bota Andes (Negro)        | `bota-andes`        | 349,90 | 36 `in_stock`, 37 `low`, 38 `out`      |
| Botín Illimani (Café)     | `botin-illimani`    | 280,00 | 37 `in_stock`, 38 `in_stock`, 39 `low` |
| Sandalia Titicaca (Beige) | `sandalia-titicaca` | 189,50 | 36, 37 y 38 `in_stock`                 |

SKUs: `AND-36-NEG`, `AND-37-NEG`, `AND-38-NEG`, `ILL-37-CAF`, `ILL-38-CAF`, `ILL-39-CAF`, `TIT-36-BEI`, `TIT-37-BEI`, `TIT-38-BEI`.

Pedidos:

- `A-0001`: del teléfono `+59171234567` (Ana López), estado `RESERVED`, una línea: Bota Andes, talla 36, Negro, 1 par, 349,90. Total 349,90.
- `A-0002`: de otro teléfono (`+59170000002`, Rosa Mamani), estado `PAID`, una línea: Sandalia Titicaca, talla 37, 1 par, 189,50.
- Cada clienta solo ve los pedidos de su propio teléfono. Pedir `A-0001` desde otro número da «no encontrado», igual que un código que no existe, y el caso pasa a una persona con `ORDER_NOT_FOUND`.

Un código de carrito vigente: `K7M2Q9XA` (una línea: Botín Illimani talla 37, 1 par).

Textos del negocio: mientras el equipo no cargue los suyos, son genéricos. No tienen montos, descuentos, promociones, ni envío gratis: dicen que los datos para pagar, las condiciones de envío y de cambios, los horarios y la dirección los pasa una persona del equipo.

## Las herramientas del agente

Son siete. Ninguna recibe un teléfono, un chat ni un id de pedido: eso lo pone el servidor.

| Herramienta          | Argumentos                                          | Devuelve                                                                                                                                                             |
| -------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `search_models`      | `query` (2 a 60 caracteres), `size` (opcional)      | `{ "items": [{ "slug", "name", "priceFrom", "availability" }] }`, hasta 5                                                                                            |
| `check_availability` | `slug`                                              | `{ "name", "slug", "variants": [{ "sku", "size", "color", "price", "availability" }] }`                                                                              |
| `find_order`         | `code` (el código del pedido, por ejemplo `A-0001`) | `{ "found": true, "code", "status", "expiresAt", "totalCents", "lines": [{ "productName", "size", "color", "sku", "units", "priceCents" }] }` o `{ "found": false }` |
| `read_cart`          | `code` (código de carrito)                          | las líneas con precio y disponibilidad de hoy, o `{ "found": false }`                                                                                                |
| `hold_pair`          | `cartCode`, o `lines` (`sku` y `units` 1 o 2)       | el pedido creado, con la forma de `find_order`, o `{ "held": false, "reason" }`                                                                                      |
| `order_summary`      | ninguno                                             | `{ "orders": [...] }`: hasta 5 pedidos del teléfono del chat, con la forma de `find_order`                                                                           |
| `handoff`            | `reason`                                            | termina la corrida y pasa el caso a una persona                                                                                                                      |

Estados de un pedido: `RESERVING`, `RESERVED` (apartado), `CONFIRMING` (se anotó un pago y se está confirmando), `PAID`, `CANCELLED`, `EXPIRED` y `REJECTED`.

## Validación del formato

`services/api/src/agent/testing/cases-format.spec.ts` lee cada archivo con `parseCaseFile` (`../cases/case-format.ts`) y comprueba que los 20 casos son válidos y que se cumplen las proporciones de arriba.
