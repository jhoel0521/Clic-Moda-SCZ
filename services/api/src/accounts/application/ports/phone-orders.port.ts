// Puerto de servicio externo: los pedidos que hizo cada número (los guarda el contexto `orders`).
export interface PhoneOrdersPort {
  // Enlaza a la cuenta los pedidos WEB sin cuenta hechos con ese número que existen ahora y
  // devuelve cuántos enlazó. Repetirlo con el mismo número no cambia nada.
  linkWebOrders(accountId: string, phone: string): Promise<number>;
}

export const PHONE_ORDERS = Symbol('PhoneOrdersPort');
