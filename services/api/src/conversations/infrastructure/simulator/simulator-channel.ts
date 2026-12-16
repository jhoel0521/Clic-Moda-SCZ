import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  ChannelRejectedError,
  type ChannelPort,
  type ChannelSendResult,
  type OutboundChannelMessage,
} from '../../application/ports/channel.port.js';

const E164 = /^\+[1-9]\d{7,14}$/;

// El canal del simulador del panel: lo que «recibe el teléfono» queda en `simulator_deliveries` y nada
// sale a WhatsApp. Enviar dos veces el mismo mensaje da el mismo id y una sola entrega.
@Injectable()
export class SimulatorChannel implements ChannelPort {
  constructor(private readonly dataSource: DataSource) {}

  async send(message: OutboundChannelMessage): Promise<ChannelSendResult> {
    if (!E164.test(message.to)) throw new ChannelRejectedError();
    const providerMessageId = `sim-${message.messageId}`;
    await this.dataSource.query(
      `INSERT INTO simulator_deliveries (id, provider_message_id, to_phone, body)
       VALUES ($1, $2, $3, $4) ON CONFLICT (provider_message_id) DO NOTHING`,
      [randomUUID(), providerMessageId, message.to, message.body]
    );
    return { providerMessageId };
  }
}
