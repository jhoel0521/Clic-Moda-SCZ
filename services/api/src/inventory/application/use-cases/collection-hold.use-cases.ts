import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  STOCK_RESERVATIONS_REPOSITORY,
  type StockReservationsRepository,
} from '../../domain/stock-reservations.repository.port.js';
import { COLLECTION_HOLD_SETTINGS, type CollectionHoldSettings } from '../ports/inventory.ports.js';

export interface CollectionHoldCommand {
  // El titular de las reservas: el id del pedido.
  readonly holderRef: string;
}

// Una persona toma el caso del pedido: alarga sus reservas `ACTIVE` hasta el tope, contado desde la
// primera toma (D3). Devuelve cuántas reservas cambió.
@Injectable()
export class HoldReservationsForCollectionUseCase implements UseCase<
  CollectionHoldCommand,
  number
> {
  constructor(
    @Inject(STOCK_RESERVATIONS_REPOSITORY)
    private readonly reservations: StockReservationsRepository,
    @Inject(COLLECTION_HOLD_SETTINGS) private readonly settings: CollectionHoldSettings,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  execute({ holderRef }: CollectionHoldCommand): Promise<number> {
    const { capSeconds } = this.settings;
    return this.reservations.holdForCollection(holderRef, this.clock.now(), capSeconds);
  }
}

// El caso se devolvió o se cerró: las reservas que se tomaron vuelven al plazo normal desde ahora, sin
// pasar del que tenían (D3). Devuelve cuántas cambió.
@Injectable()
export class ReleaseCollectionHoldUseCase implements UseCase<CollectionHoldCommand, number> {
  constructor(
    @Inject(STOCK_RESERVATIONS_REPOSITORY)
    private readonly reservations: StockReservationsRepository,
    @Inject(COLLECTION_HOLD_SETTINGS) private readonly settings: CollectionHoldSettings,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  execute({ holderRef }: CollectionHoldCommand): Promise<number> {
    const { ttlSeconds } = this.settings;
    return this.reservations.releaseCollectionHold(holderRef, this.clock.now(), ttlSeconds);
  }
}

// Llegó un adjunto: suma una prórroga corta a cada reserva, una sola vez por reserva (D3). Devuelve
// cuántas cambió.
@Injectable()
export class ExtendReservationsForAttachmentUseCase implements UseCase<
  CollectionHoldCommand,
  number
> {
  constructor(
    @Inject(STOCK_RESERVATIONS_REPOSITORY)
    private readonly reservations: StockReservationsRepository,
    @Inject(COLLECTION_HOLD_SETTINGS) private readonly settings: CollectionHoldSettings,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  execute({ holderRef }: CollectionHoldCommand): Promise<number> {
    const { extensionSeconds: seconds, capSeconds } = this.settings;
    const extension = { seconds, capSeconds };
    return this.reservations.extendForAttachment(holderRef, this.clock.now(), extension);
  }
}
