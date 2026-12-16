import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import { RETENTION_SETTINGS, type RetentionSettings } from '../retention-settings.js';

export interface PrivacyTermsResult {
  neverPaidDays: number;
  idleAccountDays: number;
  backupDays: number;
}

// Los plazos que lee la clienta en `/privacidad`: salen de la misma configuración que usa el borrado (D9).
@Injectable()
export class GetPrivacyTermsUseCase implements UseCase<void, PrivacyTermsResult> {
  constructor(@Inject(RETENTION_SETTINGS) private readonly settings: RetentionSettings) {}

  async execute(): Promise<PrivacyTermsResult> {
    const { neverPaidDays, idleAccountDays, backupDays } = this.settings;
    return { neverPaidDays, idleAccountDays, backupDays };
  }
}
