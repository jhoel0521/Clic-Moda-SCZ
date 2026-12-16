import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { ContactName } from './contact-name.vo.js';
import { ContactPhone } from './contact-phone.vo.js';
import { HANDOFF_TEXT } from './conversation-values.js';
import { MessageBody } from './message-body.vo.js';

function fieldOf(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    return error instanceof FieldValidationError ? error.issues[0]?.field : undefined;
  }
  return undefined;
}

describe('ContactPhone', () => {
  it('acepta un número E.164', () => {
    expect(ContactPhone.of(' +59171234567 ').value).toBe('+59171234567');
  });

  it.each(['71234567', '+0123456789', '+591', '+5917123456789012', 'abc'])(
    'rechaza %s en el campo phone',
    (raw) => {
      expect(fieldOf(() => ContactPhone.of(raw))).toBe('phone');
    }
  );
});

describe('ContactName', () => {
  it('limpia saltos de línea y espacios y corta a 80 caracteres', () => {
    const name = ContactName.parse(`Ana\nMaría${' x'.repeat(60)}`);

    expect(name?.value).not.toMatch(/\n/);
    expect(name?.value.length).toBeLessThanOrEqual(80);
    expect(name?.value.startsWith('Ana María x')).toBe(true);
  });

  it('un nombre de 90 letras queda en 80', () => {
    expect(ContactName.parse('a'.repeat(90))?.value).toHaveLength(80);
  });

  it.each([null, undefined, '', '  \n\t '])('un nombre vacío (%s) da nulo', (raw) => {
    expect(ContactName.parse(raw)).toBeNull();
  });
});

describe('MessageBody', () => {
  it('recorta y conserva los saltos de línea de dentro', () => {
    expect(MessageBody.of('  Hola\n¿Tienen la 37? 🙂 ').value).toBe('Hola\n¿Tienen la 37? 🙂');
  });

  it('acepta 4096 caracteres', () => {
    expect(MessageBody.of('a'.repeat(4096)).value).toHaveLength(4096);
  });

  it.each(['', '   ', 'a'.repeat(4097)])('rechaza un cuerpo de %j caracteres', (raw) => {
    expect(fieldOf(() => MessageBody.of(raw))).toBe('body');
  });
});

describe('HANDOFF_TEXT', () => {
  it('es el literal que fijó el dueño', () => {
    expect(HANDOFF_TEXT).toBe('Te atiende una persona del equipo en unos minutos');
  });
});
