export type RetentionPurge = 'off' | 'simulate' | 'on';

// Los valores de configuración del borrado por plazo (D8): plazos en días y qué hace la pasada diaria.
export interface RetentionSettings {
  readonly neverPaidDays: number;
  readonly idleAccountDays: number;
  readonly purge: RetentionPurge;
  readonly backupDays: number;
  // Días que se guarda el cuerpo de las llamadas al modelo del agente.
  readonly agentLogDays: number;
}

export const RETENTION_SETTINGS = Symbol('RetentionSettings');
