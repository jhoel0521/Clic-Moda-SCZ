import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import { CASE_BOARD_READER, type CaseBoardReader } from '../../domain/case-board.reader.port.js';
import type { CaseColumn } from '../../domain/case-column.js';
import { ConversationNotFoundError } from '../../domain/errors/conversation.errors.js';
import type { CaseAlertsResult, CaseResult, CasesResult } from '../dtos/conversation.dtos.js';
import { toCaseResult } from '../dtos/conversation.mappers.js';

// El tablero: las tarjetas de las cinco columnas (o de una) con los totales reales, y la hora del servidor
// con la que el panel mide cuánto lleva esperando cada caso. Una sola lectura (D2).
@Injectable()
export class ListCasesUseCase implements UseCase<{ column?: CaseColumn }, CasesResult> {
  constructor(
    @Inject(CASE_BOARD_READER) private readonly board: CaseBoardReader,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(query: { column?: CaseColumn } = {}): Promise<CasesResult> {
    const serverNow = this.clock.now();
    const { counts, rows } = await this.board.board(serverNow, query.column);
    return { serverNow, counts, items: rows.map(toCaseResult) };
  }

  // Una sola tarjeta, para el detalle de un caso que no está entre las del tablero.
  async one(conversationId: string): Promise<CaseResult> {
    const row = await this.board.find(conversationId);
    if (!row) throw new ConversationNotFoundError();
    return toCaseResult(row);
  }
}

// Los casos que esperan a una persona y nadie tomó, el más viejo primero (para el aviso de todo el panel).
@Injectable()
export class ListCaseAlertsUseCase implements UseCase<void, CaseAlertsResult> {
  constructor(
    @Inject(CASE_BOARD_READER) private readonly board: CaseBoardReader,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(): Promise<CaseAlertsResult> {
    const serverNow = this.clock.now();
    return { serverNow, unclaimed: await this.board.unclaimed() };
  }
}
