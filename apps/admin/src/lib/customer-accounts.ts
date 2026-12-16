import { toE164Bo } from './phone';

// Lo que el panel lee de `customer-accounts` (D9): la cuenta que ve el equipo.
export interface StaffAccount {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  phoneValidated: boolean;
  hasPassword: boolean;
  hasGoogle: boolean;
  createdAt: string;
}

export interface AccountSearch {
  items: StaffAccount[];
  newAccounts: { today: number; last7Days: number };
}

export interface ResetLink {
  url: string;
  expiresAt: string;
  email: string;
  name: string | null;
  phone: string;
}

export interface WhatsAppValidation {
  account: StaffAccount;
  linkedOrders: number;
}

// Con `@` es un correo (se recorta); si no, un WhatsApp boliviano en E.164. Nulo si no es ninguno.
export function searchQuery(raw: string): string | null {
  const text = raw.trim();
  if (text.includes('@')) return text;
  return toE164Bo(text);
}

const clock = new Intl.DateTimeFormat('es-BO', {
  timeZone: 'America/La_Paz',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

// Hora de Bolivia con reloj de 24 horas: `18:30`.
export const laPazTime = (iso: string): string => clock.format(new Date(iso));

interface MessageInput {
  name: string | null;
  url: string;
  expiresAt: string;
}

// Dos líneas: el saludo con la hora y, solo en la última, la dirección (WhatsApp no le suma un signo).
export function resetMessage({ name, url, expiresAt }: MessageInput): string {
  const greeting = name ? `Hola ${name}` : 'Hola';
  return `${greeting}, con este enlace creas tu contraseña nueva. Vence a las ${laPazTime(expiresAt)}.\n${url}`;
}

export const waLink = (phone: string, message: string): string =>
  `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(message)}`;
