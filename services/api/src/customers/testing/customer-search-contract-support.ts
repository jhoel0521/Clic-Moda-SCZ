import type { CustomerSearchReader } from '../domain/customer-search.reader.port.js';

// Lo que el contrato necesita de cada implementación: el lector y la manera de sembrar lo que lee.
export interface CustomerSearchHarness {
  reader: CustomerSearchReader;
  // Devuelve el id de la clienta.
  seedCustomer(seed: { phone: string; name: string | null }): Promise<string>;
  // Un pedido de la clienta hecho en esa fecha.
  seedOrder(phone: string, createdAt: Date): Promise<void>;
  // Un chat con ese teléfono; devuelve el id de la conversación.
  seedChat(phone: string): Promise<string>;
}

export type CustomerSearchFactory = () => Promise<CustomerSearchHarness> | CustomerSearchHarness;

export const phoneOf = (n: number): string => `+5917${String(1000000 + n)}`;
