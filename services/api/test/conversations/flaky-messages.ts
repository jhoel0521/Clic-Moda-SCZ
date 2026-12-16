import type { ConversationMessagesRepository } from '../../src/conversations/domain/conversation-messages.repository.port.js';

type Method = keyof ConversationMessagesRepository;

// Solo estos nombres se delegan: Nest mira otras propiedades (`then`, `onModuleInit`…) y no deben existir.
const METHODS: readonly string[] = [
  'receive',
  'claimNextInbound',
  'finishInbound',
  'findById',
  'replyTo',
  'saveReply',
  'saveStaffMessage',
  'handOff',
  'claimOutbound',
  'markSent',
  'markFailed',
  'markDiscarded',
  'failStaleSending',
  'messages',
  'history',
  'attachment',
] satisfies Method[];

// Envuelve el repositorio real de mensajes para que una llamada falle una vez (por ejemplo `markSent`,
// la caída entre enviar y marcar). El real se pone con `use` en `beforeInit`, cuando ya hay base.
export class FlakyMessages {
  private inner: ConversationMessagesRepository | null = null;
  private readonly failures = new Set<string>();

  readonly repository = new Proxy({} as ConversationMessagesRepository, {
    get: (_target, property) => {
      if (typeof property !== 'string' || !METHODS.includes(property)) return undefined;
      return async (...args: unknown[]) => {
        if (this.failures.delete(property)) throw new Error(`Fallo inyectado en ${property}`);
        const inner = this.inner as unknown as Record<
          string,
          (...a: unknown[]) => Promise<unknown>
        >;
        return inner[property]?.(...args);
      };
    },
  });

  use(inner: ConversationMessagesRepository): void {
    this.inner = inner;
  }

  failNext(method: Method): void {
    this.failures.add(method);
  }
}
