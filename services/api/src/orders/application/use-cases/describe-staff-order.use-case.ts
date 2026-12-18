import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import { restockState, type RestockCommandStatus } from '../../domain/restock-state.js';
import type {
  DescribeStaffOrderCommand,
  OrderResult,
  RefundView,
  RestockEntry,
  StaffOrderView,
  StaffRefund,
} from '../dtos/order.dtos.js';
import {
  RETURN_RESTOCK,
  type RestockRef,
  type ReturnRestockPort,
} from '../ports/return-restock.port.js';
import { SHELF_LOCATIONS, type ShelfLocationsPort } from '../ports/shelf-locations.port.js';
import { toStaffOrderView } from '../support/staff-order-view.js';
import { DescribeOrderLinesUseCase } from './describe-order-lines.use-case.js';
import { GetOrderContactUseCase } from './get-order-contact.use-case.js';

// Si cada par volvió a Inventario: el del cierre y el de cada devolución `PAIRS` con `restock`.
interface Restocks {
  readonly restock: RestockEntry[];
  readonly refunds: StaffRefund[];
}

// Las líneas del cierre que vuelven a la venta; en un pedido que no se cerró con devolución, ninguna.
function returnRefs(order: OrderResult): RestockRef[] {
  const { deliveryStatus, returnedAt, returnedLines } = order;
  if (deliveryStatus !== 'RETURNED' || returnedAt === null) return [];
  return returnedLines.map((lineNo) => ({ refundNo: null, lineNo }));
}

// Las líneas de las devoluciones `PAIRS` que vuelven a la venta, en orden de devolución y de línea.
function refundRefs(refunds: readonly RefundView[]): RestockRef[] {
  const refsOf = (refund: RefundView): RestockRef[] =>
    refund.lines
      .filter((line) => line.restock)
      .map(({ lineNo }) => ({ refundNo: refund.no, lineNo }));
  return refunds.filter((refund) => refund.kind === 'PAIRS').flatMap(refsOf);
}

// Cada devolución con el estado del ingreso de sus pares: desde que se abrió, como el cierre desde que
// se cerró. Una línea que no vuelve a la venta lleva `state` null.
function staffRefunds(
  refunds: readonly RefundView[],
  statusOf: (ref: RestockRef) => RestockCommandStatus | null,
  now: Date
): StaffRefund[] {
  return refunds.map((refund) => ({
    ...refund,
    lines: refund.lines.map((line) => {
      const ref = { refundNo: refund.no, lineNo: line.lineNo };
      const restocked = refund.kind === 'PAIRS' && line.restock;
      const state = restocked ? restockState(statusOf(ref), refund.openedAt, now) : null;
      return { ...line, state };
    }),
  }));
}

// Arma toda respuesta del personal de un pedido (D3, D5): el contacto, las líneas descritas con su estante y
// sus pares apartados, las devoluciones y, en cada par que vuelve a la venta (del cierre o de una
// devolución), si ya volvió a Inventario. Las acciones le pasan lo que guardaron en su propio `modify`, para
// no responder con lo que otra persona guardó un instante después; sin eso, lo lee. Solo lee: nunca cambia
// nada.
@Injectable()
export class DescribeStaffOrderUseCase implements UseCase<
  DescribeStaffOrderCommand,
  StaffOrderView
> {
  constructor(
    private readonly contacts: GetOrderContactUseCase,
    private readonly describeLines: DescribeOrderLinesUseCase,
    @Inject(SHELF_LOCATIONS) private readonly shelves: ShelfLocationsPort,
    @Inject(RETURN_RESTOCK) private readonly restocks: ReturnRestockPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute({ order, dispatch }: DescribeStaffOrderCommand): Promise<StaffOrderView> {
    const contact = await this.contacts.execute(order.id);
    const data = dispatch ?? contact.dispatch;
    const variantIds = order.lines.map((line) => line.variantId);
    const [described, shelves, states] = await Promise.all([
      this.describeLines.execute(order.lines),
      this.shelves.locate(variantIds),
      this.restockOf(order, data.refunds),
    ]);
    const parts = { contact, dispatch: data, described, shelves };
    return toStaffOrderView(order, { ...parts, restock: states.restock, refunds: states.refunds });
  }

  // Una sola lectura de la cola de stock con todas las líneas que vuelven a la venta, y su estado en su
  // lugar: `restock` solo en un pedido cerrado con devolución, y `state` en cada línea de devolución.
  private async restockOf(order: OrderResult, refunds: readonly RefundView[]): Promise<Restocks> {
    const fromReturn = returnRefs(order);
    const refs = [...fromReturn, ...refundRefs(refunds)];
    const statuses = refs.length > 0 ? await this.restocks.statusOf(order.id, refs) : [];
    const now = this.clock.now();
    const found = new Map(refs.map((ref, index) => [refKey(ref), statuses[index] ?? null]));
    const statusOf = (ref: RestockRef) => found.get(refKey(ref)) ?? null;
    const returnedAt = order.returnedAt as Date;
    const restock = fromReturn.map((ref) => ({
      lineNo: ref.lineNo,
      state: restockState(statusOf(ref), returnedAt, now),
    }));
    return { restock, refunds: staffRefunds(refunds, statusOf, now) };
  }
}

const refKey = ({ refundNo, lineNo }: RestockRef): string => `${refundNo ?? 'cierre'}:${lineNo}`;
