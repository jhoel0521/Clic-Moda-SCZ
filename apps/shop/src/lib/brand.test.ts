import { describe, expect, it } from 'vitest';
import { usesFixedLogo } from './brand';

describe('usesFixedLogo', () => {
  it('solo con el nombre de origen y sin logo subido', () => {
    expect(usesFixedLogo('Vera Shoes', null)).toBe(true);
    expect(usesFixedLogo('  Vera Shoes ', null)).toBe(true);
    expect(usesFixedLogo('Otra Marca', null)).toBe(false);
    expect(usesFixedLogo('Vera Shoes', { path: '/m/x.webp' })).toBe(false);
  });
});
