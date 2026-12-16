import { DeliveryAddress } from './delivery-address.vo.js';

describe('DeliveryAddress', () => {
  it('limpia los espacios de más', () => {
    const address = DeliveryAddress.parse('  Calle Sucre 123,   Equipetrol ');

    expect(address?.value).toBe('Calle Sucre 123, Equipetrol');
  });

  it('un salto de línea se vuelve espacio', () => {
    expect(DeliveryAddress.parse('Calle Sucre 123\nEquipetrol')?.value).toBe(
      'Calle Sucre 123 Equipetrol'
    );
  });

  it('quita los caracteres de dirección de escritura', () => {
    expect(DeliveryAddress.parse('Calle ‮Sucre 123')?.value).toBe('Calle Sucre 123');
  });
});

describe('DeliveryAddress, rechazos', () => {
  it.each(['abc', '    abc  ', '', '\u0000\u0007\u001B\u0000\u0000', 'x'.repeat(301)])(
    'rechaza %j',
    (raw) => {
      expect(DeliveryAddress.parse(raw)).toBeNull();
    }
  );

  it.each([null, undefined])('rechaza %s', (raw) => {
    expect(DeliveryAddress.parse(raw)).toBeNull();
  });

  it('acepta 5 y 300 caracteres', () => {
    expect(DeliveryAddress.parse('x'.repeat(5))?.value).toHaveLength(5);
    expect(DeliveryAddress.parse('x'.repeat(300))?.value).toHaveLength(300);
  });

  it('se compara por valor', () => {
    const a = DeliveryAddress.parse('Calle Sucre 123');
    const b = DeliveryAddress.parse(' Calle   Sucre 123 ');

    expect(a?.equals(b)).toBe(true);
  });
});
