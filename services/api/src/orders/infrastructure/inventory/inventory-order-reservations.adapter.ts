import { Injectable } from '@nestjs/common';
import type { HolderReservationView } from '../../../inventory/application/dtos/reservation.dtos.js';
import { BlockHolderSalesUseCase } from '../../../inventory/application/use-cases/block-holder-sales.use-case.js';
import { ReleaseHolderReservationsUseCase } from '../../../inventory/application/use-cases/release-holder-reservations.use-case.js';
import { FreezeHolderReservationsUseCase } from '../../../inventory/application/use-cases/freeze-holder-reservations.use-case.js';
import {
  ExtendReservationsForAttachmentUseCase,
  HoldReservationsForCollectionUseCase,
  ReleaseCollectionHoldUseCase,
} from '../../../inventory/application/use-cases/collection-hold.use-cases.js';
import { ListHolderReservationsUseCase } from '../../../inventory/application/use-cases/list-holder-reservations.use-case.js';
import type { OrderReservationsPort } from '../../application/ports/order-reservations.port.js';
import type { ReservationRef } from '../../domain/events/order-events.js';
import type { ReservationSnapshot } from '../../domain/reservation-snapshot.js';

const toSnapshot = (view: HolderReservationView): ReservationSnapshot => ({
  reservationId: view.reservationId,
  lineNo: view.lineNo,
  status: view.status,
  rejectReason: view.rejectReason,
  expiresAt: view.expiresAt,
  frozenUntil: view.frozenUntil,
  saleFailed: view.saleFailed,
  salePending: view.salePending,
});

// Las reservas del pedido, por los casos de uso que `InventoryModule` exporta (D3). No usa el
// repositorio de inventario: `orders` habla con otro contexto solo desde este adaptador (D1).
@Injectable()
export class InventoryOrderReservationsAdapter implements OrderReservationsPort {
  constructor(
    private readonly list: ListHolderReservationsUseCase,
    private readonly freeze: FreezeHolderReservationsUseCase,
    private readonly block: BlockHolderSalesUseCase,
    private readonly release: ReleaseHolderReservationsUseCase,
    private readonly collect: HoldReservationsForCollectionUseCase,
    private readonly uncollect: ReleaseCollectionHoldUseCase,
    private readonly attach: ExtendReservationsForAttachmentUseCase
  ) {}

  async listByHolder(holderRef: string): Promise<ReservationSnapshot[]> {
    const views = await this.list.execute(holderRef);
    return views.map(toSnapshot);
  }

  freezeAll(holderRef: string, reservationIds: string[], now: Date): Promise<boolean> {
    return this.freeze.execute({ holderRef, reservationIds, now });
  }

  blockSales(holderRef: string, refs: ReservationRef[], now: Date): Promise<boolean> {
    return this.block.execute({ holderRef, refs, now });
  }

  holdForCollection(holderRef: string): Promise<number> {
    return this.collect.execute({ holderRef });
  }

  releaseCollectionHold(holderRef: string): Promise<number> {
    return this.uncollect.execute({ holderRef });
  }

  extendForAttachment(holderRef: string): Promise<number> {
    return this.attach.execute({ holderRef });
  }

  async releaseAll(holderRef: string, refs: ReservationRef[], now: Date): Promise<void> {
    await this.release.execute({ holderRef, refs, now });
  }
}
