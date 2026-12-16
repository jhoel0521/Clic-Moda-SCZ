export interface OutboundChannelMessage {
  readonly messageId: string;
  // Teléfono E.164 de la clienta.
  readonly to: string;
  readonly body: string;
}

export interface ChannelSendResult {
  readonly providerMessageId: string;
}

// El canal sabe que el mensaje NO salió (destino inválido, rechazo del proveedor). Cualquier otra
// excepción significa que no se sabe si salió.
export class ChannelRejectedError extends Error {
  constructor(message = 'El canal rechazó el mensaje') {
    super(message);
    this.name = 'ChannelRejectedError';
  }
}

// El canal por el que salen los mensajes a la clienta. Hoy lo cumple el simulador del panel; el
// adaptador real pasa la misma suite de contrato.
export interface ChannelPort {
  send(message: OutboundChannelMessage): Promise<ChannelSendResult>;
}

export const CHANNEL = Symbol('ChannelPort');
