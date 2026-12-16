import type { ProcessingDeciders } from '../application/ports/inventory.ports.js';
import { ReservationPolicy } from '../domain/reservation-policy.js';
import { StockPolicy } from '../domain/stock-policy.js';

const fail = (): never => {
  throw new Error('fallo simulado');
};

// Decisores de prueba: los dos lanzan, para simular un fallo transitorio y agotar reintentos.
export const alwaysThrows: ProcessingDeciders = { stock: fail, reservation: fail };

// Lanza solo para los comandos de esa variante; las demás deciden con las políticas reales.
export function throwsFor(variantId: string): ProcessingDeciders {
  return {
    stock: (command, level) =>
      command.variantId.value === variantId ? fail() : StockPolicy.decide(command, level),
    reservation: (command, state, now, settings) =>
      command.variantId.value === variantId
        ? fail()
        : ReservationPolicy.decide(command, state, now, settings),
  };
}

// Decide `NOT_DUE` para un `EXPIRE` sobre una reserva viva, como si el reloj de quien procesa fuera
// detrás del de quien barrió; lo demás lo deciden las políticas reales.
export const decidesNotDue: ProcessingDeciders = {
  stock: (command, level) => StockPolicy.decide(command, level),
  reservation: (command, state, now, settings) =>
    command.type === 'EXPIRE' && state.reservation?.isLive
      ? {
          outcome: 'REJECTED',
          rejectReason: 'NOT_DUE',
          write: 'NONE',
          reservation: state.reservation,
          reservedDelta: 0,
          onHandDelta: 0,
          fact: null,
        }
      : ReservationPolicy.decide(command, state, now, settings),
};
