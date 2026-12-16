import { FieldValidationError } from '../../shared/domain/errors/domain.error.js';

export const REJECT_REASONS = ['WRONG_DATA', 'TONE', 'NOT_NEEDED', 'OTHER'] as const;
export type RejectReason = (typeof REJECT_REASONS)[number];

export const MAX_REJECT_NOTE = 200;

// El motivo que se guarda: el código, con `: nota` si la hay. «Otro» sin nota, un motivo desconocido o una
// nota larga son errores de campo (422).
export function rejectionReason(reason: string, note: string | null | undefined): string {
  const text = note?.trim() ?? '';
  if (!(REJECT_REASONS as readonly string[]).includes(reason)) {
    throw new FieldValidationError([{ field: 'reason', message: 'El motivo no es válido' }]);
  }
  if (reason === 'OTHER' && text.length === 0) {
    throw new FieldValidationError([{ field: 'note', message: 'Cuenta qué pasó con el borrador' }]);
  }
  if (text.length > MAX_REJECT_NOTE) {
    const message = `La nota admite hasta ${String(MAX_REJECT_NOTE)} caracteres`;
    throw new FieldValidationError([{ field: 'note', message }]);
  }
  return text.length > 0 ? `${reason}: ${text}` : reason;
}
