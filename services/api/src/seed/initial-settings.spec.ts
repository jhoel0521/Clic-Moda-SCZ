import { describe, expect, it } from 'vitest';
import { initialSettings, SeedSettingsError } from './initial-settings.js';
import { StoreSettings } from '../settings/domain/entities/store-settings.entity.js';

const NOW = new Date('2026-01-01T00:00:00Z');

describe('initialSettings', () => {
  it('sin SEED_WHATSAPP deja la configuración de arranque de siempre', () => {
    expect(initialSettings({}, NOW).values).toEqual(StoreSettings.seed(NOW).values);
    expect(initialSettings({ SEED_WHATSAPP: '  ' }, NOW).values).toEqual(
      StoreSettings.seed(NOW).values
    );
  });

  it('con SEED_WHATSAPP cambia solo el número', () => {
    const settings = initialSettings({ SEED_WHATSAPP: ' 59178900011 ' }, NOW);

    expect(settings.values.whatsapp.value).toBe('59178900011');
    expect({ ...settings.values, whatsapp: null }).toEqual({
      ...StoreSettings.seed(NOW).values,
      whatsapp: null,
    });
  });

  it('un número inválido detiene el arranque sin repetir el valor', () => {
    const attempt = () => initialSettings({ SEED_WHATSAPP: '12ab' }, NOW);

    expect(attempt).toThrow(SeedSettingsError);
    expect(attempt).toThrow(/SEED_WHATSAPP debe tener de 10 a 15 dígitos/);
    expect(attempt).not.toThrow(/12ab/);
  });
});
