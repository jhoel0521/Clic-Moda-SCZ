// Los comandos de las cuatro rutas de una devolución (order-refunds D4). Todo llega tal como lo mandó
// quien llama, ya con la forma (tipos) revisada por la ruta: lo que falta o no vale lo responde el caso
// de uso con 422 en su campo. `by` es el id de la persona de la sesión. Solo Atención y Gerente: no hay
// `onlyPaid`.

// Una línea de una devolución `PAIRS`, tal como llega: todo puede faltar.
export interface RefundLineCommand {
  readonly lineNo?: number | null;
  readonly units?: number | null;
  readonly restock?: boolean | null;
}

// Abrir: `no` es el número que la ventana fijó al abrirse; `kind`, `PAIRS` o `EXTRA`.
export interface OpenRefundCommand {
  readonly orderId: string;
  readonly by: string;
  readonly no?: number | null;
  readonly kind?: string | null;
  readonly lines?: readonly RefundLineCommand[] | null;
  readonly amountCents?: number | null;
  readonly note?: string | null;
}

// Registrar. `no` es el `:no` de la ruta, todavía como texto: uno que no es un entero de 1 o más es 404.
export interface SettleRefundCommand {
  readonly orderId: string;
  readonly no: string;
  readonly by: string;
  readonly amountCents?: number | null;
  readonly method?: string | null;
  readonly note?: string | null;
  readonly key?: string | null;
}

// Corregir: `at` es la hora del registro o de la quita que se vio, en ISO 8601 con `Z` o desfase.
export interface ReopenRefundCommand {
  readonly orderId: string;
  readonly no: string;
  readonly by: string;
  readonly at?: string | null;
}

// Quitar: la nota es obligatoria.
export interface VoidRefundCommand {
  readonly orderId: string;
  readonly no: string;
  readonly by: string;
  readonly note?: string | null;
  readonly key?: string | null;
}
