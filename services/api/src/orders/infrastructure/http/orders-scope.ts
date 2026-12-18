import type { User } from '../../../identity/domain/entities/user.entity.js';

// Quien no es de Atención ni Gerente (Despacho) solo ve pedidos pagados (D11).
export const seesAllOrders = (user: User): boolean =>
  user.roles.some((role) => role.value === 'ATENCION' || role.value === 'GERENTE');
