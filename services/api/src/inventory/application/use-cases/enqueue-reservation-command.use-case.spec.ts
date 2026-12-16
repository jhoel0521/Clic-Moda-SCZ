import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { ReservationId, VariantId } from '../../domain/value-objects/ids.vo.js';
import { InMemoryReservationCommands } from '../../testing/in-memory-reservation-commands.repository.js';
import { InMemoryStockStore } from '../../testing/in-memory-stock-store.js';
import type { ReservationCommandRequest } from '../dtos/reservation.dtos.js';
import { EnqueueReservationCommandUseCase } from './enqueue-reservation-command.use-case.js';

function setup() {
  const store = new InMemoryStockStore();
  const clock = new FakeClock();
  const useCase = new EnqueueReservationCommandUseCase(
    new InMemoryReservationCommands(store),
    clock
  );
  const queued = () => [...store.reservationCommands.values()].sort((a, b) => a.seq! - b.seq!);
  return { useCase, queued, clock };
}

const variantId = VariantId.generate().value;
const release = (reservationId: string): ReservationCommandRequest => ({
  ...{ type: 'RELEASE', reservationId, variantId, units: 1 },
});
const reserve = (reservationId: string): ReservationCommandRequest => ({
  ...{ type: 'RESERVE', reservationId, variantId, units: 1 },
  ...{ holderRef: 'pedido-1', lineNo: 1 },
});

function orderCases(): void {
  it('conserva el orden RELEASE antes que RESERVE', async () => {
    const { useCase, queued } = setup();
    const commands = [
      release(ReservationId.generate().value),
      reserve(ReservationId.generate().value),
    ];
    const result = await useCase.execute({ commands });

    expect(result).toEqual({ created: 2 });
    expect(queued().map((command) => command.type)).toEqual(['RELEASE', 'RESERVE']);
  });

  it('repetir la misma entrada no crea nada nuevo', async () => {
    const { useCase, queued } = setup();
    const commands = [
      release(ReservationId.generate().value),
      reserve(ReservationId.generate().value),
    ];
    await useCase.execute({ commands });
    const again = await useCase.execute({ commands });

    expect(again).toEqual({ created: 0 });
    expect(queued()).toHaveLength(2);
  });
}

function sellCases(): void {
  it('SELL lleva confirmedBy como operador y el motivo Venta pedido 12, sin titular ni línea', async () => {
    const { useCase, queued } = setup();
    const reservationId = ReservationId.generate().value;
    const sell: ReservationCommandRequest = {
      ...{ type: 'SELL', reservationId, variantId, units: 1 },
      ...{ orderNumber: 12, confirmedBy: 'u-atencion' },
    };
    await useCase.execute({ commands: [sell] });

    const [command] = queued();
    expect([command?.type, command?.operator.value, command?.reason.value]).toEqual([
      'SELL',
      'u-atencion',
      'Venta pedido 12',
    ]);
    expect([command?.holderRef, command?.lineNo]).toEqual([null, null]);
  });
}

describe('EnqueueReservationCommandUseCase: orden y repetición', orderCases);
describe('EnqueueReservationCommandUseCase: SELL', sellCases);
