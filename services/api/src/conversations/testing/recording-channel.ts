import {
  ChannelRejectedError,
  type ChannelPort,
  type ChannelSendResult,
  type OutboundChannelMessage,
} from '../application/ports/channel.port.js';

const E164 = /^\+[1-9]\d{7,14}$/;

export interface Delivery {
  readonly providerMessageId: string;
  readonly body: string;
}

// Canal de prueba: anota cada llamada y lo que «recibió el teléfono». `failNext` inyecta un rechazo
// (el canal sabe que no salió) o una pérdida (no se sabe), una sola vez.
export class RecordingChannel implements ChannelPort {
  readonly calls: OutboundChannelMessage[] = [];
  private readonly delivered = new Map<string, Map<string, Delivery>>();
  private failure: 'reject' | 'lost' | null = null;

  // Vuelve al estado de recién creado (una e2e reutiliza el mismo canal en cada caso).
  reset(): void {
    this.calls.length = 0;
    this.delivered.clear();
    this.failure = null;
  }

  failNext(kind: 'reject' | 'lost'): void {
    this.failure = kind;
  }

  async send(message: OutboundChannelMessage): Promise<ChannelSendResult> {
    this.calls.push(message);
    const failure = this.failure;
    this.failure = null;
    if (failure === 'lost') throw new Error('Se perdió la conexión con el canal');
    if (failure === 'reject' || !E164.test(message.to)) throw new ChannelRejectedError();
    const providerMessageId = `rec-${message.messageId}`;
    const mine = this.delivered.get(message.to) ?? new Map<string, Delivery>();
    mine.set(providerMessageId, { providerMessageId, body: message.body });
    this.delivered.set(message.to, mine);
    return { providerMessageId };
  }

  // Lo que recibió ese teléfono, en el orden en que llegó.
  async received(to: string): Promise<Delivery[]> {
    return [...(this.delivered.get(to)?.values() ?? [])];
  }

  callsTo(to: string): OutboundChannelMessage[] {
    return this.calls.filter((call) => call.to === to);
  }
}
