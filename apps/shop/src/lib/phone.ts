// Normaliza un WhatsApp boliviano a E.164: 8 dígitos que empiezan con 6 o 7, con o sin 591 / +591 delante.
const BOLIVIAN_MOBILE = /^(\+?591)?([67]\d{7})$/;

export function toE164Bo(raw: string): string | null {
  const compact = raw.replace(/[\s\-()]/g, '');
  const match = BOLIVIAN_MOBILE.exec(compact);
  return match ? `+591${match[2]}` : null;
}
