import { DispatchText, NOTE_MAX } from './dispatch-text.vo.js';

describe('DispatchText', () => {
  it('limpia los espacios de más', () => {
    expect(DispatchText.parse('  llamar   antes ', NOTE_MAX)?.value).toBe('llamar antes');
  });

  it('un salto de línea se vuelve espacio', () => {
    expect(DispatchText.parse('llamar\nantes', NOTE_MAX)?.value).toBe('llamar antes');
  });

  it('quita los caracteres de control y de dirección de escritura', () => {
    expect(DispatchText.parse('lla\u0000mar \u202Eantes', NOTE_MAX)?.value).toBe('llamar antes');
  });
});

describe('DispatchText: el largo', () => {
  it('acepta justo el largo máximo y rechaza uno más', () => {
    expect(DispatchText.parse('x'.repeat(NOTE_MAX), NOTE_MAX)?.value).toHaveLength(NOTE_MAX);
    expect(DispatchText.parse('x'.repeat(NOTE_MAX + 1), NOTE_MAX)).toBeNull();
  });

  it.each(['', '   ', '\u0000\u0007'])('rechaza el texto vacío %j', (raw) => {
    expect(DispatchText.parse(raw, NOTE_MAX)).toBeNull();
  });

  it.each([null, undefined])('rechaza %s', (raw) => {
    expect(DispatchText.parse(raw, NOTE_MAX)).toBeNull();
  });

  it('respeta el mínimo pedido', () => {
    expect(DispatchText.parse('a', 60, 2)).toBeNull();
    expect(DispatchText.parse('ab', 60, 2)?.value).toBe('ab');
  });
});

describe('DispatchText: la igualdad', () => {
  it('se compara por valor', () => {
    const a = DispatchText.parse('llamar antes', NOTE_MAX);

    expect(a?.equals(DispatchText.parse(' llamar   antes ', NOTE_MAX))).toBe(true);
  });
});
