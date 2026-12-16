import { StoreSettings } from '../settings/domain/entities/store-settings.entity.js';
import { WhatsAppNumber } from '../settings/domain/value-objects/contact.vo.js';

export class SeedSettingsError extends Error {}

// Configuración inicial de la tienda. SEED_WHATSAPP (opcional) reemplaza el número de ejemplo: así una
// demo pública muestra el número que se le indique sin escribirlo en el código. Sin la variable, o vacía,
// queda la configuración de arranque de siempre. Un número inválido detiene el arranque.
export function initialSettings(env: NodeJS.ProcessEnv, now: Date = new Date()): StoreSettings {
  const base = StoreSettings.seed(now);
  const raw = env.SEED_WHATSAPP?.trim();
  if (!raw) return base;
  try {
    return base.replaceWith({ ...base.values, whatsapp: WhatsAppNumber.of(raw) }, now);
  } catch {
    throw new SeedSettingsError(
      'SEED_WHATSAPP debe tener de 10 a 15 dígitos con código de país, por ejemplo 59171234567'
    );
  }
}
