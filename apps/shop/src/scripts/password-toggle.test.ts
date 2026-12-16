import { describe, expect, it } from 'vitest';
import { HIDE_LABEL, SHOW_LABEL, labelFor } from './password-toggle';

describe('labelFor', () => {
  it('dice qué hará el botón, con el mismo texto que el panel', () => {
    expect(labelFor(false)).toBe('Mostrar contraseña');
    expect(labelFor(true)).toBe('Ocultar contraseña');
    expect([SHOW_LABEL, HIDE_LABEL]).toEqual(['Mostrar contraseña', 'Ocultar contraseña']);
  });
});
