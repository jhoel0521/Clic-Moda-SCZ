import { randomUUID } from 'node:crypto';
import type { ReturnRestockPort } from '../application/ports/return-restock.port.js';
import type { RestockCommandStatus } from '../domain/restock-state.js';

// El mundo del contrato: el puerto y la forma de dejar en un estado el comando de ingreso de una línea
// de un pedido, del cierre (sin `refundNo`) o de una devolución.
export interface RestockWorld {
  port: ReturnRestockPort;
  seed(
    orderId: string,
    lineNo: number,
    status: RestockCommandStatus,
    refundNo?: number | null
  ): Promise<void>;
}
type Factory = () => Promise<RestockWorld> | RestockWorld;

const closing = (lineNo: number) => ({ refundNo: null, lineNo });

function statusCases(make: Factory): void {
  it('OD «Returned pairs go back to stock once»: aplicado, pendiente, rechazado y sin comando', async () => {
    const { port, seed } = await make();
    const orderId = randomUUID();
    await seed(orderId, 1, 'APPLIED');
    await seed(orderId, 2, 'PENDING');
    await seed(orderId, 3, 'REJECTED');

    const found = await port.statusOf(orderId, [1, 2, 3, 4].map(closing));

    expect(found).toEqual(['APPLIED', 'PENDING', 'REJECTED', null]);
  });

  it('solo mira las referencias pedidas, en el orden pedido', async () => {
    const { port, seed } = await make();
    const orderId = randomUUID();
    await seed(orderId, 1, 'APPLIED');
    await seed(orderId, 2, 'PENDING');

    expect(await port.statusOf(orderId, [closing(2), closing(1)])).toEqual(['PENDING', 'APPLIED']);
  });
}

function refundCases(make: Factory): void {
  it('un cierre y dos devoluciones de la misma línea traen cada uno su estado, en orden', async () => {
    const { port, seed } = await make();
    const orderId = randomUUID();
    await seed(orderId, 1, 'APPLIED');
    await seed(orderId, 1, 'PENDING', 2);
    await seed(orderId, 1, 'REJECTED', 3);

    const refs = [{ refundNo: 3, lineNo: 1 }, closing(1), { refundNo: 2, lineNo: 1 }];

    expect(await port.statusOf(orderId, refs)).toEqual(['REJECTED', 'APPLIED', 'PENDING']);
  });

  it('la devolución de una línea no cuenta para el cierre ni para otra devolución', async () => {
    const { port, seed } = await make();
    const orderId = randomUUID();
    await seed(orderId, 1, 'APPLIED', 1);

    const refs = [closing(1), { refundNo: 2, lineNo: 1 }, { refundNo: 1, lineNo: 2 }];

    expect(await port.statusOf(orderId, refs)).toEqual([null, null, null]);
  });
}

function isolationCases(make: Factory): void {
  it('el comando de otro pedido no cuenta', async () => {
    const { port, seed } = await make();
    const [mine, other] = [randomUUID(), randomUUID()];
    await seed(other, 1, 'APPLIED');
    await seed(other, 1, 'APPLIED', 1);
    await seed(mine, 2, 'PENDING');

    const refs = [closing(1), { refundNo: 1, lineNo: 1 }, closing(2)];

    expect(await port.statusOf(mine, refs)).toEqual([null, null, 'PENDING']);
  });

  it('un pedido sin comandos trae null en cada referencia', async () => {
    const { port } = await make();

    expect(await port.statusOf(randomUUID(), [closing(1), closing(2)])).toEqual([null, null]);
  });

  it('sin referencias pedidas trae una lista vacía', async () => {
    const { port } = await make();

    expect(await port.statusOf(randomUUID(), [])).toEqual([]);
  });
}

// Contrato del puerto ReturnRestockPort: lo cumplen el fake y `SqlReturnRestock` con Postgres.
export function returnRestockContract(label: string, make: Factory): void {
  describe(`ReturnRestockPort (${label})`, () => {
    statusCases(make);
    refundCases(make);
    isolationCases(make);
  });
}
