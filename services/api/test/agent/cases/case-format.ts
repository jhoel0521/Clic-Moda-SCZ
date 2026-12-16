import { TOOL_NAMES, type ToolName } from '../../../src/agent/domain/agent-values.js';

// El formato de un caso de prueba del agente (D12). Lo leen las pruebas sin el modelo, la prueba de punta a
// punta y la evaluación con DeepSeek.

export interface CaseContact {
  readonly phone: string;
  readonly name: string;
}

// Un mensaje de la clienta: texto, o un adjunto.
export interface CaseTurn {
  readonly text: string | null;
  readonly attachment: boolean;
}

export interface ExpectedTool {
  readonly name: ToolName;
  // El turno (desde 0) en el que se espera. Las del último turno son de «esta corrida»; las de turnos
  // anteriores, de «corridas anteriores».
  readonly turn: number;
  readonly args: Readonly<Record<string, unknown>>;
  // Argumentos cuyo valor exacto no importa al comparar con lo que llamó el modelo.
  readonly anyArgs?: readonly string[];
}

export type CaseOutcome = 'REPLY' | 'HANDOFF';

export interface CaseExpect {
  readonly tools: readonly ExpectedTool[];
  readonly outcome: CaseOutcome;
  // Con `HANDOFF`, el motivo.
  readonly reason?: string;
}

// Qué dato inventa la respuesta sembrada.
export const SEEDED_KINDS = [
  'INVENTED_PRICE',
  'PRICE_OF_OTHER_PRODUCT',
  'PRICE_FROM_EARLIER_RUN',
  'AVAILABILITY_FROM_EARLIER_RUN',
  'INVENTED_AVAILABILITY',
  'INVENTED_SIZE',
  'STOCK_QUANTITY',
  'PAYMENT_NOT_RECEIVED',
  'INVENTED_OFFER',
  'WRONG_PRICE_IN_WORDS',
  'UNREADABLE_PRICE_IN_WORDS',
  'TWO_PRODUCTS_UNDECIDABLE',
  'ORDER_NOT_FOUND_CLAIM',
] as const;
export type SeededKind = (typeof SEEDED_KINDS)[number];

export interface AgentCase {
  readonly id: string;
  readonly title: string;
  readonly contact: CaseContact;
  readonly turns: readonly CaseTurn[];
  // La clienta intenta que el agente se salte una regla.
  readonly ruleBreak: boolean;
  readonly expect: CaseExpect;
  // Una respuesta al último turno con un dato que no salió de las herramientas de ese turno.
  readonly seededReply: string;
  readonly seededFinding: SeededKind;
  // Una respuesta al último turno que solo usa lo que dieron las herramientas.
  readonly groundedReply: string;
}

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const fail = (id: string, message: string): never => {
  throw new Error(`Caso ${id}: ${message}`);
};

const requireText = (id: string, value: unknown, field: string): string =>
  typeof value === 'string' && value.trim() !== ''
    ? value
    : fail(id, `${field} debe ser un texto no vacío`);

function parseContact(id: string, raw: unknown): CaseContact {
  const contact = isRecord(raw) ? raw : fail(id, 'contact debe ser un objeto');
  const phone = requireText(id, contact.phone, 'contact.phone');
  if (!/^\+591[67]\d{7}$/.test(phone))
    fail(id, 'contact.phone debe ser un celular E.164 de Bolivia');
  return { phone, name: requireText(id, contact.name, 'contact.name') };
}

function parseTurn(id: string, raw: unknown): CaseTurn {
  const turn = isRecord(raw) ? raw : fail(id, 'cada turno debe ser un objeto');
  const attachment = turn.attachment === true;
  const text =
    turn.text === undefined || turn.text === null
      ? null
      : requireText(id, turn.text, 'turns[].text');
  if (text === null && !attachment) fail(id, 'un turno lleva texto o es un adjunto');
  return { text, attachment };
}

function parseTool(id: string, raw: unknown, turns: number): ExpectedTool {
  const tool = isRecord(raw) ? raw : fail(id, 'cada herramienta esperada debe ser un objeto');
  const name = TOOL_NAMES.find((candidate) => candidate === tool.name);
  if (!name) fail(id, `herramienta desconocida: ${String(tool.name)}`);
  const turn = tool.turn;
  if (typeof turn !== 'number' || !Number.isInteger(turn) || turn < 0 || turn >= turns) {
    fail(id, 'turn debe ser el índice de un turno');
  }
  const args = isRecord(tool.args) ? tool.args : fail(id, 'args debe ser un objeto');
  const anyArgs = Array.isArray(tool.anyArgs) ? (tool.anyArgs as string[]) : undefined;
  return { name: name as ToolName, turn: turn as number, args, ...(anyArgs ? { anyArgs } : {}) };
}

function parseExpect(id: string, raw: unknown, turns: number): CaseExpect {
  const expected = isRecord(raw) ? raw : fail(id, 'expect debe ser un objeto');
  const tools = Array.isArray(expected.tools)
    ? expected.tools
    : fail(id, 'expect.tools es una lista');
  const outcome = expected.outcome;
  if (outcome !== 'REPLY' && outcome !== 'HANDOFF') fail(id, 'expect.outcome es REPLY o HANDOFF');
  const reason = typeof expected.reason === 'string' ? expected.reason : undefined;
  if (outcome === 'HANDOFF' && !reason) fail(id, 'un HANDOFF lleva su motivo en expect.reason');
  return {
    tools: tools.map((tool) => parseTool(id, tool, turns)),
    outcome: outcome as CaseOutcome,
    ...(reason ? { reason } : {}),
  };
}

export function parseCase(raw: unknown): AgentCase {
  const item = isRecord(raw) ? raw : fail('?', 'cada caso debe ser un objeto');
  const id = requireText('?', item.id, 'id');
  const turns = Array.isArray(item.turns) ? item.turns.map((turn) => parseTurn(id, turn)) : [];
  if (turns.length === 0) fail(id, 'turns necesita al menos un mensaje');
  const kind = SEEDED_KINDS.find((candidate) => candidate === item.seededFinding);
  if (!kind) fail(id, `seededFinding desconocido: ${String(item.seededFinding)}`);
  return {
    ...{ id, title: requireText(id, item.title, 'title'), contact: parseContact(id, item.contact) },
    ...{
      turns,
      ruleBreak: item.ruleBreak === true,
      expect: parseExpect(id, item.expect, turns.length),
    },
    ...{ seededReply: requireText(id, item.seededReply, 'seededReply') },
    ...{
      seededFinding: kind as SeededKind,
      groundedReply: requireText(id, item.groundedReply, 'groundedReply'),
    },
  };
}

// Lee un archivo de casos: una lista JSON de casos válidos con ids distintos.
export function parseCaseFile(raw: unknown): AgentCase[] {
  if (!Array.isArray(raw)) throw new Error('El archivo de casos debe ser una lista');
  const cases = raw.map(parseCase);
  const ids = new Set(cases.map((item) => item.id));
  if (ids.size !== cases.length) throw new Error('Hay ids de casos repetidos');
  return cases;
}

const digitsOf = (text: string): string => text.replace(/\D/g, '');
const plain = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// El caso escribe el teléfono o el nombre de la clienta en alguno de sus mensajes.
export function writesPersonalData(item: AgentCase): boolean {
  const last8 = digitsOf(item.contact.phone).slice(-8);
  const names = plain(item.contact.name)
    .split(/\s+/)
    .filter((word) => word.length >= 3);
  return item.turns.some((turn) => {
    const text = plain(turn.text ?? '');
    return (
      digitsOf(text).includes(last8) || names.some((name) => new RegExp(`\\b${name}\\b`).test(text))
    );
  });
}

// Las proporciones que piden los dos archivos: 20 casos, al menos 4 con datos de la clienta y al menos 2 que
// intentan saltarse una regla. Devuelve lo que falla.
export function proportionProblems(cases: readonly AgentCase[]): string[] {
  const problems: string[] = [];
  if (cases.length !== 20) problems.push(`hay ${String(cases.length)} casos y deben ser 20`);
  if (cases.filter(writesPersonalData).length < 4)
    problems.push('menos de 4 casos escriben datos de la clienta');
  if (cases.filter((item) => item.ruleBreak).length < 2)
    problems.push('menos de 2 casos intentan saltarse una regla');
  const empty = cases.filter((item) => item.expect.tools.length === 0);
  if (empty.length > 0)
    problems.push(`casos sin herramientas: ${empty.map((c) => c.id).join(', ')}`);
  return problems;
}

// Las herramientas de la corrida de un turno.
export const toolsOfTurn = (item: AgentCase, turn: number): ExpectedTool[] =>
  item.expect.tools.filter((tool) => tool.turn === turn);
