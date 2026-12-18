// Si el par devuelto de una línea ya volvió al inventario (D3), visto desde el pedido.
export type RestockState = 'APPLIED' | 'PENDING' | 'FAILED';

// El estado de un comando de ingreso de inventario. `orders` no importa ese contexto: lo repite.
export type RestockCommandStatus = 'PENDING' | 'APPLIED' | 'REJECTED';

// Sin ingreso a los 10 minutos del cierre, algo falló: la entrega no se intentó o se perdió.
export const RESTOCK_MISSING_AFTER_MS = 10 * 60 * 1000;

// `status` es el del comando de ingreso de la línea, o null si no existe. Pura: no lee nada.
export function restockState(
  status: RestockCommandStatus | null,
  returnedAt: Date,
  now: Date
): RestockState {
  if (status === 'APPLIED') return 'APPLIED';
  if (status === 'REJECTED') return 'FAILED';
  if (status === 'PENDING') return 'PENDING';
  const late = now.getTime() >= returnedAt.getTime() + RESTOCK_MISSING_AFTER_MS;
  return late ? 'FAILED' : 'PENDING';
}
