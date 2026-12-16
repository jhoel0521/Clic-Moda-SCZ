import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AccountsModule } from '../accounts/accounts.module.js';
import { ClockModule } from '../shared/infrastructure/clock/clock.module.js';
import type { Env } from '../shared/infrastructure/config/env.schema.js';
import { ACCOUNT_ERASER } from './application/ports/account-eraser.port.js';
import { RETENTION_SETTINGS, type RetentionSettings } from './application/retention-settings.js';
import { GetPrivacyTermsUseCase } from './application/use-cases/get-privacy-terms.use-case.js';
import { RunRetentionUseCase } from './application/use-cases/run-retention.use-case.js';
import { RETENTION_REPOSITORY } from './domain/retention.repository.port.js';
import { AccountsEraserAdapter } from './infrastructure/accounts/accounts-eraser.adapter.js';
import { PrivacyTermsController } from './infrastructure/http/privacy-terms.controller.js';
import { SqlRetentionRepository } from './infrastructure/persistence/sql-retention.repository.js';
import { RetentionSweeper } from './infrastructure/schedule/retention-sweeper.js';

// Raíz de composición del contexto `privacy`: borrado por plazo y los plazos que lee la tienda.
@Module({
  imports: [ClockModule, AccountsModule],
  controllers: [PrivacyTermsController],
  providers: [
    { provide: RETENTION_REPOSITORY, useClass: SqlRetentionRepository },
    { provide: ACCOUNT_ERASER, useClass: AccountsEraserAdapter },
    {
      provide: RETENTION_SETTINGS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): RetentionSettings => ({
        neverPaidDays: config.get('RETENTION_NEVER_PAID_DAYS', { infer: true }),
        idleAccountDays: config.get('RETENTION_IDLE_ACCOUNT_DAYS', { infer: true }),
        purge: config.get('RETENTION_PURGE', { infer: true }),
        backupDays: config.get('BACKUP_KEEP_DAYS', { infer: true }),
        agentLogDays: config.get('RETENTION_AGENT_LOG_DAYS', { infer: true }),
      }),
    },
    RunRetentionUseCase,
    GetPrivacyTermsUseCase,
    RetentionSweeper,
  ],
  exports: [RunRetentionUseCase, RetentionSweeper],
})
export class PrivacyModule {}
