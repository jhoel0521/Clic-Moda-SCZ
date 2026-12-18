import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import { dispatchAlert, type DispatchAlert } from '../../domain/dispatch-alert.js';
import {
  DISPATCH_BOARD_READER,
  type BoardRow,
  type DispatchBoardReader,
} from '../../domain/dispatch-board.reader.port.js';
import { sortDispatch } from '../../domain/dispatch-sort.js';
import { startOfLaPazDay } from '../../domain/la-paz-day.js';
import { OrderCode } from '../../domain/value-objects/order-code.vo.js';
import type { DispatchBoardResult, DispatchItem, DispatchLine } from '../dtos/dispatch.dtos.js';
import type { DescribedLine } from '../dtos/order.dtos.js';
import { SHELF_LOCATIONS, type ShelfLocationsPort } from '../ports/shelf-locations.port.js';
import { DescribeOrderLinesUseCase } from './describe-order-lines.use-case.js';

// El tablero muestra hasta 300 pedidos; se pide uno de más para saber si hubo más (D4).
const BOARD_LIMIT = 300;

// Un pedido abierto con su aviso ya calculado, listo para ordenar.
type Alerted = BoardRow & { alert: DispatchAlert | null };

// Las líneas de todos los pedidos con su descripción y su estante.
interface LineLookups {
  readonly described: ReadonlyMap<string, DescribedLine>;
  readonly shelves: ReadonlyMap<string, string | null>;
}

function lineOf(line: BoardRow['lines'][number], lookups: LineLookups): DispatchLine {
  const found = lookups.described.get(line.variantId) as DescribedLine;
  const { productName, size, color, photo } = found;
  const location = lookups.shelves.get(line.variantId) ?? null;
  return { productName, size, color, sku: line.sku, units: line.units, photo, location };
}

function itemOf(row: Alerted, lookups: LineLookups): DispatchItem {
  const { id, deliveryMode, deliveryStatus, paidAt, preparedAt, sentAt, pickupAt } = row;
  const { note, problem, alert, customerName, customerPhone, recipientName } = row;
  const noAddress = deliveryMode === 'DELIVERY' && row.deliveryAddress === null;
  return {
    ...{ id, code: OrderCode.fromNumber(row.number).toString(), deliveryMode, deliveryStatus },
    ...{ paidAt, preparedAt, sentAt, pickupAt, note, problem, alert },
    missing: noAddress ? 'ADDRESS' : null,
    contact: { name: customerName, phone: customerPhone, recipientName, city: row.deliveryCity },
    lines: row.lines.map((line) => lineOf(line, lookups)),
  };
}

// El tablero de despacho (D4): cuatro consultas fijas, cuantos pedidos haya (los abiertos con sus líneas, las
// descripciones, los estantes y los entregados de hoy). Los avisos y el orden son funciones puras del dominio.
@Injectable()
export class GetDispatchBoardUseCase implements UseCase<void, DispatchBoardResult> {
  constructor(
    @Inject(DISPATCH_BOARD_READER) private readonly board: DispatchBoardReader,
    private readonly describeLines: DescribeOrderLinesUseCase,
    @Inject(SHELF_LOCATIONS) private readonly shelves: ShelfLocationsPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(): Promise<DispatchBoardResult> {
    const serverNow = this.clock.now();
    const [fetched, deliveredToday] = await Promise.all([
      this.board.open(BOARD_LIMIT + 1),
      this.board.deliveredSince(startOfLaPazDay(serverNow)),
    ]);
    const truncated = fetched.length > BOARD_LIMIT;
    const rows = truncated ? fetched.slice(0, BOARD_LIMIT) : fetched;
    const lookups = await this.lookups(rows);
    const alerted = rows.map((row) => ({ ...row, alert: dispatchAlert(row, serverNow) }));
    const items = sortDispatch(alerted, serverNow).map((row) => itemOf(row, lookups));
    return { serverNow, items, truncated, deliveredToday };
  }

  // Una sola descripción y una sola lectura de estantes para todas las líneas.
  private async lookups(rows: readonly BoardRow[]): Promise<LineLookups> {
    const lines = rows.flatMap((row) => row.lines);
    const [described, shelves] = await Promise.all([
      this.describeLines.execute(lines),
      this.shelves.locate(lines.map((line) => line.variantId)),
    ]);
    return { described, shelves };
  }
}
