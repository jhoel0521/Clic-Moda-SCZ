import { api, ApiError } from '../../lib/client-api';
import {
  alreadyMessage,
  backAction,
  backMessage,
  doneMessage,
  STEP_TEXT,
  stepBackBody,
  subjectOfOrder,
  type AdvanceRoute,
} from '../../lib/delivery-steps';
import {
  DISPATCH_TEXT,
  MISSING_ADDRESS_CARD,
  sentGroupMessage,
  undoGroupMessage,
  type DispatchBoard,
  type DispatchItem,
} from '../../lib/dispatch';
import { normalizeOrder, type DeliveryStatus, type Order, type RawOrder } from '../../lib/orders';
import type { useToast } from '../ui/toast';
import { aboveOf, dropItem, isOpen, patchItem, patchOf, putBack, type BoardState } from './board-state';
import type { ReadGate } from './read-gate';

// Los pasos del tablero hablados con la API (D10): una petición por pedido, corte a los 10 s, «Deshacer» con la hora
// que devolvió la API y el grupo de terminal uno tras otro. Son funciones sueltas que reciben lo que necesitan en
// `StepCtx`; `useStep` las une con el estado de React.

export const STEP_TIMEOUT_MS = 10_000;

const WARNING = { tone: 'warning' } as const;

export type Show = ReturnType<typeof useToast>;

// Lo que dice una tarjeta cuyo paso no salió: no se guardó, o el pedido tiene un problema abierto.
export interface Failure {
  kind: 'save' | 'problem' | 'address';
  text: string;
  route: AdvanceRoute;
  from: DeliveryStatus; // el paso en que estaba: si una lectura lo muestra en otro, el aviso se quita
}

// Lo necesario para deshacer un paso: la tarjeta como estaba, el paso en que quedó y su hora (la de la API).
export interface UndoEntry {
  item: DispatchItem;
  from: DeliveryStatus;
  at: string;
  above: string | null;
  delivered: boolean;
}

export interface StepCtx {
  gate: ReadGate;
  state: () => BoardState | null;
  update: (change: (state: BoardState) => BoardState) => void;
  reload: () => Promise<DispatchBoard | null>;
  say: Show;
  // Mueve el foco a la tarjeta siguiente y recién entonces empiezan los 500 ms de la columna.
  leave: (item: DispatchItem) => void;
  // Reserva el pedido (una petición por pedido) y quita su aviso; falso si ya hay una en vuelo.
  claim: (id: string) => boolean;
  release: (id: string) => void;
  fail: (id: string, failure: Failure) => void;
}

type Outcome = { ok: true; order: Order } | { ok: false; error: unknown };

// POST con corte a los 10 s. Nunca lanza: devuelve lo que pasó.
async function attempt(path: string, body?: unknown): Promise<Outcome> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), STEP_TIMEOUT_MS);
  try {
    const raw = await api<RawOrder>('POST', path, body, undefined, controller.signal);
    return { ok: true, order: normalizeOrder(raw) };
  } catch (error) {
    return { ok: false, error };
  } finally {
    window.clearTimeout(timer);
  }
}

export type Failing = 'problem' | 'address' | 'conflict' | 'save';

// 409 con `DELIVERY_PROBLEM_OPEN` o `DELIVERY_ADDRESS_MISSING` no es lo mismo que 409 porque otra persona lo movió.
// Sin respuesta, un corte o cualquier otro error es «no se guardó».
export function classify(error: unknown): Failing {
  if (!(error instanceof ApiError) || error.status !== 409) return 'save';
  if (error.code === 'DELIVERY_PROBLEM_OPEN') return 'problem';
  return error.code === 'DELIVERY_ADDRESS_MISSING' ? 'address' : 'conflict';
}

const FAILURE_TEXT = {
  save: DISPATCH_TEXT.saveFailed,
  problem: DISPATCH_TEXT.problemOpen,
  address: MISSING_ADDRESS_CARD,
} as const;

function failureOf(kind: Failure['kind'], route: AdvanceRoute, item: DispatchItem): Failure {
  return { kind, text: FAILURE_TEXT[kind], route, from: item.deliveryStatus };
}

// El paso en que está el pedido ahora: lo que dice la API en el error o, si no, la lectura nueva del tablero.
function currentStatus(id: string, error: unknown, board: DispatchBoard | null): DeliveryStatus | null {
  const detail = error instanceof ApiError ? error.details?.deliveryStatus : undefined;
  if (typeof detail === 'string' && Object.hasOwn(STEP_TEXT, detail)) return detail as DeliveryStatus;
  return board?.items.find((item) => item.id === id)?.deliveryStatus ?? null;
}

const alreadyText = (item: DispatchItem, status: DeliveryStatus | null): string =>
  status ? alreadyMessage(item.code, status) : `${item.code} ya no está por entregar`;

function undoEntry(item: DispatchItem, order: Order, above: string | null): UndoEntry | null {
  const subject = subjectOfOrder(order);
  const back = subject ? backAction(subject) : null;
  return back ? { item, from: back.from, at: back.at, above, delivered: !isOpen(order.deliveryStatus) } : null;
}

// La tarjeta cambia de columna (o sale del tablero) cuando la API responde, no antes.
function applyStep(ctx: StepCtx, item: DispatchItem, order: Order): void {
  ctx.gate.saved();
  ctx.leave(item);
  if (isOpen(order.deliveryStatus)) ctx.update((state) => patchItem(state, item.id, patchOf(order), 'end'));
  else ctx.update((state) => dropItem(state, item.id, order.deliveryStatus === 'DELIVERED'));
}

// ---------------------------------------------------------------------------------------------------------
// Un paso

function finishStep(ctx: StepCtx, item: DispatchItem, route: AdvanceRoute, order: Order, above: string | null) {
  applyStep(ctx, item, order);
  const entry = undoEntry(item, order, above);
  const action = entry ? { label: DISPATCH_TEXT.undo, onAction: () => void runUndo(ctx, entry) } : undefined;
  ctx.say(doneMessage(item.code, route), action);
}

async function failStep(ctx: StepCtx, item: DispatchItem, route: AdvanceRoute, error: unknown): Promise<void> {
  const kind = classify(error);
  if (kind === 'save') return ctx.fail(item.id, failureOf('save', route, item));
  const board = await ctx.reload();
  if (kind === 'problem') return ctx.fail(item.id, failureOf('problem', route, item));
  if (kind === 'address') return ctx.say(`${item.code}: ${MISSING_ADDRESS_CARD.toLowerCase()}`, undefined, WARNING);
  ctx.say(alreadyText(item, currentStatus(item.id, error, board)), undefined, WARNING);
}

export async function runStep(ctx: StepCtx, item: DispatchItem, route: AdvanceRoute): Promise<void> {
  if (!ctx.claim(item.id)) return;
  const above = aboveOf(ctx.state()?.items ?? [], item);
  const outcome = await attempt(`orders/${item.id}/${route}`);
  if (outcome.ok) finishStep(ctx, item, route, outcome.order, above);
  else await failStep(ctx, item, route, outcome.error);
  ctx.release(item.id);
}

// ---------------------------------------------------------------------------------------------------------
// Deshacer

function finishUndo(ctx: StepCtx, entry: UndoEntry, order: Order): void {
  ctx.gate.saved();
  const patch = patchOf(order);
  ctx.update((state) =>
    entry.delivered
      ? putBack(state, { ...entry.item, ...patch }, entry.above)
      : patchItem(state, entry.item.id, patch, { above: entry.above })
  );
  ctx.say(backMessage(entry.item.code, order.deliveryStatus));
}

async function failUndo(ctx: StepCtx, entry: UndoEntry, error: unknown): Promise<void> {
  if (classify(error) === 'save') {
    const retry = { label: DISPATCH_TEXT.retry, onAction: () => void runUndo(ctx, entry) };
    return ctx.say(DISPATCH_TEXT.saveFailed, retry, WARNING);
  }
  const board = await ctx.reload();
  const status = currentStatus(entry.item.id, error, board);
  ctx.say(alreadyText(entry.item, status), undefined, WARNING);
}

const stepBack = (entry: UndoEntry): Promise<Outcome> =>
  attempt(`orders/${entry.item.id}/step-back`, stepBackBody(entry));

export async function runUndo(ctx: StepCtx, entry: UndoEntry): Promise<void> {
  if (!ctx.claim(entry.item.id)) return;
  const outcome = await stepBack(entry);
  if (outcome.ok) finishUndo(ctx, entry, outcome.order);
  else await failUndo(ctx, entry, outcome.error);
  ctx.release(entry.item.id);
}

// ---------------------------------------------------------------------------------------------------------
// El grupo de terminal: «salió» uno tras otro; el que falla no detiene a los demás

interface Sent {
  ok: boolean;
  entry: UndoEntry | null;
  conflict: boolean;
}

async function sendOne(ctx: StepCtx, item: DispatchItem, above: string | null): Promise<Sent> {
  const outcome = await attempt(`orders/${item.id}/sent`);
  let sent: Sent = { ok: outcome.ok, entry: null, conflict: false };
  if (outcome.ok) {
    applyStep(ctx, item, outcome.order);
    sent = { ...sent, entry: undoEntry(item, outcome.order, above) };
  } else {
    const kind = classify(outcome.error);
    if (kind === 'conflict') sent = { ...sent, conflict: true };
    else ctx.fail(item.id, failureOf(kind, 'sent', item));
  }
  ctx.release(item.id);
  return sent;
}

function announceBatch(ctx: StepCtx, sent: Sent[]): void {
  const done = sent.filter((one) => one.ok).length;
  const entries = sent.flatMap((one) => (one.entry ? [one.entry] : []));
  const undo = { label: DISPATCH_TEXT.undo, onAction: () => void runUndoMany(ctx, entries) };
  const tone = done === sent.length ? 'done' : 'warning';
  ctx.say(sentGroupMessage(done, sent.length), entries.length > 0 ? undo : undefined, { tone });
}

// El lote se fija al tocar: `batch` es lo que había marcado en ese momento.
export async function runBatch(ctx: StepCtx, batch: readonly DispatchItem[]): Promise<void> {
  const claimed = batch.filter((item) => ctx.claim(item.id));
  if (claimed.length === 0) return;
  const items = ctx.state()?.items ?? [];
  const aboves = new Map(claimed.map((item) => [item.id, aboveOf(items, item)]));
  const sent: Sent[] = [];
  for (const item of claimed) sent.push(await sendOne(ctx, item, aboves.get(item.id) ?? null));
  announceBatch(ctx, sent);
  if (sent.some((one) => one.conflict)) await ctx.reload();
}

async function undoOne(ctx: StepCtx, entry: UndoEntry): Promise<boolean> {
  const outcome = await stepBack(entry);
  if (outcome.ok) {
    ctx.gate.saved();
    ctx.update((state) => patchItem(state, entry.item.id, patchOf(outcome.order), { above: entry.above }));
  }
  ctx.release(entry.item.id);
  return outcome.ok;
}

// «Deshacer» de un grupo: devuelve a cada uno con la hora de su propio paso; el que ya no se puede queda.
export async function runUndoMany(ctx: StepCtx, entries: readonly UndoEntry[]): Promise<void> {
  const claimed = entries.filter((entry) => ctx.claim(entry.item.id));
  const stayed = entries.filter((entry) => !claimed.includes(entry)).map((entry) => entry.item.code);
  let back = 0;
  for (const entry of claimed) {
    if (await undoOne(ctx, entry)) back += 1;
    else stayed.push(entry.item.code);
  }
  const tone = stayed.length > 0 ? 'warning' : 'done';
  ctx.say(undoGroupMessage(back, entries.length, stayed), undefined, { tone });
  if (stayed.length > 0) await ctx.reload();
}

// Un aviso se quita cuando una lectura muestra que el pedido sí avanzó (o salió del tablero), o que ya tiene el
// problema que decía el aviso.
export function pruneFailures(
  failed: Record<string, Failure>,
  items: readonly DispatchItem[]
): Record<string, Failure> {
  const stands = ([id, failure]: [string, Failure]): boolean => {
    const item = items.find((other) => other.id === id);
    if (!item || item.deliveryStatus !== failure.from) return false;
    return !(failure.kind === 'problem' && item.problem);
  };
  const entries = Object.entries(failed).filter(stands);
  return entries.length === Object.keys(failed).length ? failed : Object.fromEntries(entries);
}
