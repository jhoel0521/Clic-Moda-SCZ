import type {
  ConversationResponderPort,
  ResponderDecision,
  ResponderInput,
} from '../application/ports/conversation-responder.port.js';
import type { Sleep } from '../../shared/infrastructure/clock/sleep.js';

export interface ScriptedOptions {
  // Cuánto tarda en responder (con `sleep`, normalmente el `FakeSleep` de la prueba).
  readonly waitMs?: number;
  readonly sleep?: Sleep;
}

// Un `Error` en la lista hace que quien responde falle en esa llamada.
export type ScriptedStep = ResponderDecision | Error;

const FALLBACK: ResponderDecision = { kind: 'REPLY', body: 'Hola, ¿en qué te ayudo?' };

// Quien responde en las pruebas: una lista fija de decisiones (la última se repite) y una espera opcional.
export class ScriptedResponder implements ConversationResponderPort {
  readonly calls: ResponderInput[] = [];

  constructor(
    private steps: ScriptedStep[] = [],
    private options: ScriptedOptions = {}
  ) {}

  // Cambia el guion y borra las llamadas anotadas: una e2e reutiliza el mismo respondedor en cada caso.
  reset(steps: ScriptedStep[] = [], options: ScriptedOptions = {}): void {
    this.steps = steps;
    this.options = options;
    this.calls.length = 0;
  }

  async respond(input: ResponderInput): Promise<ResponderDecision> {
    this.calls.push(input);
    const { waitMs, sleep } = this.options;
    if (waitMs && sleep) await sleep(waitMs);
    const step = this.steps.length > 1 ? this.steps.shift() : this.steps[0];
    if (step instanceof Error) throw step;
    return step ?? FALLBACK;
  }
}
