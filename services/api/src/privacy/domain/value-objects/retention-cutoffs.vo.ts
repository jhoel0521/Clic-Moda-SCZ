import { ValidationError } from '../../../shared/domain/errors/domain.error.js';
import { ValueObject } from '../../../shared/domain/value-object.js';

const DAY_MS = 86_400_000;

const isDays = (value: number): boolean => Number.isInteger(value) && value >= 1;

// Los tres cortes de una pasada: antes de `orders` se borran pedidos y clientas; antes de `accounts`, cuentas
// sin uso. Cada uno es la hora del reloj de la API menos su plazo en días.
export class RetentionCutoffs extends ValueObject<{
  orders: Date;
  accounts: Date;
  agentLogs: Date;
}> {
  static fromDays(
    now: Date,
    neverPaidDays: number,
    idleAccountDays: number,
    agentLogDays = 90
  ): RetentionCutoffs {
    if (!isDays(neverPaidDays) || !isDays(idleAccountDays) || !isDays(agentLogDays)) {
      throw new ValidationError('Los plazos deben ser enteros de 1 o más');
    }
    const before = (days: number): Date => new Date(now.getTime() - days * DAY_MS);
    return new RetentionCutoffs({
      orders: before(neverPaidDays),
      accounts: before(idleAccountDays),
      agentLogs: before(agentLogDays),
    });
  }

  get orders(): Date {
    return this.props.orders;
  }

  get accounts(): Date {
    return this.props.accounts;
  }

  // Antes de este corte se vacían los cuerpos de las llamadas al modelo del agente.
  get agentLogs(): Date {
    return this.props.agentLogs;
  }
}
