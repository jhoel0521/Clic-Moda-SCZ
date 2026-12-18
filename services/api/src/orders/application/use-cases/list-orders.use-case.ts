import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  FieldValidationError,
  type FieldIssue,
} from '../../../shared/domain/errors/domain.error.js';
import { classifyDeskQuery, type DeskSearch } from '../../domain/desk-query.js';
import { InvalidDeskQueryError } from '../../domain/errors/order.errors.js';
import {
  ORDER_DESK_READER,
  type DeskDelivery,
  type DeskGroup,
  type DeskRow,
  type OrderDeskReader,
} from '../../domain/order-desk.reader.port.js';
import { OrderCode } from '../../domain/value-objects/order-code.vo.js';
import type {
  ListedContact,
  ListedOrder,
  ListOrdersQuery,
  ListOrdersResult,
  WebHoldResult,
} from '../dtos/desk.dtos.js';
import type { DescribedLine } from '../dtos/order.dtos.js';
import { ORDER_SETTINGS, type OrderSettings } from '../ports/order-settings.js';
import { DescribeOrderLinesUseCase } from './describe-order-lines.use-case.js';

const PAGE_SIZE = 20;
const GROUPS: readonly string[] = ['awaiting', 'attention', 'refund', 'paid', 'all'];
// Los filtros de entrega de la ruta (D5): `open` son los tres pasos por entregar y `closed`, los finales.
const DELIVERY_STEPS: Readonly<Record<string, DeskDelivery>> = {
  pending: 'PENDING',
  prepared: 'PREPARED',
  delivered: 'DELIVERED',
  open: 'OPEN',
  closed: 'CLOSED',
};

// Lo que la validación saca de la consulta.
interface Checked {
  readonly group: DeskGroup;
  readonly page: number;
  readonly search: DeskSearch | null;
  readonly delivery: DeskDelivery | null;
}

// La lista del personal (D10): valida, clasifica la búsqueda, lee la página y describe todas sus líneas
// con una sola llamada. Cada paso es una función privada. Lo que deben los pedidos (`refundDue` y
// `refundsDue`) no sale para Despacho; `serverNow` sale para todos (order-refunds D4).
@Injectable()
export class ListOrdersUseCase implements UseCase<ListOrdersQuery, ListOrdersResult> {
  constructor(
    @Inject(ORDER_DESK_READER) private readonly reader: OrderDeskReader,
    private readonly describeLines: DescribeOrderLinesUseCase,
    @Inject(ORDER_SETTINGS) private readonly settings: OrderSettings,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(query: ListOrdersQuery): Promise<ListOrdersResult> {
    const { group, page, search, delivery } = this.validate(query);
    const { onlyPaid } = query;
    const { rows, total } = await this.reader.list({
      ...{ group, onlyPaid, search, delivery },
      ...{ page, pageSize: PAGE_SIZE },
    });
    const items = await this.describe(rows, onlyPaid);
    const webHold = onlyPaid ? null : await this.webHold();
    const refundsDue = onlyPaid ? null : await this.reader.refundsDue();
    const serverNow = this.clock.now();
    return { items, total, page, pageSize: PAGE_SIZE, webHold, refundsDue, serverNow };
  }

  // Paso 1: el grupo, la página, la búsqueda y el paso de entrega; los campos inválidos salen juntos.
  private validate(query: ListOrdersQuery): Checked {
    const issues: FieldIssue[] = [];
    const group = query.group ?? (query.q === null ? 'awaiting' : 'all');
    if (!GROUPS.includes(group)) issues.push({ field: 'group', message: 'El grupo no existe' });
    const page = query.page === null ? 1 : parsePage(query.page);
    if (page === null)
      issues.push({ field: 'page', message: 'La página debe ser un entero de 1 o más' });
    const search = parseSearch(query.q, issues);
    const delivery = parseDelivery(query.delivery, issues);
    if (issues.length > 0) throw new FieldValidationError(issues);
    return { group: group as DeskGroup, page: page as number, search, delivery };
  }

  // Paso 2: las líneas de toda la página, con una sola llamada a las descripciones. Despacho no ve lo que
  // deben.
  private async describe(rows: readonly DeskRow[], onlyPaid: boolean): Promise<ListedOrder[]> {
    const described = await this.describeLines.execute(rows.flatMap((row) => row.lines));
    return rows.map((row) => ({
      ...toListed(row, described),
      refundDue: onlyPaid ? null : row.refundDue,
    }));
  }

  // Paso 3: los pares apartados por la web y el tope global.
  private async webHold(): Promise<WebHoldResult> {
    const held = await this.reader.webHold();
    return { ...held, limit: this.settings.webHoldPairsLimit };
  }
}

function parsePage(raw: string): number | null {
  const page = /^\d+$/.test(raw) ? Number(raw) : 0;
  return Number.isSafeInteger(page) && page >= 1 ? page : null;
}

// Un paso de entrega que no existe sale como error del campo `delivery`; sin paso, nulo.
function parseDelivery(raw: string | null, issues: FieldIssue[]): DeskDelivery | null {
  if (raw === null) return null;
  const step = Object.hasOwn(DELIVERY_STEPS, raw) ? DELIVERY_STEPS[raw] : undefined;
  if (step) return step;
  issues.push({ field: 'delivery', message: 'El paso de entrega no existe' });
  return null;
}

// Una búsqueda mal formada sale como error del campo `q`.
function parseSearch(q: string | null, issues: FieldIssue[]): DeskSearch | null {
  if (q === null) return null;
  try {
    return classifyDeskQuery(q);
  } catch (error) {
    if (!(error instanceof InvalidDeskQueryError)) throw error;
    issues.push({ field: 'q', message: error.message });
    return null;
  }
}

function contactOf(row: DeskRow): ListedContact {
  return {
    ...{ phone: row.customerPhone, name: row.customerName, recipientName: row.recipientName },
    ...{ deliveryAddress: row.deliveryAddress, city: row.deliveryCity },
  };
}

function toListed(
  row: DeskRow,
  described: ReadonlyMap<string, DescribedLine>
): Omit<ListedOrder, 'refundDue'> {
  const { id, number, status, source, totalCents, deliveryMode, createdAt } = row;
  const { expiresAt, attentionReason, paymentClaimedAt, paidAt, deliveryStatus } = row;
  const { preparedAt, sentAt, deliveredAt, returnedAt, pickupAt } = row;
  const lines = row.lines.map((line) => ({
    ...line,
    ...(described.get(line.variantId) as DescribedLine),
  }));
  return {
    ...{ id, number, code: OrderCode.fromNumber(number).toString(), status, source },
    ...{ totalCents, deliveryMode, createdAt, expiresAt, attentionReason, paymentClaimedAt },
    ...{ paidAt, deliveryStatus, preparedAt, sentAt, deliveredAt, returnedAt, pickupAt },
    ...{ contact: contactOf(row), lines },
  };
}
