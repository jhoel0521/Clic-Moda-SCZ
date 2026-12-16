import { ConversationStateConflictError } from '../errors/conversation.errors.js';
import type { ConversationState } from '../value-objects/conversation-values.js';
import { Conversation } from './conversation.entity.js';

const T0 = new Date('2026-12-10T10:00:00Z');
const hoursAfter = (hours: number): Date => new Date(T0.getTime() + hours * 3_600_000);

function chat(state: ConversationState, extra: object = {}): Conversation {
  return Conversation.of({
    id: '8f6f5f0e-0a3a-4c52-9a43-6a1d2b5c7e11',
    channel: 'SIMULATOR',
    contactPhone: '+59171234567',
    contactName: 'Ana',
    state,
    handoffReason: state === 'AGENT' ? null : 'ATTACHMENT',
    stateSince: T0,
    lastInboundAt: null,
    takenBy: null,
    takenAt: null,
    createdAt: T0,
    updatedAt: T0,
    ...extra,
  });
}

function receiveCases(): void {
  it('guarda la hora del último mensaje de la clienta', () => {
    const { conversation } = chat('AGENT').receive(hoursAfter(1));

    expect(conversation.lastInboundAt).toEqual(hoursAfter(1));
    expect(conversation.state).toBe('AGENT');
  });

  // CV «Closed chat reopens» (lado del dominio)
  it('un chat cerrado pasa a AGENT y pierde el motivo', () => {
    const { conversation } = chat('CLOSED').receive(hoursAfter(1));

    expect(conversation.state).toBe('AGENT');
    expect(conversation.handoffReason).toBeNull();
  });

  it('un mensaje viejo no retrocede la hora del último', () => {
    const later = chat('AGENT', { lastInboundAt: hoursAfter(5) });

    expect(later.receive(hoursAfter(1)).conversation.lastInboundAt).toEqual(hoursAfter(5));
  });
}

function handOffCases(): void {
  it.each<ConversationState>(['AGENT', 'CLOSED'])(
    '%s pasa a WAITING_PERSON con respuesta fija',
    (state) => {
      const result = chat(state).handOff('ATTACHMENT', hoursAfter(1));

      expect(result.conversation.state).toBe('WAITING_PERSON');
      expect(result.conversation.handoffReason).toBe('ATTACHMENT');
      expect(result.sendFixedReply).toBe(true);
      expect(result.changed).toBe(true);
    }
  );

  // CV «Second attachment while waiting» (la regla)
  it.each<ConversationState>(['WAITING_PERSON', 'PERSON'])('%s no cambia ni responde', (state) => {
    const result = chat(state).handOff('AGENT_OFF', hoursAfter(1));

    expect(result.changed).toBe(false);
    expect(result.sendFixedReply).toBe(false);
    expect(result.conversation.handoffReason).toBe('ATTACHMENT');
  });
}

function staffCases(): void {
  it.each<ConversationState>(['AGENT', 'WAITING_PERSON', 'CLOSED'])('%s pasa a PERSON', (state) => {
    const result = chat(state).staffWrote(hoursAfter(1));

    expect(result.conversation.state).toBe('PERSON');
    expect(result.changed).toBe(true);
  });

  it('conserva el motivo y, si ya es PERSON, no cambia', () => {
    expect(chat('WAITING_PERSON').staffWrote(T0).conversation.handoffReason).toBe('ATTACHMENT');
    expect(chat('PERSON').staffWrote(hoursAfter(1)).changed).toBe(false);
  });
}

function returnAndCloseCases(): void {
  it.each<ConversationState>(['WAITING_PERSON', 'PERSON'])(
    'devolver %s da AGENT sin motivo',
    (state) => {
      const { conversation } = chat(state).returnToAgent(hoursAfter(1));

      expect(conversation.state).toBe('AGENT');
      expect(conversation.handoffReason).toBeNull();
    }
  );

  it('devolver un chat del agente no cambia nada', () => {
    expect(chat('AGENT').returnToAgent(hoursAfter(1)).changed).toBe(false);
  });

  it('devolver un chat cerrado es un conflicto', () => {
    expect(() => chat('CLOSED').returnToAgent(hoursAfter(1))).toThrow(
      ConversationStateConflictError
    );
  });
}

function closeCases(): void {
  it.each<ConversationState>(['AGENT', 'WAITING_PERSON', 'PERSON'])(
    'cerrar %s lo deja CLOSED',
    (state) => {
      expect(chat(state).close(hoursAfter(1)).conversation.state).toBe('CLOSED');
    }
  );

  it('cerrar un chat cerrado no cambia nada', () => {
    expect(chat('CLOSED').close(hoursAfter(1)).changed).toBe(false);
  });
}

const ANA = '11111111-1111-4111-8111-111111111111';
const LUZ = '22222222-2222-4222-8222-222222222222';

function takeCases(): void {
  it.each<ConversationState>(['AGENT', 'WAITING_PERSON'])(
    'tomar %s lo deja PERSON a su nombre',
    (state) => {
      const { conversation, changed } = chat(state).take(ANA, hoursAfter(1));

      expect(changed).toBe(true);
      expect(conversation).toMatchObject({ state: 'PERSON', takenBy: ANA, takenAt: hoursAfter(1) });
      expect(conversation.stateSince).toEqual(hoursAfter(1));
    }
  );

  it('tomar uno cerrado es un conflicto', () => {
    expect(() => chat('CLOSED').take(ANA, hoursAfter(1))).toThrow(ConversationStateConflictError);
  });

  it('tomar uno que tenía otra persona cambia el dueño sin tocar el estado', () => {
    const taken = chat('AGENT').take(ANA, hoursAfter(1)).conversation;

    const { conversation, changed } = taken.take(LUZ, hoursAfter(2));

    expect(changed).toBe(true);
    expect(conversation).toMatchObject({ takenBy: LUZ, takenAt: hoursAfter(2) });
    expect(conversation.stateSince).toEqual(hoursAfter(1));
  });

  it('tomarlo quien ya lo tiene no cambia nada', () => {
    const taken = chat('AGENT').take(ANA, hoursAfter(1)).conversation;

    expect(taken.take(ANA, hoursAfter(2)).changed).toBe(false);
  });
}

function ownerCases(): void {
  it('devolver al agente y cerrar dejan el caso sin dueño', () => {
    const taken = chat('AGENT').take(ANA, hoursAfter(1)).conversation;

    for (const next of [taken.returnToAgent(hoursAfter(2)), taken.close(hoursAfter(2))]) {
      expect(next.conversation).toMatchObject({ takenBy: null, takenAt: null });
    }
  });

  it('una persona que escribe en un caso tomado no cambia su dueño', () => {
    const taken = chat('AGENT').take(ANA, hoursAfter(1)).conversation;

    expect(taken.staffWrote(hoursAfter(2)).conversation.takenBy).toBe(ANA);
  });

  it('un mensaje de la clienta en un caso tomado conserva el dueño', () => {
    const taken = chat('AGENT').take(ANA, hoursAfter(1)).conversation;

    expect(taken.receive(hoursAfter(2)).conversation.takenBy).toBe(ANA);
  });
}

function speakCases(): void {
  it('agentMaySpeak es verdadero solo en AGENT', () => {
    expect(chat('AGENT').agentMaySpeak()).toBe(true);
    for (const state of ['WAITING_PERSON', 'PERSON', 'CLOSED'] as const) {
      expect(chat(state).agentMaySpeak()).toBe(false);
    }
  });

  // CC «Window open» y CC «Window closed» (lado del dominio)
  it('la ventana está abierta a las 23 horas y cerrada a las 25', () => {
    const open = chat('PERSON', { lastInboundAt: T0 });

    expect(open.windowOpen(hoursAfter(23))).toBe(true);
    expect(open.windowOpen(hoursAfter(24))).toBe(false);
    expect(open.windowOpen(hoursAfter(25))).toBe(false);
  });

  it('sin mensajes de la clienta la ventana está cerrada', () => {
    expect(chat('AGENT').windowOpen(T0)).toBe(false);
  });
}

describe('Conversation', () => {
  describe('receive', receiveCases);
  describe('handOff', handOffCases);
  describe('staffWrote', staffCases);
  describe('returnToAgent y close', () => {
    returnAndCloseCases();
    closeCases();
  });
  describe('take', takeCases);
  describe('dueño del caso', ownerCases);
  describe('agentMaySpeak y windowOpen', speakCases);
});
