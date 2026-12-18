import type { DeliveryMode, DeliveryStatus, ProblemKind } from './value-objects/order-values.js';

// Una línea del pedido tal como la guarda: el producto, la talla, el color y la foto salen de
// `LineDescriptionsPort`, y el estante de `ShelfLocationsPort`.
export interface BoardLine {
  lineNo: number;
  variantId: string;
  sku: string;
  units: number;
}

// El problema abierto de un pedido (D1): `note` es obligatoria solo con `OTHER`.
export interface BoardProblem {
  kind: ProblemKind;
  note: string | null;
  at: Date;
}

// Un pedido `PAID` en `PENDING`, `PREPARED` o `SENT`, con la clienta y sus líneas. Es un dato del personal.
// Sirve tal cual a `dispatchAlert` (`AlertSubject`) y a `sortDispatch` (`SortSubject`, sin `alert`).
export interface BoardRow {
  id: string;
  number: number;
  deliveryMode: DeliveryMode;
  deliveryStatus: DeliveryStatus;
  paidAt: Date | null;
  preparedAt: Date | null;
  sentAt: Date | null;
  pickupAt: Date | null;
  // Con la ciudad y quien recibe, el contacto de la tarjeta; la dirección solo decide `missing`.
  deliveryAddress: string | null;
  deliveryCity: string | null;
  recipientName: string | null;
  // La nota del almacén, o nula.
  note: string | null;
  problem: BoardProblem | null;
  customerName: string | null;
  customerPhone: string;
  // En el orden de `lineNo`.
  lines: BoardLine[];
}

// Lectura de solo lectura del tablero de despacho (D3, D4). Lo implementa `SqlDispatchBoardReader`.
export interface DispatchBoardReader {
  // Los pedidos abiertos más recientes: `paid_at` y después `number`, descendentes, hasta `limit`. Una sola
  // consulta, con las líneas agregadas y la clienta unida. El caso de uso pide un pedido de más (301) para
  // saber si hubo más y descarta el último.
  open(limit: number): Promise<BoardRow[]>;
  // Cuántos pedidos `PAID` están `DELIVERED` con `delivered_at` desde `from` (inclusive). Quien llama calcula
  // `from`: las 00:00 de La Paz de hoy. Los cerrados con devolución no cuentan.
  deliveredSince(from: Date): Promise<number>;
}

export const DISPATCH_BOARD_READER = Symbol('DispatchBoardReader');
