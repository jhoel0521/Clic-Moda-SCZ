import type { PhoneOrdersPort } from '../application/ports/phone-orders.port.js';

// Fake: anota cada llamada y devuelve la cantidad configurada.
export class FakePhoneOrders implements PhoneOrdersPort {
  readonly calls: { accountId: string; phone: string }[] = [];

  constructor(private linked = 0) {}

  setLinked(count: number): void {
    this.linked = count;
  }

  async linkWebOrders(accountId: string, phone: string): Promise<number> {
    this.calls.push({ accountId, phone });
    return this.linked;
  }
}
