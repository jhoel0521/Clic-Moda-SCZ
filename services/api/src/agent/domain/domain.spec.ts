import { HANDOFF_REASONS } from '../../conversations/domain/value-objects/conversation-values.js';
import { AGENT_HANDOFF_REASONS, agentModeOf } from './agent-values.js';
import { asksForPerson } from './asks-for-person.js';
import { startOfLaPazDay, startOfLaPazMonth } from './la-paz-day.js';
import { redactContact } from './redact-contact.js';
import { parseToolCall } from './tool-arguments.js';

const ANA = { phone: '+59171234567', name: 'Ana López' };
const redact = (text: string) => redactContact(text, ANA);

describe('redactContact: el teléfono', () => {
  it.each([
    ['71234567'],
    ['712-34567'],
    ['7 123 4567'],
    ['+591 71234567'],
    ['59171234567'],
    ['+591-712-34567'],
    ['712.34.567'],
  ])('reemplaza %s por [teléfono]', (typed) => {
    expect(redact(`mi número es ${typed}, gracias`)).toBe('mi número es [teléfono], gracias');
  });

  it('reemplaza el número aunque venga pegado a otra cifra de la frase', () => {
    expect(redact('talla 37 71234567')).toBe('talla 37 [teléfono]');
  });

  it('no toca otros números', () => {
    const text = 'quiero 2 pares talla 37, el pedido A-0012 a las 18:30 y llámame al 70000002';
    expect(redact(text)).toBe(text);
  });

  it('reemplaza cada aparición', () => {
    expect(redact('71234567 o 712-34567')).toBe('[teléfono] o [teléfono]');
  });
});

describe('redactContact: el nombre', () => {
  // SA «She types her own number and name», lado del dominio
  it('reemplaza el nombre y el número de la clienta', () => {
    expect(redact('soy Ana, mi número es 712-34567')).toBe('soy [nombre], mi número es [teléfono]');
  });

  it.each([['ANA'], ['Ána'], ['ana'], ['López'], ['LOPEZ']])('reemplaza «%s»', (typed) => {
    expect(redact(`hola ${typed}`)).toBe('hola [nombre]');
  });

  it('solo reemplaza palabras enteras', () => {
    expect(redact('mi prima Anabel y la Plaza Lopezana')).toBe(
      'mi prima Anabel y la Plaza Lopezana'
    );
  });

  it('ignora las palabras del nombre de menos de tres letras', () => {
    const contact = { phone: '+59171234567', name: 'Al de la Cruz' };

    expect(redactContact('Al llegar a la cruz', contact)).toBe('Al llegar a la [nombre]');
  });

  it('sin nombre solo reemplaza el teléfono', () => {
    const contact = { phone: '+59171234567', name: null };

    expect(redactContact('soy Ana 71234567', contact)).toBe('soy Ana [teléfono]');
  });
});

describe('asksForPerson', () => {
  // SA «She asks for a person», lado del dominio
  it.each([
    ['quiero hablar con una persona'],
    ['PERSONA'],
    ['llámame'],
    ['Llamame por favor'],
    ['quiero hablar con alguien'],
  ])('«%s» pide una persona', (text) => {
    expect(asksForPerson(text)).toBe(true);
  });

  it.each([['hola, busco botas'], ['tengo el pedido A-0001'], ['talla 37']])(
    '«%s» no la pide',
    (text) => {
      expect(asksForPerson(text)).toBe(false);
    }
  );
});

const ok = (name: string, args: object) => parseToolCall(name, JSON.stringify(args)).ok;

function validArgumentCases(): void {
  it('acepta los argumentos válidos de cada herramienta', () => {
    expect(ok('search_models', { query: 'bota', size: '37' })).toBe(true);
    expect(ok('check_availability', { slug: 'bota-andes' })).toBe(true);
    expect(ok('find_order', { code: 'a1' })).toBe(true);
    expect(ok('read_cart', { code: 'K7M2Q9XA' })).toBe(true);
    expect(ok('hold_pair', { cartCode: 'K7M2Q9XA' })).toBe(true);
    expect(ok('hold_pair', { lines: [{ sku: 'BOT-37', units: 2 }] })).toBe(true);
    expect(ok('order_summary', {})).toBe(true);
    expect(ok('handoff', { reason: 'COMPLAINT' })).toBe(true);
  });

  it('rechaza lo que no cumple', () => {
    expect(ok('search_models', { query: 'b' })).toBe(false);
    expect(ok('search_models', { query: 'x'.repeat(61) })).toBe(false);
    expect(ok('check_availability', { slug: 'Bota Andes' })).toBe(false);
    expect(ok('find_order', { code: 'hola' })).toBe(false);
    expect(ok('find_order', { code: 'A0000' })).toBe(false);
    expect(ok('read_cart', { code: 'x' })).toBe(false);
    expect(ok('handoff', { reason: 'OTRO' })).toBe(false);
    expect(ok('order_summary', { all: true })).toBe(false);
  });
}

function holdPairCases(): void {
  it('hold_pair pide uno solo de los dos y unidades de 1 o 2', () => {
    expect(ok('hold_pair', {})).toBe(false);
    expect(ok('hold_pair', { cartCode: 'K7M2Q9XA', lines: [{ sku: 'A', units: 1 }] })).toBe(false);
    expect(ok('hold_pair', { lines: [{ sku: 'BOT-37', units: 3 }] })).toBe(false);
    expect(ok('hold_pair', { lines: [{ sku: 'BOT-37', units: 0 }] })).toBe(false);
    expect(ok('hold_pair', { lines: [] })).toBe(false);
  });
}

function invalidArgumentCases(): void {
  // ST «Model tries to pass a phone»
  it('un teléfono, un chat o un id como argumento invalida la llamada', () => {
    expect(ok('find_order', { code: 'A-0001', phone: '+59170000002' })).toBe(false);
    expect(ok('order_summary', { phone: '+59170000002' })).toBe(false);
    expect(ok('hold_pair', { cartCode: 'K7M2Q9XA', conversationId: 'x' })).toBe(false);
    expect(ok('check_availability', { slug: 'bota', orderId: 'x' })).toBe(false);
  });

  // ST «Arguments are not JSON»
  it('un texto que no es JSON no se lee', () => {
    expect(parseToolCall('check_availability', '{slug: botin')).toEqual({
      ok: false,
      reason: 'NOT_JSON',
    });
    expect(parseToolCall('check_availability', '"botin"')).toEqual({
      ok: false,
      reason: 'NOT_JSON',
    });
  });

  // SA «Unknown tool»
  it('una herramienta desconocida no se ejecuta', () => {
    expect(parseToolCall('confirm_payment', '{}')).toEqual({ ok: false, reason: 'UNKNOWN_TOOL' });
  });
}

function readingCases(): void {
  it('los argumentos vacíos valen como un objeto vacío', () => {
    expect(parseToolCall('order_summary', '').ok).toBe(true);
  });

  it('quita los espacios del código', () => {
    expect(parseToolCall('find_order', '{"code":" a1 "}')).toEqual({
      ok: true,
      args: { name: 'find_order', code: 'a1' },
    });
  });
}

describe('parseToolCall: argumentos válidos', validArgumentCases);
describe('parseToolCall: argumentos inválidos', invalidArgumentCases);
describe('parseToolCall: hold_pair', holdPairCases);
describe('parseToolCall: lectura', readingCases);

describe('valores del agente', () => {
  it('conversations conoce todos los motivos de derivación del agente', () => {
    for (const reason of AGENT_HANDOFF_REASONS) expect(HANDOFF_REASONS).toContain(reason);
  });

  it('el modo por defecto sigue al canal', () => {
    expect(agentModeOf(undefined, 'simulator')).toBe('autonomous');
    expect(agentModeOf(undefined, 'whatsapp')).toBe('copilot');
    expect(agentModeOf('copilot', 'simulator')).toBe('copilot');
  });

  it('el día y el mes de La Paz empiezan a las 04:00 UTC', () => {
    const now = new Date('2026-12-15T03:00:00Z');

    expect(startOfLaPazDay(now).toISOString()).toBe('2026-12-14T04:00:00.000Z');
    expect(startOfLaPazMonth(now).toISOString()).toBe('2026-12-01T04:00:00.000Z');
    expect(startOfLaPazMonth(new Date('2026-12-01T03:59:00Z')).toISOString()).toBe(
      '2026-11-01T04:00:00.000Z'
    );
  });
});
