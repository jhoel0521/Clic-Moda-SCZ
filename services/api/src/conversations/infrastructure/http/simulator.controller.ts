import {
  Body,
  Controller,
  Inject,
  NotFoundException,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Roles } from '../../../identity/infrastructure/http/roles.decorator.js';
import type { ReceiveInboundResult } from '../../application/dtos/conversation.dtos.js';
import {
  CHANNEL_SETTINGS,
  type ChannelSettings,
} from '../../application/ports/channel-settings.js';
import { ReceiveInboundUseCase } from '../../application/use-cases/receive-inbound.use-case.js';
import { type SimulatorFieldsDto, simulatorFieldsSchema } from './conversations.dto.js';

// Lo único que se usa del archivo que entrega multer.
interface UploadedBytes {
  buffer: Buffer;
}

// El tope más alto que admite CHANNEL_ATTACHMENT_MAX_BYTES, más uno: multer corta un archivo mayor con
// 413 y el caso de uso rechaza con 422 `file` lo que pase del tope configurado.
const MULTER_LIMIT = 10_485_760 + 1;

// «Escribir como clienta» del simulador del panel: solo el Gerente y solo con el adaptador del simulador.
@Roles('GERENTE')
@Controller('channel/simulator')
export class SimulatorController {
  constructor(
    private readonly receive: ReceiveInboundUseCase,
    @Inject(CHANNEL_SETTINGS) private readonly settings: ChannelSettings
  ) {}

  @Post('inbound')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MULTER_LIMIT } }))
  async inbound(
    @UploadedFile() file: UploadedBytes | undefined,
    @Body({ schema: simulatorFieldsSchema }) fields: SimulatorFieldsDto
  ): Promise<ReceiveInboundResult> {
    if (this.settings.adapter !== 'simulator') throw new NotFoundException();
    return this.receive.execute({
      channel: 'SIMULATOR',
      externalId: fields.externalId,
      phone: fields.phone,
      name: fields.name ?? null,
      body: fields.body ?? null,
      attachment: file ? { bytes: file.buffer } : null,
    });
  }
}
