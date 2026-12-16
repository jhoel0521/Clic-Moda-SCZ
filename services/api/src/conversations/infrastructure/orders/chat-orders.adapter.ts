import { Injectable } from '@nestjs/common';
import {
  ExtendChatOrdersForAttachmentUseCase,
  HoldChatOrdersUseCase,
  ReleaseChatOrdersHoldUseCase,
} from '../../../orders/application/use-cases/chat-order-holds.use-cases.js';
import type { ChatOrdersPort } from '../../application/ports/chat-orders.port.js';

// El chat habla con los pedidos solo desde aquí (D3): llama a los casos de uso que `OrdersModule` exporta
// y no conoce nada de sus repositorios ni de inventario.
@Injectable()
export class ChatOrdersAdapter implements ChatOrdersPort {
  constructor(
    private readonly holdOrders: HoldChatOrdersUseCase,
    private readonly releaseOrders: ReleaseChatOrdersHoldUseCase,
    private readonly extendOrders: ExtendChatOrdersForAttachmentUseCase
  ) {}

  hold(phone: string): Promise<number> {
    return this.holdOrders.execute({ phone });
  }

  release(phone: string): Promise<number> {
    return this.releaseOrders.execute({ phone });
  }

  extendForAttachment(phone: string): Promise<number> {
    return this.extendOrders.execute({ phone });
  }
}
