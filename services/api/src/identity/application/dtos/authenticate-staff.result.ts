export interface AuthenticatedStaff {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly roles: readonly string[];
}

// Resultado del caso de uso. Nunca contiene contraseña ni hash. `accessToken` es la clave de la sesión;
// `expiresInSeconds` es el plazo sin uso, no una fecha fija de vencimiento.
export class AuthenticateStaffResult {
  constructor(
    readonly accessToken: string,
    readonly expiresInSeconds: number,
    readonly user: AuthenticatedStaff
  ) {}
}
