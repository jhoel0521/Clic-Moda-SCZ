import type { DispatchText } from '../value-objects/dispatch-text.vo.js';
import type { ProblemKind } from '../value-objects/order-values.js';
import type { OrderProps } from './order.entity.js';
import type { Change, DeliveryLogEntry } from './order-reconcile.js';
import { kindDetail } from './order-texts.js';

export type ProblemResult = Change & { result: 'DONE' | 'SAME' | 'CONFLICT' };

export interface ProblemInput {
  kind: ProblemKind;
  note: DispatchText | null;
}

// Los cuatro datos del problema, vacíos: sin problema abierto, o cerrado.
export const NO_PROBLEM = {
  problemKind: null,
  problemNote: null,
  problemAt: null,
  problemBy: null,
} satisfies Partial<OrderProps>;

// Un problema solo cabe en un pedido `PAID` que todavía no llegó: por preparar, listo o en camino.
function canHaveProblem(props: OrderProps): boolean {
  const open = ['PENDING', 'PREPARED', 'SENT'].includes(props.deliveryStatus);
  return props.status === 'PAID' && open;
}

// Reportar (D1): uno distinto reemplaza al anterior; el mismo tipo con la misma nota es `SAME` y se
// queda quien lo reportó primero. «Otro» sin nota es un error de quien llama: la base lo rechazaría.
export function reportProblemChange(
  props: OrderProps,
  input: ProblemInput,
  by: string,
  now: Date
): ProblemResult {
  const change: Change = { props, events: [] };
  const note = input.note?.value ?? null;
  if (input.kind === 'OTHER' && note === null) throw new Error('Un problema «Otro» lleva su nota');
  if (!canHaveProblem(props)) return { ...change, result: 'CONFLICT' };
  if (props.problemKind === input.kind && props.problemNote === note) {
    return { ...change, result: 'SAME' };
  }
  const open = { problemKind: input.kind, problemNote: note, problemAt: now, problemBy: by };
  const log: DeliveryLogEntry[] = [
    { kind: 'PROBLEM', detail: kindDetail(input.kind, note), by, at: now },
  ];
  return { ...change, props: { ...props, ...open }, log, result: 'DONE' };
}

// «Ya se resolvió»: cierra el problema abierto. Sin ninguno, o repetido, es `SAME`.
export function solveProblemChange(props: OrderProps, by: string, now: Date): ProblemResult {
  const change: Change = { props, events: [] };
  if (props.status !== 'PAID') return { ...change, result: 'CONFLICT' };
  if (props.problemKind === null) return { ...change, result: 'SAME' };
  const detail = kindDetail(props.problemKind, props.problemNote);
  const log: DeliveryLogEntry[] = [{ kind: 'PROBLEM_SOLVED', detail, by, at: now }];
  return { ...change, props: { ...props, ...NO_PROBLEM }, log, result: 'DONE' };
}
