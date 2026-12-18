// Devoluciones de dinero de un pedido (D1, D2). Toda devolución es dinero que vuelve a la clienta:
// nunca saldo, crédito ni nota a favor.

// El motivo: `RETURN` nace al cerrar con devolución, `UNUSED` con un pago sobre un pedido cancelado o
// rechazado, `PAIRS` al apartar pares y `EXTRA` por otro motivo. Los dos últimos los abre una persona.
export const REFUND_KINDS = ['RETURN', 'UNUSED', 'PAIRS', 'EXTRA'] as const;
export type RefundKind = (typeof REFUND_KINDS)[number];

// Los motivos que una persona puede abrir por la ruta (D4): los otros dos nacen solos.
export const OPENABLE_REFUND_KINDS = ['PAIRS', 'EXTRA'] as const;
export type OpenableRefundKind = (typeof OPENABLE_REFUND_KINDS)[number];

// `DUE` «por devolver», `DONE` «dinero devuelto» y `VOID` «no había nada que devolver».
export const REFUND_STATUSES = ['DUE', 'DONE', 'VOID'] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

// Por dónde se devolvió el dinero.
export const REFUND_METHODS = ['QR', 'TRANSFER', 'CASH'] as const;
export type RefundMethod = (typeof REFUND_METHODS)[number];

// El monto más alto que se puede anotar por otro motivo: Bs 20.000,00.
export const REFUND_MAX_CENTS = 2_000_000;
