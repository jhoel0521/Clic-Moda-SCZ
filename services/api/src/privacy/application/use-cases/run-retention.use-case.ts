import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import type {
  RetentionMode,
  RetentionReport,
  RetentionRun,
  RetentionTrigger,
} from '../../domain/retention-report.js';
import {
  RETENTION_REPOSITORY,
  type RetentionRepository,
} from '../../domain/retention.repository.port.js';
import { RetentionCutoffs } from '../../domain/value-objects/retention-cutoffs.vo.js';
import { ACCOUNT_ERASER, type AccountEraserPort } from '../ports/account-eraser.port.js';
import { RETENTION_SETTINGS, type RetentionSettings } from '../retention-settings.js';

export interface RunRetentionCommand {
  mode: RetentionMode;
  trigger: RetentionTrigger;
}

// Cuentas que se piden y se borran por vuelta.
export const IDLE_ACCOUNT_BATCH = 50;
const DAY_MS = 86_400_000;

// Una pasada del borrado por plazo (D5), simulada o real. `SIMULATE` solo cuenta; `APPLY` borra. La hora
// de las dos sale de CLOCK, y las dos terminan guardando su fila en `retention_runs`.
@Injectable()
export class RunRetentionUseCase implements UseCase<RunRetentionCommand, RetentionRun> {
  constructor(
    @Inject(RETENTION_REPOSITORY) private readonly repository: RetentionRepository,
    @Inject(ACCOUNT_ERASER) private readonly eraser: AccountEraserPort,
    @Inject(RETENTION_SETTINGS) private readonly settings: RetentionSettings,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: RunRetentionCommand): Promise<RetentionRun> {
    const startedAt = this.clock.now();
    const { neverPaidDays, idleAccountDays, agentLogDays } = this.settings;
    const cutoffs = RetentionCutoffs.fromDays(
      startedAt,
      neverPaidDays,
      idleAccountDays,
      agentLogDays
    );
    const report =
      command.mode === 'SIMULATE'
        ? await this.simulate(cutoffs)
        : await this.apply(cutoffs, startedAt, command.trigger);
    const { mode, trigger } = command;
    const finishedAt = this.clock.now();
    const run: RetentionRun = {
      ...{ ...report, startedAt, finishedAt, mode, trigger },
      ...{ neverPaidDays, idleAccountDays },
    };
    await this.repository.record(run);
    return run;
  }

  // Solo lee: no llama a ningún borrado ni al borrado de cuentas.
  private async simulate(cutoffs: RetentionCutoffs): Promise<RetentionReport> {
    const counts = await this.repository.count(cutoffs);
    const chats = await this.repository.countConversations(cutoffs);
    return {
      ...counts,
      accountsDeleted: await this.repository.countIdleAccounts(cutoffs),
      ordersHeldByCase: await this.repository.countHeldByCase(cutoffs),
      ordersHeldByStock: await this.repository.countHeldByStock(cutoffs),
      conversationsDeleted: chats.conversations,
      conversationsHeldByCase: chats.conversationsHeldByCase,
      agentLogsCleared: await this.repository.countAgentLogs(cutoffs),
    };
  }

  private pruneErasures(now: Date): Promise<void> {
    return this.eraser.prune(new Date(now.getTime() - (this.settings.backupDays + 1) * DAY_MS));
  }

  // Pedidos y clientas primero; los chats después, para que el de quien solo tenía pedidos sin pagar se
  // borre en esta misma pasada. Lo retenido se cuenta al final: es lo que quedó.
  private async apply(
    cutoffs: RetentionCutoffs,
    now: Date,
    trigger: RetentionTrigger
  ): Promise<RetentionReport> {
    const orders = await this.repository.purgeOrders(cutoffs);
    const customers = await this.repository.purgeCustomers(cutoffs);
    const conversationsDeleted = await this.repository.purgeConversations(cutoffs);
    const agentLogsCleared = await this.repository.clearAgentLogs(cutoffs);
    const accountsDeleted = await this.eraseIdleAccounts(cutoffs);
    const chats = await this.repository.countConversations(cutoffs);
    // Solo la pasada diaria (el servidor) poda: así un único proceso reescribe el archivo del registro.
    if (trigger === 'SWEEPER') await this.pruneErasures(now);
    return {
      ordersDeleted: orders.ordersDeleted,
      customersDeleted: orders.customersDeleted + customers,
      accountsDeleted,
      ordersHeldByCase: await this.repository.countHeldByCase(cutoffs),
      ordersHeldByStock: await this.repository.countHeldByStock(cutoffs),
      conversationsDeleted,
      conversationsHeldByCase: chats.conversationsHeldByCase,
      agentLogsCleared,
    };
  }

  // De a 50, hasta que la lista venga vacía o una vuelta no borre ninguna.
  private async eraseIdleAccounts(cutoffs: RetentionCutoffs): Promise<number> {
    let total = 0;
    for (;;) {
      const ids = await this.repository.idleAccounts(cutoffs, IDLE_ACCOUNT_BATCH);
      let erased = 0;
      for (const id of ids) if (await this.eraser.erase(id)) erased++;
      total += erased;
      if (erased === 0) return total;
    }
  }
}
