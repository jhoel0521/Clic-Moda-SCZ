import { at, orderIn, STAFF_ID, type OrderOptions } from '../../testing/order-builders.js';
import { DispatchText, NOTE_MAX } from '../value-objects/dispatch-text.vo.js';
import type { OrderStatus } from '../value-objects/order-values.js';
import type { Order } from './order.entity.js';

const OTHER_ID = '44444444-4444-4444-8444-444444444444';
const note = (text: string): DispatchText => DispatchText.parse(text, NOTE_MAX) as DispatchText;

const paid = (options: OrderOptions = {}): Order =>
  orderIn('PAID', ['SOLD'], { deliveryMode: 'PICKUP', ...options });

const withProblem = (options: OrderOptions = {}): Order => {
  const order = paid(options);
  order.reportProblem({ kind: 'PAIR_MISSING', note: null }, STAFF_ID, at(10));
  order.pullLog();
  return order;
};

function reportCases(): void {
  it('anota el tipo, la hora y la persona, y el pedido sigue en su paso', () => {
    const order = paid();

    expect(order.reportProblem({ kind: 'PAIR_MISSING', note: null }, STAFF_ID, at(10))).toBe(
      'DONE'
    );
    expect([order.problemKind, order.problemAt, order.problemBy]).toEqual([
      'PAIR_MISSING',
      at(10),
      STAFF_ID,
    ]);
    expect(order.deliveryStatus).toBe('PENDING');
  });

  it('la nota se guarda limpia y el historial la copia después de «: »', () => {
    const order = paid();

    order.reportProblem({ kind: 'OTHER', note: note('  se  mojó ') }, STAFF_ID, at(10));

    expect(order.problemNote).toBe('se mojó');
    expect(order.pullLog()).toEqual([
      { kind: 'PROBLEM', detail: 'OTHER: se mojó', by: STAFF_ID, at: at(10) },
    ]);
  });
}

function reportNoNoteCases(): void {
  it('sin nota el detalle del historial es solo el tipo', () => {
    const order = paid();

    order.reportProblem({ kind: 'NOT_RECEIVED', note: null }, STAFF_ID, at(10));

    expect(order.pullLog()[0].detail).toBe('NOT_RECEIVED');
  });
}

function reportTwiceCases(): void {
  it('OD «Reported twice»: el mismo tipo y la misma nota dan SAME y queda el primero', () => {
    const order = withProblem();

    const result = order.reportProblem({ kind: 'PAIR_MISSING', note: null }, OTHER_ID, at(20));

    expect(result).toBe('SAME');
    expect([order.problemBy, order.problemAt]).toEqual([STAFF_ID, at(10)]);
    expect(order.pullLog()).toEqual([]);
  });

  it('un tipo distinto reemplaza al anterior y anota otra entrada', () => {
    const order = withProblem();

    const result = order.reportProblem({ kind: 'PAIR_DAMAGED', note: null }, OTHER_ID, at(20));

    expect(result).toBe('DONE');
    expect([order.problemKind, order.problemBy]).toEqual(['PAIR_DAMAGED', OTHER_ID]);
    expect(order.pullLog()).toHaveLength(1);
  });

  it('el mismo tipo con otra nota también reemplaza', () => {
    const order = withProblem();

    const input = { kind: 'PAIR_MISSING' as const, note: note('en el segundo estante') };

    expect(order.reportProblem(input, OTHER_ID, at(20))).toBe('DONE');
    expect(order.problemNote).toBe('en el segundo estante');
  });
}

function reportRefusedCases(): void {
  it.each<OrderStatus>(['RESERVED', 'CONFIRMING', 'CANCELLED'])(
    'un pedido %s da CONFLICT',
    (status) => {
      const order = orderIn(status, ['ACTIVE'], { deliveryMode: 'PICKUP' });

      expect(order.reportProblem({ kind: 'PAIR_MISSING', note: null }, STAFF_ID, at(10))).toBe(
        'CONFLICT'
      );
    }
  );

  it.each(['DELIVERED', 'RETURNED'] as const)('un pedido %s da CONFLICT', (deliveryStatus) => {
    const order = paid({ deliveryStatus });

    expect(order.reportProblem({ kind: 'PAIR_MISSING', note: null }, STAFF_ID, at(10))).toBe(
      'CONFLICT'
    );
    expect(order.problemKind).toBeNull();
  });

  it('«Otro» sin nota es un error de quien llama', () => {
    expect(() => paid().reportProblem({ kind: 'OTHER', note: null }, STAFF_ID, at(10))).toThrow();
  });
}

function solveCases(): void {
  it('OD «Solved»: cierra el problema y anota «resuelto» con el tipo', () => {
    const order = withProblem();

    expect(order.solveProblem(OTHER_ID, at(20))).toBe('DONE');
    expect([order.problemKind, order.problemNote, order.problemAt, order.problemBy]).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(order.pullLog()).toEqual([
      { kind: 'PROBLEM_SOLVED', detail: 'PAIR_MISSING', by: OTHER_ID, at: at(20) },
    ]);
  });

  it('repetido, o sin problema, da SAME sin anotar nada', () => {
    const order = withProblem();
    order.solveProblem(STAFF_ID, at(20));
    order.pullLog();

    expect(order.solveProblem(OTHER_ID, at(30))).toBe('SAME');
    expect(order.pullLog()).toEqual([]);
  });
}

function solveRefusedCases(): void {
  it('un pedido que no está PAID da CONFLICT', () => {
    const order = orderIn('RESERVED', ['ACTIVE'], { deliveryMode: 'PICKUP' });

    expect(order.solveProblem(STAFF_ID, at(20))).toBe('CONFLICT');
  });
}

describe('reportProblemChange', () => {
  reportCases();
  reportNoNoteCases();
  reportTwiceCases();
  reportRefusedCases();
});

describe('solveProblemChange', () => {
  solveCases();
  solveRefusedCases();
});
