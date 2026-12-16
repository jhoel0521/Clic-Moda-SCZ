// Puerto de servicio externo: el hash de las contraseñas de las clientas.
export interface CustomerPasswordHasherPort {
  hash(plain: string): Promise<string>;
  // Con `null` (cuenta sin contraseña o sin cuenta) igual hace el trabajo del hash, para que
  // un correo sin cuenta tarde lo mismo que uno con cuenta; siempre da `false`.
  verify(plain: string, hash: string | null): Promise<boolean>;
}

export const CUSTOMER_PASSWORD_HASHER = Symbol('CustomerPasswordHasherPort');
