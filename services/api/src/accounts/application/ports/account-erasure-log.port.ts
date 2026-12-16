// Puerto de servicio externo: la anotación, fuera de la base, de cada cuenta que se borra (D11). Guarda solo
// la fecha y el id: nunca correo, nombre ni teléfono. Sirve para volver a borrar después de restaurar una copia.
export interface AccountErasureLog {
  // Agrega la línea de una cuenta que se va a borrar a la hora `at`.
  record(accountId: string, at: Date): Promise<void>;
  // Los ids anotados desde `date` (incluida), en orden y sin repetir.
  since(date: Date): Promise<string[]>;
  // Quita las líneas anteriores a `before`.
  prune(before: Date): Promise<void>;
}

export const ACCOUNT_ERASURE_LOG = Symbol('AccountErasureLog');
