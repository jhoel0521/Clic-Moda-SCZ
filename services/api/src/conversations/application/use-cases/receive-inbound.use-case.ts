import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import {
  FieldValidationError,
  type FieldIssue,
} from '../../../shared/domain/errors/domain.error.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import { attachmentKind } from '../../domain/attachment-kind.js';
import {
  CONVERSATION_MESSAGES,
  type ConversationMessagesRepository,
  type ReceiveInput,
} from '../../domain/conversation-messages.repository.port.js';
import { ContactName } from '../../domain/value-objects/contact-name.vo.js';
import { ContactPhone } from '../../domain/value-objects/contact-phone.vo.js';
import { MessageBody } from '../../domain/value-objects/message-body.vo.js';
import type { ReceiveInboundCommand, ReceiveInboundResult } from '../dtos/conversation.dtos.js';
import { CHANNEL_SETTINGS, type ChannelSettings } from '../ports/channel-settings.js';

const MAX_EXTERNAL_ID = 128;
const MB = 1_048_576;

// Corre `parse` y, si lanza un error de campos, lo suma a `issues` y devuelve nulo.
function capture<T>(issues: FieldIssue[], parse: () => T): T | null {
  try {
    return parse();
  } catch (error) {
    if (!(error instanceof FieldValidationError)) throw error;
    issues.push(...error.issues);
    return null;
  }
}

// Guarda un mensaje de la clienta una sola vez por canal y por su id externo. Los errores de todos los
// campos salen juntos en un solo FieldValidationError.
@Injectable()
export class ReceiveInboundUseCase implements UseCase<ReceiveInboundCommand, ReceiveInboundResult> {
  constructor(
    @Inject(CONVERSATION_MESSAGES) private readonly messages: ConversationMessagesRepository,
    @Inject(CLOCK) private readonly clock: ClockPort,
    @Inject(CHANNEL_SETTINGS) private readonly settings: ChannelSettings
  ) {}

  async execute(command: ReceiveInboundCommand): Promise<ReceiveInboundResult> {
    const now = this.clock.now();
    const issues: FieldIssue[] = [];
    const phone = capture(issues, () => ContactPhone.of(command.phone));
    const attachment = this.checkAttachment(command, issues);
    const body = this.checkBody(command, Boolean(command.attachment), issues);
    if (!command.externalId || command.externalId.length > MAX_EXTERNAL_ID) {
      issues.push({ field: 'externalId', message: 'Falta el id del mensaje' });
    }
    if (issues.length > 0 || !phone) throw new FieldValidationError(issues);
    const input: ReceiveInput = {
      channel: command.channel,
      externalId: command.externalId,
      phone: phone.value,
      name: ContactName.parse(command.name)?.value ?? null,
      body,
      attachment,
      receivedAt: command.receivedAt ?? now,
    };
    return this.messages.receive(input, now);
  }

  private checkBody(command: ReceiveInboundCommand, hasFile: boolean, issues: FieldIssue[]) {
    const text = command.body?.trim() ?? '';
    if (text.length === 0 && hasFile) return null;
    return capture(issues, () => MessageBody.of(text))?.value ?? null;
  }

  private checkAttachment(command: ReceiveInboundCommand, issues: FieldIssue[]) {
    if (!command.attachment) return null;
    const { bytes } = command.attachment;
    const contentType = attachmentKind(bytes);
    if (contentType && bytes.length <= this.settings.attachmentMaxBytes) {
      return { bytes, contentType };
    }
    const mb = Math.round(this.settings.attachmentMaxBytes / MB);
    const message = `Solo fotos JPG, PNG o WebP, o PDF, de hasta ${String(mb)} MB`;
    issues.push({ field: 'file', message });
    return null;
  }
}
