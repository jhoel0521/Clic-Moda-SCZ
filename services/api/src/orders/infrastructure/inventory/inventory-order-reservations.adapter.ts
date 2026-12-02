import { Injectable } from '@nestjs/common';
import type { HolderReservationView } from '../../../inventory/application/dtos/reservation.dtos.js';
import { FreezeHolderReservationsUseCase } from '../../../inventory/application/use-cases/freeze-holder-reservations.use-case.js';
import { ListHolderReservationsUseCase } from '../../../inventory/application/use-cases/list-holder-reservations.use-case.js';
import type { OrderReservationsPort } from '../../application/ports/order-reservations.port.js';
import type { ReservationSnapshot } from '../../domain/reservation-snapshot.js';

const toSnapshot = (view: HolderReservationView): ReservationSnapshot => ({
  reservationId: view.reservationId,
  lineNo: view.lineNo,
  status: view.status,
  rejectReason: view.rejectReason,
  expiresAt: view.expiresAt,
  frozenUntil: view.frozenUntil,
  saleFailed: view.saleFailed,
});

// Las reservas del pedido, por los dos casos de uso que `InventoryModule` exporta (D3). No usa el
// repositorio de inventario: `orders` habla con otro contexto solo desde este adaptador (D1).
@Injectable()
export class InventoryOrderReservationsAdapter implements OrderReservationsPort {
  constructor(
    private readonly list: ListHolderReservationsUseCase,
    private readonly freeze: FreezeHolderReservationsUseCase
  ) {}

  async listByHolder(holderRef: string): Promise<ReservationSnapshot[]> {
    const views = await this.list.execute(holderRef);
    return views.map(toSnapshot);
  }

  freezeAll(holderRef: string, reservationIds: string[], now: Date): Promise<boolean> {
    return this.freeze.execute({ holderRef, reservationIds, now });
  }
}
