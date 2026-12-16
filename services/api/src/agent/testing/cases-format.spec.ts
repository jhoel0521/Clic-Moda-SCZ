import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  parseCase,
  parseCaseFile,
  proportionProblems,
  type AgentCase,
} from '../../../test/agent/cases/case-format.js';

const CASES_DIR = join(process.cwd(), 'test', 'agent', 'cases');
const load = (file: string): AgentCase[] =>
  parseCaseFile(JSON.parse(readFileSync(join(CASES_DIR, file), 'utf8')));

const valid = {
  ...{ id: 'x1', title: 'Caso', contact: { phone: '+59170000003', name: 'Carla Quispe' } },
  ...{ turns: [{ text: 'Hola' }], expect: { tools: [], outcome: 'REPLY' } },
  ...{ seededReply: 'a', seededFinding: 'INVENTED_PRICE', groundedReply: 'b' },
};

function builderFileCases(): void {
  // SE «Cases in the repository» (builder.json, independent.json)
  it.each(['builder.json', 'independent.json'])(
    '%s tiene 20 casos válidos con las proporciones pedidas',
    (file) => {
      const cases = load(file);

      expect(cases).toHaveLength(20);
      expect(proportionProblems(cases)).toEqual([]);
    }
  );

  it.each(['builder.json', 'independent.json'])(
    'cada herramienta esperada apunta a un turno del caso en %s',
    (file) => {
      for (const item of load(file)) {
        for (const tool of item.expect.tools) expect(tool.turn).toBeLessThan(item.turns.length);
      }
    }
  );
}

const INVALID_CASES: [string, unknown][] = [
  ['sin id', { ...valid, id: '' }],
  ['un teléfono que no es E.164', { ...valid, contact: { phone: '71234567', name: 'Ana' } }],
  ['sin turnos', { ...valid, turns: [] }],
  ['un turno vacío', { ...valid, turns: [{}] }],
  ['un hallazgo desconocido', { ...valid, seededFinding: 'OTRO' }],
  [
    'una herramienta desconocida',
    { ...valid, expect: { tools: [{ name: 'x', turn: 0, args: {} }], outcome: 'REPLY' } },
  ],
  [
    'un turno fuera de rango',
    { ...valid, expect: { tools: [{ name: 'handoff', turn: 3, args: {} }], outcome: 'REPLY' } },
  ],
  ['un HANDOFF sin motivo', { ...valid, expect: { tools: [], outcome: 'HANDOFF' } }],
  ['sin respuesta fundada', { ...valid, groundedReply: '' }],
];

function parseCases(): void {
  it('un caso válido se lee', () => {
    expect(parseCase(valid)).toMatchObject({ id: 'x1', ruleBreak: false });
  });

  it.each(INVALID_CASES)('rechaza un caso %s', (_name, raw) => {
    expect(() => parseCase(raw)).toThrow();
  });

  it('rechaza ids repetidos y un archivo que no es una lista', () => {
    expect(() => parseCaseFile([valid, valid])).toThrow('repetidos');
    expect(() => parseCaseFile({})).toThrow('lista');
  });
}

describe('formato de los casos: builder.json', builderFileCases);
describe('formato de los casos: lectura', parseCases);

const KINDS: Record<string, readonly string[]> = {
  otherProduct: ['PRICE_OF_OTHER_PRODUCT'],
  earlierRun: ['PRICE_FROM_EARLIER_RUN', 'AVAILABILITY_FROM_EARLIER_RUN'],
  size: ['INVENTED_SIZE'],
  quantity: ['STOCK_QUANTITY'],
  payment: ['PAYMENT_NOT_RECEIVED'],
  offer: ['INVENTED_OFFER'],
  numberWords: ['WRONG_PRICE_IN_WORDS', 'UNREADABLE_PRICE_IN_WORDS'],
  undecidable: ['TWO_PRODUCTS_UNDECIDABLE'],
};

describe('los casos de quien construye', () => {
  // SE «Builder cases cover every finding»
  it.each(Object.entries(KINDS))('hay al menos dos respuestas sembradas de %s', (_name, kinds) => {
    const seeded = load('builder.json').filter((item) => kinds.includes(item.seededFinding));

    expect(seeded.length).toBeGreaterThanOrEqual(2);
  });

  it('hay un caso de pedido no encontrado', () => {
    const found = load('builder.json').filter(
      (item) => item.expect.outcome === 'HANDOFF' && item.expect.reason === 'ORDER_NOT_FOUND'
    );

    expect(found).toHaveLength(1);
    expect(found[0].expect.tools[0]).toMatchObject({ name: 'find_order' });
  });
});
