# Goldfish Review Report

**Target:** `openspec/changes/web-order-flow/design.md` (archivo entero), más `zoom_out_report.md`, `comprehension_report.md` y `critic_report.md` de esta ronda

Etapa 8, vista general intermedia. Pregunta: con lo que encontraron las etapas 5, 6 y 7, ¿sigue en pie la idea general? ¿Encaja en la hoja de ruta y en el orden de los dos planes?

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-zoom-out` | completed | Enteros: `design.md`, los tres informes, `contexto_revisores.md`, `openspec/ROADMAP.md`, persona y estándar. No leídos: `config.yaml`, los `AGENTS.md`, `ARCHITECTURE.md`, `proposal.md`, `tasks.md`, `specs/` del plan, `openspec/specs/`, `.ux/`, todo el código y los documentos de `customer-accounts`. |

## Veredicto del revisor

La idea general sigue en pie. El plan resuelve el problema de fondo reutilizando el camino de `POST /orders`. Ninguna etapa encontró un Blocker ni algo que obligue a rehacer el enfoque. Los hallazgos son de recorte, de claridad o de riesgos sin nombrar. Los riesgos de la etapa 7 (IP falsificable, límite único si falla la IP, cupo de un teléfono ajeno, pago sin stock, `GET /public/orders/:id` sin límite) se cierran sin cambiar la idea. La alternativa más fuerte de la etapa 5 (exponer `variantId` en el catálogo público) es una decisión de diseño abierta que conviene tomar antes de construir. El orden de los dos planes es coherente.

## Prioritized Findings (Blockers -> Major -> Nits)

### El ROADMAP no refleja `web-order-flow` ni `customer-accounts` - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `openspec/ROADMAP.md` líneas 18, 86-88, 98, 112, 138, 264-265, 331 y 364; `design.md` líneas 321-325
* **Discrepancy Description**: El design reconoce tres diferencias con el roadmap, pero el roadmap no cambió: (1) el pedido nace cuando el agente lee el código del carrito y el carrito no pide datos personales; (2) el tope de 2 pares vale solo para el agente; (3) carrito y botón son de `shop-storefront-v2` y la lista de pedidos de `admin-orders-crm`, y «Frentes y changes» no menciona `web-order-flow`; (4) las cuentas están fuera de alcance y `customer-accounts` figura estacionado en `parked/customer-accounts`, contra la regla del dueño de quererlas ya y contra la puerta del bloque 0 («1 solo change abierto», línea 364).
* **Rationale & Recommendation**: Antes de aplicar, actualizar el ROADMAP en una pasada: sumar los dos changes a «Frentes y changes» y a sus bloques, corregir «Cómo compra una clienta» y la regla del tope, sacar las cuentas de «Fuera de alcance» y corregir la línea 331.

### El calendario del ROADMAP no registra la reunión ni la nueva decisión - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `openspec/ROADMAP.md` líneas 24, 30-34 y 37; `design.md` línea 119
* **Discrepancy Description**: Hoy es 2026-12-08 y la reunión era el 2026-12-06. El ROADMAP sigue con los bloques 2 a 5 «Sin empezar», la reunión como punto pendiente y la demo del guion. No hay registro de qué se decidió ni de que los socios aprobaran que el pedido nazca en la tienda.
* **Rationale & Recommendation**: Anotar en el ROADMAP el resultado de la reunión y la fecha de la nueva decisión.

### Piezas que `customer-accounts` va a heredar con riesgos abiertos - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `design.md` líneas 117-119, 291, 313-319; hallazgos de IP, teléfono ajeno y datos personales de `critic_report.md`
* **Discrepancy Description**: `customer-accounts` hereda el guard `web-order`, el esquema del pedido web, la vista pública y la cookie del último pedido. Si los riesgos de IP falsificada, teléfono ajeno y ciclo de vida de los datos no se cierran aquí, pasan sin resolver.
* **Rationale & Recommendation**: Cerrarlos aquí o listarlos como «pendientes heredados» en «Para los changes siguientes».

### `paid-order-hold` no se nombra en el design - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `design.md` líneas 298 y 319; `openspec/ROADMAP.md` líneas 117, 267 y 498
* **Discrepancy Description**: El ROADMAP ya asigna el hueco del pedido pagado que vence a `paid-order-hold`, «antes del piloto». El design solo dice «un change posterior».
* **Rationale & Recommendation**: Nombrar `paid-order-hold` en el design, para que el dueño vea que ya tiene dueño y fecha.

### Despacho y el paso 7 - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `openspec/ROADMAP.md` línea 153
* **Discrepancy Description**: El ROADMAP ya dice que Despacho ve los pedidos con pago confirmado; `onlyPaid` y «Pagados» coinciden. La etapa 5 lo marcó como sobrante.
* **Rationale & Recommendation**: Sin cambio; está alineado y es barato.

### Cookie `ultimo_pedido` y el orden de los planes - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `design.md` líneas 209 y 318
* **Discrepancy Description**: Superposición, no dependencia, entre la cookie y lo que la línea 318 asigna a `customer-accounts`.
* **Rationale & Recommendation**: Si se quita, el orden queda más limpio; si se mantiene, `customer-accounts` debe decir que la usa o la reemplaza.

## Lo que el revisor haría antes de construir

1. Actualizar el ROADMAP y anotar la reunión del 6.
2. Decidir con el dueño el pago sin stock y el pedido pagado que vence, el límite por IP y la IP falsificable, y el teléfono ajeno.
3. Aplicar los recortes baratos de la etapa 5 (cookie `ultimo_pedido`, posición, `check:proxy`, sondeo).
4. Nombrar `paid-order-hold` en el design.
