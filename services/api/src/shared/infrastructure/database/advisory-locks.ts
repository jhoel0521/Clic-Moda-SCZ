// Espacios de claves de los bloqueos consultivos: el encolado y el procesamiento NO comparten clave,
// para que encolar no espere a que termine el procesamiento de la misma variante.
export const NS_ENQUEUE = 1;
export const NS_PROCESS = 2;
// Pedidos: uno por clienta (límite de pares) y otro por clave de idempotencia.
export const NS_ORDER_CUSTOMER = 3;
export const NS_ORDER_IDEMPOTENCY = 4;
