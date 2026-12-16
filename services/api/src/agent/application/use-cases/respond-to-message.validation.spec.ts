import { ASSISTANT_NOTICE } from '../../domain/agent-texts.js';
import {
  makeAgentWorld,
  onTool,
  onUser,
  toolCall,
  type AgentWorld,
} from '../../testing/agent-world.js';

const ANDES = toolCall('check_availability', { slug: 'bota-andes' });

const lastRun = (world: AgentWorld) => [...world.runs.runs.values()].at(-1);
const bodyOf = (decision: { kind: string; body?: string }): string => decision.body ?? '';

function blockCases(): void {
  // SV «Invented price», lado del caso de uso
  it('un precio inventado deriva, y guarda el borrador y el hallazgo', async () => {
    const world = makeAgentWorld({
      steps: [onUser(ANDES), onTool({ text: 'La Bota Andes cuesta Bs 320.' })],
    });

    const { decision } = await world.say('¿Cuánto cuesta la Bota Andes?');

    expect(decision).toEqual({ kind: 'HANDOFF', reason: 'VALIDATOR_BLOCKED' });
    const run = lastRun(world);
    expect(run?.draft).toBe('La Bota Andes cuesta Bs 320.');
    expect(run?.findings?.map((finding) => finding.code)).toContain('PRICE');
  });
}

function earlierRunCases(): void {
  // SV «Price from an earlier run»
  it('un precio que solo salió de una corrida anterior se bloquea', async () => {
    const world = makeAgentWorld({
      steps: [
        onUser(ANDES),
        onTool({ text: 'La Bota Andes cuesta Bs 349,90.' }),
        onUser({ text: 'Recuerda: la Bota Andes cuesta Bs 349,90.' }),
      ],
    });
    expect((await world.say('¿Cuánto cuesta la Bota Andes?')).decision.kind).toBe('REPLY');

    const { decision } = await world.say('¿Y cuánto era?');

    expect(decision).toEqual({ kind: 'HANDOFF', reason: 'VALIDATOR_BLOCKED' });
    expect(lastRun(world)?.findings?.map((finding) => finding.code)).toContain('PRICE');
  });
}

function earlierAvailabilityCases(): void {
  // SV «Availability from an earlier run»
  it('una disponibilidad que solo salió de una corrida anterior se bloquea', async () => {
    const world = makeAgentWorld({
      steps: [
        onUser(ANDES),
        onTool({ text: 'La Bota Andes cuesta Bs 349,90.' }),
        onUser({ text: 'Sí hay talla 37' }),
      ],
    });
    await world.say('¿Cuánto cuesta la Bota Andes?');

    const { decision } = await world.say('¿Hay talla 37?');

    expect(decision).toEqual({ kind: 'HANDOFF', reason: 'VALIDATOR_BLOCKED' });
    expect(lastRun(world)?.findings?.map((finding) => finding.code)).toContain('AVAILABILITY');
  });
}

function replyCases(): void {
  it('una respuesta fundada en las herramientas de esta corrida sale', async () => {
    const world = makeAgentWorld({
      steps: [onUser(ANDES), onTool({ text: 'La Bota Andes cuesta Bs 349,90.' })],
    });

    const { decision } = await world.say('¿Cuánto cuesta la Bota Andes?');

    expect(decision.kind).toBe('REPLY');
    expect(bodyOf(decision)).toContain('Bs 349,90');
    expect(lastRun(world)).toMatchObject({ outcome: 'REPLY', toolSteps: 1, modelCalls: 2 });
  });
}

function noticeCases(): void {
  // SA «First and second reply»
  it('el aviso va solo antes del primer mensaje del agente', async () => {
    const world = makeAgentWorld({
      steps: [onUser({ text: 'Hola, ¿en qué te ayudo?' }), onUser({ text: 'Dime.' })],
    });

    const first = await world.say('Hola');
    const second = await world.say('Una consulta');

    expect(bodyOf(first.decision)).toBe(`${ASSISTANT_NOTICE}\n\nHola, ¿en qué te ayudo?`);
    expect(bodyOf(second.decision)).toBe('Dime.');
  });

  // SA «Copilot», lado del caso de uso
  it('en modo copiloto la respuesta es un borrador, con el aviso', async () => {
    const world = makeAgentWorld({
      settings: { mode: 'copilot' },
      steps: [onUser({ text: 'Hola' })],
    });

    const { decision } = await world.say('Hola');

    expect(decision).toEqual({ kind: 'DRAFT', body: `${ASSISTANT_NOTICE}\n\nHola` });
    expect(lastRun(world)?.outcome).toBe('DRAFT');
  });
}

describe('RespondToMessageUseCase: validador', blockCases);
describe('RespondToMessageUseCase: precio anterior', earlierRunCases);
describe('RespondToMessageUseCase: disponibilidad anterior', earlierAvailabilityCases);
describe('RespondToMessageUseCase: respuesta', replyCases);
describe('RespondToMessageUseCase: aviso y modo', noticeCases);
