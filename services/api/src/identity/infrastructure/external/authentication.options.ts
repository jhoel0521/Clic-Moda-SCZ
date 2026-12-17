import type { AuthenticationModuleOptions } from '@nestjs/authentication';

export interface AuthenticationSettings {
  scryptLogN: number;
}

// Las sesiones del personal son claves de `StaffSessionAuth` guardadas en `staff_sessions`: no hay
// tokens firmados ni de renovación, así que no se configuran los de acceso ni los de renovación (el
// paquete tampoco pide entonces el almacén de renovación). Solo el hash de contraseñas (scrypt) y la
// negativa a guardar nada en memoria.
export function buildStaffAuthenticationOptions(
  settings: AuthenticationSettings
): AuthenticationModuleOptions {
  return {
    password: { logN: settings.scryptLogN },
    allowInMemoryStorage: false,
  };
}
