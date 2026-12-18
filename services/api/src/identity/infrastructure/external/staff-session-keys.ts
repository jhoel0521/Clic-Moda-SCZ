import { Injectable } from '@nestjs/common';
import type {
  GeneratedStaffKey,
  StaffSessionKeysPort,
} from '../../application/ports/staff-session-keys.port.js';
import { StaffSessionAuth } from '../http/staff-session-auth.provider.js';

// Adaptador: las claves de `ApiKeyProvider` detrás de nuestro puerto. Genera con el mismo proveedor
// que después las lee, así el prefijo y el formato no pueden separarse.
@Injectable()
export class StaffSessionKeys implements StaffSessionKeysPort {
  constructor(private readonly auth: StaffSessionAuth) {}

  generate(): GeneratedStaffKey {
    return this.auth.generate();
  }
}
