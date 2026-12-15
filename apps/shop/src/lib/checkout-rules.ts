import { apiBase } from './api-server';

// Reglas de compra (GET /public/checkout-rules): tope de pares, máximo de líneas y duración del apartado.
export interface CheckoutRules {
  maxPairs: number;
  maxLines: number;
  holdSeconds: number;
}

// La API cachea 15 s (Cache-Control) y la tienda otros 15 s, igual que la configuración.
export const RULES_TTL_MS = 15_000;
// Si la API falla se vuelve a intentar a los 5 s, no en cada petición.
export const RULES_RETRY_AFTER_MS = 5_000;
const REQUEST_TIMEOUT_MS = 3_000;

const isCount = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) > 0;

const isRules = (value: unknown): value is CheckoutRules => {
  const data = value as CheckoutRules | null;
  return isCount(data?.maxPairs) && isCount(data.maxLines) && isCount(data.holdSeconds);
};

export async function fetchCheckoutRules(): Promise<CheckoutRules> {
  const response = await fetch(`${apiBase()}/public/checkout-rules`, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const data: unknown = await response.json();
  if (!response.ok || !isRules(data)) throw new Error('Reglas de compra no disponibles');
  return data;
}

interface Deps {
  load: () => Promise<CheckoutRules>;
  now: () => number;
}

// Caché en memoria. Ante un fallo entrega la última lectura válida, o null si nunca hubo una.
export function createRulesStore({ load, now }: Deps) {
  let cached: { data: CheckoutRules | null; at: number } | null = null;
  return {
    async get(): Promise<CheckoutRules | null> {
      const t = now();
      if (cached && t - cached.at < RULES_TTL_MS) return cached.data;
      try {
        cached = { data: await load(), at: t };
      } catch {
        cached = { data: cached?.data ?? null, at: t - RULES_TTL_MS + RULES_RETRY_AFTER_MS };
      }
      return cached.data;
    },
    reset(): void {
      cached = null;
    },
  };
}

export const rulesStore = createRulesStore({ load: fetchCheckoutRules, now: Date.now });
export const checkoutRules = (): Promise<CheckoutRules | null> => rulesStore.get();
