// Normaliza un WhatsApp boliviano a E.164: 8 dígitos que empiezan con 6 o 7, con o sin 591 / +591 delante.
const BOLIVIAN_MOBILE = /^(\+?591)?([67]\d{7})$/;

export function toE164Bo(raw: string): string | null {
  const compact = raw.replace(/[\s\-()]/g, '');
  const match = BOLIVIAN_MOBILE.exec(compact);
  return match ? `+591${match[2]}` : null;
}

// Un +591 con 8 dígitos se muestra como lo escribe la clienta (`7123 4567`); otro país queda igual.
export function localBoPhone(e164: string): string {
  const match = /^\+591([67]\d{7})$/.exec(e164);
  return match?.[1] ? `${match[1].slice(0, 4)} ${match[1].slice(4)}` : e164;
}
