import { apiBase } from './api-server';

// Plazos de borrado (GET /public/privacy-terms), en días.
export interface PrivacyTerms {
  neverPaidDays: number;
  idleAccountDays: number;
  backupDays: number;
}

const REQUEST_TIMEOUT_MS = 3_000;

const isDays = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) > 0;

const isTerms = (value: unknown): value is PrivacyTerms => {
  const data = value as PrivacyTerms | null;
  return isDays(data?.neverPaidDays) && isDays(data.idleAccountDays) && isDays(data.backupDays);
};

// Sin caché ni reintento: la página se visita poco y la API ya responde con caché corta.
// Devuelve null si no responde, si el estado no es 200 o si un campo no es un entero positivo.
export async function privacyTerms(fetcher: typeof fetch = fetch): Promise<PrivacyTerms | null> {
  try {
    const response = await fetcher(`${apiBase()}/public/privacy-terms`, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.status !== 200) return null;
    const data: unknown = await response.json();
    if (!isTerms(data)) return null;
    const { neverPaidDays, idleAccountDays, backupDays } = data;
    return { neverPaidDays, idleAccountDays, backupDays };
  } catch {
    return null;
  }
}
