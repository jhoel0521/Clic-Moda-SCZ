// Si un pedido se puede agregar a una cuenta (D11): es de ella (`MINE`), es `WEB` y no tiene cuenta
// (`AVAILABLE`), o cualquier otro caso (`NONE`): de otra cuenta, `STAFF` o `AGENT`, inexistente.
export type OrderLinkState = 'MINE' | 'AVAILABLE' | 'NONE';

// Enlaza pedidos `WEB` a una cuenta de clienta (D11). Es la excepción a «toda acción pasa por `modify`»:
// cada método es una sola escritura condicional, sin leer el pedido antes, y no publica eventos. Lo
// implementa `SqlOrderAccountLinks`.
export interface OrderAccountLinksPort {
  // Enlaza el pedido `WEB` sin cuenta, o ya de esa cuenta, y devuelve `true`. Un pedido de otra cuenta,
  // `STAFF`, `AGENT`, inexistente o con un id que no es uuid da `false` y no cambia nada.
  link(orderId: string, accountId: string): Promise<boolean>;
  // Enlaza los pedidos `WEB` sin cuenta cuya clienta tiene ese teléfono y devuelve cuántos enlazó.
  linkByPhone(accountId: string, phone: string): Promise<number>;
  // Solo mira: no dice de quién es un pedido ajeno ni cambia nada. Un id que no es uuid da `NONE`.
  linkStateOf(orderId: string, accountId: string): Promise<OrderLinkState>;
}

export const ORDER_ACCOUNT_LINKS = Symbol('OrderAccountLinksPort');
