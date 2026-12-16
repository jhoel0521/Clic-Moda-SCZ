// Puerto de servicio externo: borra cuentas de clienta por plazo. Lo implementa un adaptador sobre el
// borrado de `accounts`, que borra igual que a pedido y anota el id (D4, D11).
export interface AccountEraserPort {
  // `true` si borró la cuenta; `false` si ya no existía.
  erase(accountId: string): Promise<boolean>;
  // Poda la anotación de borrados anterior a `before`.
  prune(before: Date): Promise<void>;
}

export const ACCOUNT_ERASER = Symbol('AccountEraserPort');
