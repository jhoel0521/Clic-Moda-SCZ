import { PasswordHasher } from '@nestjs/authentication';
import { Injectable } from '@nestjs/common';
import type { CustomerPasswordHasherPort } from '../../application/ports/customer-password-hasher.port.js';

// El hasher scrypt del paquete (con el `logN` de AUTH_SCRYPT_LOG_N que fija la raíz) detrás del
// puerto. Con `null` pasa `undefined`: el paquete hace igual el trabajo y responde `false`.
@Injectable()
export class PackageCustomerPasswordHasher implements CustomerPasswordHasherPort {
  constructor(private readonly hasher: PasswordHasher) {}

  hash(plain: string): Promise<string> {
    return this.hasher.hash(plain);
  }

  verify(plain: string, hash: string | null): Promise<boolean> {
    return this.hasher.verify(plain, hash ?? undefined);
  }
}
