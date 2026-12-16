import type { ChatOrdersPort } from '../application/ports/chat-orders.port.js';
import type { FakeClock } from '../../shared/testing/fake-clock.js';
import type { HoldRules } from './fake-chat-orders.js';

// Lo que el contrato necesita de cada implementación: el puerto, un reloj que mueve y la manera de sembrar
// un pedido apartado y de leer cuándo vence su reserva.
export interface ChatOrdersHarness {
  port: ChatOrdersPort;
  clock: FakeClock;
  rules: HoldRules;
  // Siembra un pedido `RESERVED` del teléfono con una reserva `ACTIVE` que vence a `ttlSeconds` de ahora.
  seedHeldOrder(phone: string): Promise<string>;
  expiresAt(orderId: string): Promise<Date | null>;
}

export type ChatOrdersFactory = () => Promise<ChatOrdersHarness> | ChatOrdersHarness;

const PHONE = '+59171234567';
const OTHER = '+59172345678';
const secondsAfter = (date: Date, seconds: number): Date =>
  new Date(date.getTime() + seconds * 1000);

function holdCases(make: ChatOrdersFactory): void {
  it('hold alarga la reserva hasta el tope y cuenta la que cambió', async () => {
    const h = await make();
    const orderId = await h.seedHeldOrder(PHONE);
    const start = h.clock.now();

    expect(await h.port.hold(PHONE)).toBe(1);

    expect(await h.expiresAt(orderId)).toEqual(secondsAfter(start, h.rules.capSeconds));
  });

  it('hold no toca los pedidos de otro teléfono ni un teléfono sin pedidos', async () => {
    const h = await make();
    const other = await h.seedHeldOrder(OTHER);
    const before = await h.expiresAt(other);

    expect(await h.port.hold(PHONE)).toBe(0);

    expect(await h.expiresAt(other)).toEqual(before);
  });

  it('tomar otra vez no pasa del tope: se cuenta desde la primera toma', async () => {
    const h = await make();
    const orderId = await h.seedHeldOrder(PHONE);
    const start = h.clock.now();
    await h.port.hold(PHONE);
    h.clock.advance(3_600_000);

    await h.port.hold(PHONE);

    expect(await h.expiresAt(orderId)).toEqual(secondsAfter(start, h.rules.capSeconds));
  });
}

function releaseCases(make: ChatOrdersFactory): void {
  it('release devuelve la reserva al plazo normal desde ahora', async () => {
    const h = await make();
    const orderId = await h.seedHeldOrder(PHONE);
    await h.port.hold(PHONE);
    h.clock.advance(3_600_000);

    expect(await h.port.release(PHONE)).toBe(1);

    expect(await h.expiresAt(orderId)).toEqual(secondsAfter(h.clock.now(), h.rules.ttlSeconds));
  });

  it('release sin haber tomado no cambia nada', async () => {
    const h = await make();
    const orderId = await h.seedHeldOrder(PHONE);
    const before = await h.expiresAt(orderId);

    expect(await h.port.release(PHONE)).toBe(0);

    expect(await h.expiresAt(orderId)).toEqual(before);
  });
}

function retakeCases(make: ChatOrdersFactory): void {
  it('volver a tomar tras soltar no da otras 24 horas', async () => {
    const h = await make();
    const orderId = await h.seedHeldOrder(PHONE);
    const start = h.clock.now();
    await h.port.hold(PHONE);
    h.clock.advance(3_600_000);
    await h.port.release(PHONE);

    await h.port.hold(PHONE);

    expect(await h.expiresAt(orderId)).toEqual(secondsAfter(start, h.rules.capSeconds));
  });
}

function attachmentCases(make: ChatOrdersFactory): void {
  it('un adjunto suma la prórroga una sola vez por reserva', async () => {
    const h = await make();
    const orderId = await h.seedHeldOrder(PHONE);
    const before = await h.expiresAt(orderId);

    expect(await h.port.extendForAttachment(PHONE)).toBe(1);
    const once = await h.expiresAt(orderId);
    expect(await h.port.extendForAttachment(PHONE)).toBe(0);

    expect(once).toEqual(secondsAfter(before as Date, h.rules.extensionSeconds));
    expect(await h.expiresAt(orderId)).toEqual(once);
  });

  it('con el caso tomado la reserva está en el tope y el adjunto no cambia nada ni gasta la prórroga', async () => {
    const h = await make();
    const orderId = await h.seedHeldOrder(PHONE);
    await h.port.hold(PHONE);
    const atCap = await h.expiresAt(orderId);

    expect(await h.port.extendForAttachment(PHONE)).toBe(0);

    expect(await h.expiresAt(orderId)).toEqual(atCap);
  });
}

function attachmentAfterReleaseCases(make: ChatOrdersFactory): void {
  it('tras devolver el caso el adjunto sigue pudiendo sumar su prórroga', async () => {
    const h = await make();
    const orderId = await h.seedHeldOrder(PHONE);
    await h.port.hold(PHONE);
    await h.port.extendForAttachment(PHONE);
    h.clock.advance(3_600_000);
    await h.port.release(PHONE);
    const released = (await h.expiresAt(orderId)) as Date;

    expect(await h.port.extendForAttachment(PHONE)).toBe(1);

    expect(await h.expiresAt(orderId)).toEqual(secondsAfter(released, h.rules.extensionSeconds));
  });

  it('un adjunto de un teléfono sin pedidos no cambia nada', async () => {
    const h = await make();
    await h.seedHeldOrder(OTHER);

    expect(await h.port.extendForAttachment(PHONE)).toBe(0);
  });
}

// Contrato del puerto ChatOrdersPort: lo cumplen el fake y el adaptador sobre `orders`.
export function chatOrdersContract(label: string, make: ChatOrdersFactory): void {
  describe(`ChatOrdersPort (${label})`, () => {
    describe('tomar', () => {
      holdCases(make);
    });
    describe('soltar', () => {
      releaseCases(make);
      retakeCases(make);
    });
    describe('adjunto', () => {
      attachmentCases(make);
      attachmentAfterReleaseCases(make);
    });
  });
}
