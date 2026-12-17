import type {
  GeneratedStaffKey,
  StaffSessionKeysPort,
} from '../application/ports/staff-session-keys.port.js';

// Claves predecibles para las pruebas de aplicación: staff_id1_secreto, staff_id2_secreto, ...
export class FakeStaffSessionKeys implements StaffSessionKeysPort {
  readonly generated: GeneratedStaffKey[] = [];

  generate(): GeneratedStaffKey {
    const id = `id${this.generated.length + 1}`;
    const key = { key: `staff_${id}_secreto`, id, hash: `huella-${id}` };
    this.generated.push(key);
    return key;
  }
}
