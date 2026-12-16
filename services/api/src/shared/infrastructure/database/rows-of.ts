// TypeORM devuelve `[filas, cantidad]` en un `UPDATE` o `DELETE ... RETURNING` de PostgreSQL y solo las
// filas en un `SELECT` o `INSERT`. Esta función normaliza ambos casos para no confundir la cantidad
// con una fila.
export function rowsOf<T>(result: unknown): T[] {
  const list = result as unknown[];
  return (Array.isArray(list[0]) ? list[0] : list) as T[];
}
