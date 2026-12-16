import type { ResetTokensPort } from '../application/ports/reset-tokens.port.js';

type Factory = () => ResetTokensPort;

function tokenCases(make: Factory): void {
  it('el hash del token generado es el hash que devolvió generate', () => {
    const tokens = make();
    const generated = tokens.generate();

    expect(tokens.hash(generated.token)).toBe(generated.hash);
  });

  it('dos tokens seguidos son distintos', () => {
    const tokens = make();

    expect(tokens.generate().token).not.toBe(tokens.generate().token);
    expect(tokens.generate().hash).not.toBe(tokens.generate().hash);
  });
}

// Contrato del puerto ResetTokensPort: lo cumplen el fake y el adaptador aleatorio.
export function resetTokensContract(label: string, make: Factory): void {
  describe(`ResetTokensPort (${label})`, () => tokenCases(make));
}
