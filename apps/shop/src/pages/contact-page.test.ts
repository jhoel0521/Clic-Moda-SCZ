import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalog } from '../lib/catalog';
import { FALLBACK_SETTINGS, settingsStore, type StoreSettings } from '../lib/settings';
import { stubApi } from '../test/api-stub';
import { testLocals } from '../test/locals';
import Contacto from './contacto.astro';

const settings: StoreSettings = {
  ...FALLBACK_SETTINGS,
  contact: {
    whatsapp: '59171234567',
    address: 'Av. Banzer 123',
    pickupHours: 'Lun a sáb 9 a 18',
    mapUrl: null,
  },
};

beforeEach(() => {
  settingsStore.reset();
  catalog.reset();
  stubApi({ settings });
});
afterEach(() => vi.unstubAllGlobals());

const render = async (): Promise<string> =>
  (await AstroContainer.create()).renderToString(Contacto, { locals: testLocals() });

describe('/contacto: el lugar de recojo se llama showroom', () => {
  it('usa «showroom» en el texto y en el título de la dirección, y no «almacén»', async () => {
    const html = await render();

    expect(html).toContain('recojo en el showroom');
    expect(html).toContain('<h2 class="font-bold">Showroom</h2>');
    expect(html).not.toMatch(/almac[eé]n/i);
  });
});
