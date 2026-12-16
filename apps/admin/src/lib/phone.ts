// Normaliza un WhatsApp boliviano a E.164: 8 dígitos que empiezan con 6 o 7, con o sin 591 / +591 delante.
const BOLIVIAN_MOBILE = /^(\+?591)?([67]\d{7})$/;

export function toE164Bo(raw: string): string | null {
  const compact = raw.replace(/[\s\-()]/g, '');
  const match = BOLIVIAN_MOBILE.exec(compact);
  return match ? `+591${match[2]}` : null;
}

const E164_BO = /^\+591([67]\d{3})(\d{4})$/;

// Un WhatsApp boliviano en E.164 agrupado para leerlo: `+591 7123 4567`. Lo que no lo es, tal cual.
export function formatPhone(phone: string): string {
  const match = E164_BO.exec(phone);
  return match ? `+591 ${match[1]} ${match[2]}` : phone;
}
