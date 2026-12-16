import type { ChatOrdersPort } from '../application/ports/chat-orders.port.js';
import type { ClockPort } from '../../shared/application/clock.port.js';

export interface HoldRules {
  readonly capSeconds: number;
  readonly ttlSeconds: number;
  readonly extensionSeconds: number;
}

export const DEFAULT_RULES: HoldRules = {
  capSeconds: 86_400,
  ttlSeconds: 1_800,
  extensionSeconds: 1_800,
};

interface FakeReservation {
  readonly orderId: string;
  readonly phone: string;
  expiresAt: Date;
  heldSince: Date | null;
  attachmentExtendedAt: Date | null;
}

type Method = 'hold' | 'release' | 'extendForAttachment';

const plus = (date: Date, seconds: number): Date => new Date(date.getTime() + seconds * 1000);
const later = (a: Date, b: Date): Date => (a > b ? a : b);
const sooner = (a: Date, b: Date): Date => (a < b ? a : b);

// Pedidos apartados en memoria con las mismas reglas de D3 que las escrituras de `inventory`.
export class FakeChatOrders implements ChatOrdersPort {
  private readonly reservations: FakeReservation[] = [];
  private readonly failures = new Set<Method>();
  private sequence = 0;
  readonly calls: { method: Method; phone: string }[] = [];

  constructor(
    private readonly clock: ClockPort,
    private readonly rules: HoldRules = DEFAULT_RULES
  ) {}

  // Siembra un pedido `RESERVED` del teléfono con una reserva `ACTIVE` que vence en `expiresAt`.
  seedHeldOrder(phone: string, expiresAt: Date): string {
    const orderId = `00000000-0000-4000-8000-${String(++this.sequence).padStart(12, '0')}`;
    this.reservations.push({
      orderId,
      phone,
      expiresAt,
      heldSince: null,
      attachmentExtendedAt: null,
    });
    return orderId;
  }

  expiresAt(orderId: string): Date | null {
    return this.reservations.find((r) => r.orderId === orderId)?.expiresAt ?? null;
  }

  // La próxima llamada de ese método lanza una vez.
  failNext(method: Method): void {
    this.failures.add(method);
  }

  async hold(phone: string): Promise<number> {
    const now = this.enter('hold', phone);
    return this.change(phone, (r) => {
      r.heldSince ??= now;
      r.expiresAt = later(r.expiresAt, plus(r.heldSince, this.rules.capSeconds));
    });
  }

  async release(phone: string): Promise<number> {
    const now = this.enter('release', phone);
    const ttl = plus(now, this.rules.ttlSeconds);
    return this.change(
      phone,
      (r) => (r.expiresAt = sooner(r.expiresAt, ttl)),
      (r) => r.heldSince !== null
    );
  }

  async extendForAttachment(phone: string): Promise<number> {
    const now = this.enter('extendForAttachment', phone);
    return this.change(
      phone,
      (r) => {
        r.expiresAt = this.attachmentTarget(r);
        r.attachmentExtendedAt = now;
      },
      (r) => r.attachmentExtendedAt === null && this.attachmentTarget(r) > r.expiresAt
    );
  }

  // El vencimiento con el adjunto: no pasa de `primera toma + tope` si ya la tomaron.
  private attachmentTarget(r: FakeReservation): Date {
    const wanted = plus(r.expiresAt, this.rules.extensionSeconds);
    return r.heldSince ? sooner(wanted, plus(r.heldSince, this.rules.capSeconds)) : wanted;
  }

  private enter(method: Method, phone: string): Date {
    this.calls.push({ method, phone });
    if (this.failures.delete(method)) throw new Error(`Fallo inyectado en ${method}`);
    return this.clock.now();
  }

  // Solo las reservas vigentes del teléfono que cumplen `when`; devuelve cuántas cambió.
  private change(
    phone: string,
    apply: (reservation: FakeReservation) => unknown,
    when: (reservation: FakeReservation) => boolean = () => true
  ): number {
    const now = this.clock.now();
    const targets = this.reservations.filter(
      (r) => r.phone === phone && r.expiresAt > now && when(r)
    );
    for (const reservation of targets) apply(reservation);
    return targets.length;
  }
}
