import { ConversationStateConflictError } from '../errors/conversation.errors.js';
import {
  type Channel,
  type ConversationState,
  type HandoffReason,
  WINDOW_MS,
} from '../value-objects/conversation-values.js';

export interface ConversationProps {
  readonly id: string;
  readonly channel: Channel;
  readonly contactPhone: string;
  readonly contactName: string | null;
  readonly state: ConversationState;
  readonly handoffReason: HandoffReason | null;
  readonly stateSince: Date;
  readonly lastInboundAt: Date | null;
  // La persona que tomó el caso y cuándo: los dos nulos o los dos con valor.
  readonly takenBy: string | null;
  readonly takenAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

// Resultado de una transición: la conversación nueva y si algo cambió (si no, no hay nada que escribir).
export interface Transition {
  readonly conversation: Conversation;
  readonly changed: boolean;
}

export interface HandOffTransition extends Transition {
  // Verdadero solo si el chat acaba de pasar a una persona: entonces sale la respuesta fija.
  readonly sendFixedReply: boolean;
}

// Una conversación por canal y número. Cada transición es una función pura que devuelve otra
// conversación; guardarla (y bloquear la fila mientras tanto) es cosa del repositorio.
export class Conversation {
  private constructor(private readonly props: ConversationProps) {}

  static of(props: ConversationProps): Conversation {
    return new Conversation(props);
  }

  get id(): string {
    return this.props.id;
  }
  get channel(): Channel {
    return this.props.channel;
  }
  get contactPhone(): string {
    return this.props.contactPhone;
  }
  get contactName(): string | null {
    return this.props.contactName;
  }
  get state(): ConversationState {
    return this.props.state;
  }
  get handoffReason(): HandoffReason | null {
    return this.props.handoffReason;
  }
  get stateSince(): Date {
    return this.props.stateSince;
  }
  get lastInboundAt(): Date | null {
    return this.props.lastInboundAt;
  }
  get takenBy(): string | null {
    return this.props.takenBy;
  }
  get takenAt(): Date | null {
    return this.props.takenAt;
  }
  get createdAt(): Date {
    return this.props.createdAt;
  }
  get updatedAt(): Date {
    return this.props.updatedAt;
  }

  toProps(): ConversationProps {
    return this.props;
  }

  // La clienta escribió: abre la ventana de 24 horas y un chat cerrado vuelve al agente.
  receive(at: Date): Transition {
    const last = this.props.lastInboundAt;
    const lastInboundAt = last && last > at ? last : at;
    if (this.props.state !== 'CLOSED') return this.with({ lastInboundAt }, at, true);
    return this.with({ lastInboundAt, ...this.enter('AGENT', null, at) }, at, true);
  }

  handOff(reason: HandoffReason, now: Date): HandOffTransition {
    if (this.props.state === 'WAITING_PERSON' || this.props.state === 'PERSON') {
      return { conversation: this, changed: false, sendFixedReply: false };
    }
    const next = this.with(this.enter('WAITING_PERSON', reason, now), now, true);
    return { ...next, sendFixedReply: true };
  }

  // Una persona escribió: el chat queda en sus manos y conserva el motivo con el que llegó (y su dueño, si lo hay).
  staffWrote(now: Date): Transition {
    if (this.props.state === 'PERSON') return this.unchanged();
    return this.with({ state: 'PERSON', stateSince: now }, now, true);
  }

  // Una persona toma el caso: queda en `PERSON` a su nombre, aunque lo tuviera otra. Uno cerrado es un
  // conflicto. Tomarlo quien ya lo tiene no cambia nada.
  take(by: string, now: Date): Transition {
    const { state, takenBy } = this.props;
    if (state === 'CLOSED') throw new ConversationStateConflictError();
    if (state === 'PERSON' && takenBy === by) return this.unchanged();
    const entering = state === 'PERSON' ? {} : { state: 'PERSON' as const, stateSince: now };
    return this.with({ ...entering, takenBy: by, takenAt: now }, now, true);
  }

  returnToAgent(now: Date): Transition {
    if (this.props.state === 'CLOSED') throw new ConversationStateConflictError();
    if (this.props.state === 'AGENT') return this.unchanged();
    return this.with(this.enter('AGENT', null, now), now, true);
  }

  close(now: Date): Transition {
    if (this.props.state === 'CLOSED') return this.unchanged();
    return this.with(this.enter('CLOSED', null, now), now, true);
  }

  // El perfil del contacto cambió (el nombre de WhatsApp puede cambiar): no es una transición de estado.
  withContactName(name: string | null): Conversation {
    return new Conversation({ ...this.props, contactName: name });
  }

  // Solo el agente responde solo, y solo en un chat que atiende.
  agentMaySpeak(): boolean {
    return this.props.state === 'AGENT';
  }

  // El negocio escribe con libertad hasta 24 horas después del último mensaje de la clienta.
  windowOpen(now: Date): boolean {
    const last = this.props.lastInboundAt;
    return last !== null && now.getTime() - last.getTime() < WINDOW_MS;
  }

  private enter(
    state: ConversationState,
    handoffReason: HandoffReason | null,
    now: Date
  ): Partial<ConversationProps> {
    return { state, handoffReason, stateSince: now, takenBy: null, takenAt: null };
  }

  private with(change: Partial<ConversationProps>, now: Date, changed: boolean): Transition {
    const conversation = new Conversation({ ...this.props, ...change, updatedAt: now });
    return { conversation, changed };
  }

  private unchanged(): Transition {
    return { conversation: this, changed: false };
  }
}
