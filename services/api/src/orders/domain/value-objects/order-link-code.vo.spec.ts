import { OrderLinkCode } from './order-link-code.vo.js';

const ALPHABET = /^[0-9A-HJKMNP-TV-Z]{10}$/;
const bytes = (values: number[]) => () => Uint8Array.from(values);

describe('OrderLinkCode.generate', () => {
  it('LK Two orders in a row: dos códigos de 10 caracteres permitidos y distintos', () => {
    const first = OrderLinkCode.generate();
    const second = OrderLinkCode.generate();

    expect([first.value, second.value]).toEqual([
      expect.stringMatching(ALPHABET),
      expect.stringMatching(ALPHABET),
    ]);
    expect(first.equals(second)).toBe(false);
  });

  it('con 7 bytes fijos da un valor fijo de 10 caracteres', () => {
    const fixed = [0x00, 0x44, 0x32, 0x14, 0xc7, 0x42, 0x7f];

    expect(OrderLinkCode.generate(bytes(fixed)).value).toBe('0123456789');
    expect(OrderLinkCode.generate(bytes([0, 0, 0, 0, 0, 0, 0])).value).toBe('0000000000');
    expect(OrderLinkCode.generate(bytes(Array(7).fill(0xff))).value).toBe('ZZZZZZZZZZ');
  });

  it('pide 7 bytes al origen aleatorio', () => {
    const sizes: number[] = [];
    OrderLinkCode.generate((size) => {
      sizes.push(size);
      return new Uint8Array(size);
    });

    expect(sizes).toEqual([7]);
  });
});

describe('OrderLinkCode.parse', () => {
  it('LK Lowercase link: las minúsculas dan el mismo código', () => {
    expect(OrderLinkCode.parse('7k3m9qx2ab')?.value).toBe('7K3M9QX2AB');
  });

  it('O es 0, e I y L son 1', () => {
    expect(OrderLinkCode.parse('7K3M9QX2AO')?.value).toBe('7K3M9QX2A0');
    expect(OrderLinkCode.parse('7K3M9QXIAL')?.value).toBe('7K3M9QX1A1');
  });

  it('recorta los espacios al borde', () => {
    expect(OrderLinkCode.parse(' 7K3M9QX2AB ')?.value).toBe('7K3M9QX2AB');
  });

  it.each(['', '7K3M9QX2A', '7K3M9QX2ABC', '7K3M9QX2AU', '7K3M9QX2A-', 'A-0012', 'A0012'])(
    'LK Readable code is not a link: "%s" da null',
    (raw) => {
      expect(OrderLinkCode.parse(raw)).toBeNull();
    }
  );
});

describe('OrderLinkCode.of', () => {
  it('reconstruye uno guardado y rechaza uno con otra forma', () => {
    expect(OrderLinkCode.of('7K3M9QX2AB').value).toBe('7K3M9QX2AB');
    expect(() => OrderLinkCode.of('nada')).toThrow();
  });
});
