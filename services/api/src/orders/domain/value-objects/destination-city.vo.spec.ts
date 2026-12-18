import { DestinationCity } from './destination-city.vo.js';

describe('DestinationCity', () => {
  it('limpia los espacios de más', () => {
    expect(DestinationCity.parse('  Santa   Cruz ')?.value).toBe('Santa Cruz');
  });

  it('acepta 2 y 60 caracteres', () => {
    expect(DestinationCity.parse('LP')?.value).toBe('LP');
    expect(DestinationCity.parse('x'.repeat(60))?.value).toHaveLength(60);
  });

  it.each(['', ' ', 'x', '  x  ', 'x'.repeat(61), '\u0000\u0007'])('rechaza %j', (raw) => {
    expect(DestinationCity.parse(raw)).toBeNull();
  });

  it.each([null, undefined])('rechaza %s', (raw) => {
    expect(DestinationCity.parse(raw)).toBeNull();
  });

  it('se compara por valor', () => {
    expect(DestinationCity.parse('Tarija')?.equals(DestinationCity.parse(' Tarija '))).toBe(true);
  });
});
