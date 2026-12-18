import { useCallback, useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { ApiError, api, type FieldIssue } from '../../lib/client-api';
import {
  alreadyMessage,
  announcement,
  backAction,
  backMessage,
  doneMessage,
  MISSING_ADDRESS_PAGE,
  RETURN_REASON_TEXT,
  stepBackBody,
  subjectOfOrder,
  type AdvanceRoute,
  type BackAction,
  type HistoryEntry,
  type OrderHistory,
} from '../../lib/delivery-steps';
import {
  IN_TRANSIT,
  isHeldSale,
  normalizeOrder,
  type DeliveryMode,
  type Order,
  type ProblemKind,
  type RawOrder,
  type ReturnReason,
} from '../../lib/orders';
import { usePolling } from '../../lib/polling';
import type { OpenRefundBody, RefundStatus, SettleRefundBody, VoidRefundBody } from '../../lib/refunds';
import { errorMessage } from '../../lib/types';
import { useToast } from '../ui/toast';
import { backText } from './RestockNote';

// La lectura del pedido, sus acciones y el sondeo de «Confirmando…» (D10, D11). La página solo pinta lo que
// este gancho le da: una acción a la vez, un corte a los 10 s y ninguna lectura vieja pisa una respuesta.

export const CUT_MS = 10_000;
export const POLL_MS = 15_000;
const CONFIRM_POLL_MS = 2000;
const CONFIRM_TICKS = 15; // 15 lecturas cada 2 s = 30 s
const COOL_MS = 500;

export const NETWORK = 'No se pudo guardar. Revisa la conexión';
export const NO_LONGER = 'Este pedido ya no admite esa acción';
export const SALE_RETRYING = 'La venta se sigue intentando. Espera y vuelve a abrir el pedido';
export const DELIVERED_TEXT = 'Este pedido ya se entregó: no se puede cambiar la entrega';
export const ON_ROAD = 'Ya salió. Para cambiar la modalidad, vuelve un paso.';
const CLOSED_TEXT = 'Este pedido ya no admite cambios en la entrega';
const RETURNED_TEXT = 'Este pedido ya se cerró con devolución: no se puede cambiar la entrega';
const PROBLEM_OPEN = 'Este pedido tiene un problema abierto: resuélvelo para seguir';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Un id que no es uuid no existe: la página lo dice sin llamar a la API.
export const isOrderId = (value: string): boolean => UUID.test(value);

// Dónde se dice un error: cada parte de la página muestra solo los suyos.
export type Scope = 'page' | 'step' | 'pay' | 'delivery' | 'note' | 'tracking' | 'problem' | 'return' | 'refund';
export type Phase = 'idle' | 'sending' | 'confirming' | 'slow';

export interface Failure {
  scope: Scope;
  text: string;
  issues: FieldIssue[];
  // Repite la acción completa (no solo la petición); los formularios no lo llevan: su botón ya reintenta.
  retry?: () => void;
  // El estado del pedido cuando falló: si una lectura posterior lo cambia, el aviso de un paso o del pago sobra.
  key?: string;
  // Fue un conflicto (409, o una respuesta que no se da por buena): el pedido ya se leyó de nuevo.
  conflict?: boolean;
}

// Las cuatro acciones de una devolución y el número de la que tocan (D7).
export type RefundAction = 'open' | 'done' | 'reopen' | 'void';
export interface RefundCall {
  action: RefundAction;
  no: number;
}

// Lo que una hoja necesita saber: se guardó (se cierra), hubo un conflicto (se cierra y la página lo dice) o falló
// (sigue abierta con el error y lo escrito).
export type RefundResult = 'saved' | 'conflict' | 'failed';

// Los cuerpos de las rutas (D5): lo ausente no toca el dato y null lo borra.
export interface DeliveryBody {
  deliveryMode: DeliveryMode;
  address?: string | null;
  city?: string | null;
  recipientName?: string | null;
  recipientPhone?: string | null;
  pickupAt?: string | null;
}

export interface ProblemBody {
  kind: ProblemKind;
  note?: string;
}

export interface ReturnBody {
  reason: ReturnReason;
  note?: string;
  restockLines: number[];
}

export type TextField = 'note' | 'tracking';

// ---------------------------------------------------------------------------------------------------------
// Lecturas

// En tránsito de verdad: un pedido con la venta retenida ya no se asienta solo, hay que mirarlo.
export const inTransit = (order: Order): boolean => IN_TRANSIT.includes(order.status) && !isHeldSale(order);

const readOrder = async (id: string): Promise<Order> => normalizeOrder(await api<RawOrder>('GET', `orders/${id}`));
const readHistory = async (id: string): Promise<HistoryEntry[]> =>
  (await api<OrderHistory>('GET', `orders/${id}/history`)).items;

// Lo que cambia un paso o el pago: si una lectura lo cambia, el aviso de su fallo ya no vale.
export function stateKey(scope: Scope, order: Order | null): string {
  if (!order) return '';
  return scope === 'pay' ? order.status : `${order.status}|${order.deliveryStatus}|${order.problem?.at ?? ''}`;
}

// Los contadores que deciden qué lectura vale. Solo suben.
interface Guard {
  flight: boolean; // hay una acción en vuelo
  settled: number; // respuestas de acciones recibidas
  started: number; // lecturas empezadas
  applied: number; // la última lectura que se aplicó
  history: number; // lecturas del historial empezadas
}

const newGuard = (): Guard => ({ flight: false, settled: 0, started: 0, applied: 0, history: 0 });

// Una lectura vale si no hay una acción en vuelo, empezó tras la última respuesta y no la pasó otra más nueva.
const isStale = (guard: Guard, mark: number, n: number): boolean =>
  guard.flight || guard.settled !== mark || n < guard.applied;

interface Reading {
  order: Order | null;
  history: HistoryEntry[] | null;
  notFound: boolean;
  error: string | null;
}

type SetReading = Dispatch<SetStateAction<Reading>>;

const FIRST: Reading = { order: null, history: null, notFound: false, error: null };

// Un 404 es «no encontramos este pedido»; otro error solo se muestra si todavía no hay nada que enseñar.
const afterFailure =
  (failure: unknown) =>
  (last: Reading): Reading => {
    if (failure instanceof ApiError && failure.status === 404) return { ...last, notFound: true };
    return last.order ? last : { ...last, error: errorMessage(failure) };
  };

// Lee el pedido y lo aplica solo si la lectura sigue valiendo.
async function readInto(id: string, guard: Guard, set: SetReading): Promise<Order | null> {
  const mark = guard.settled;
  guard.started += 1;
  const n = guard.started;
  try {
    const order = await readOrder(id);
    if (isStale(guard, mark, n)) return null;
    guard.applied = n;
    set((last) => ({ ...last, order, notFound: false, error: null }));
    // El historial se lee aparte: uno lento no retrasa la página. También el de un pedido con devoluciones.
    if (order.status === 'PAID' || order.refunds.length > 0) void historyInto(id, guard, set);
    return order;
  } catch (failure) {
    if (!isStale(guard, mark, n)) set(afterFailure(failure));
    return null;
  }
}

async function historyInto(id: string, guard: Guard, set: SetReading): Promise<void> {
  guard.history += 1;
  const n = guard.history;
  const items = await readHistory(id).catch(() => null);
  if (items && n === guard.history) set((last) => ({ ...last, history: items }));
}

function useReading(id: string, guard: RefObject<Guard>) {
  const [reading, setReading] = useState<Reading>(FIRST);
  const show = useCallback((order: Order) => setReading((last) => ({ ...last, order, notFound: false })), []);
  const read = useCallback(() => readInto(id, guard.current, setReading), [id, guard]);
  const refreshHistory = useCallback(() => historyInto(id, guard.current, setReading), [id, guard]);
  const retry = useCallback(() => {
    setReading((last) => ({ ...last, error: null }));
    void read();
  }, [read]);
  return { reading, show, read, refreshHistory, retry };
}

// ---------------------------------------------------------------------------------------------------------
// Qué se dice cuando la API responde 409 (el pedido ya está en otro estado)

function closedReason(order: Order): string {
  if (order.deliveryStatus === 'DELIVERED') return 'Este pedido ya se entregó';
  return order.deliveryStatus === 'RETURNED' ? 'Este pedido ya se cerró con devolución' : NO_LONGER;
}

function deliveryConflict(order: Order): string {
  if (order.status === 'CANCELLED' || order.status === 'REJECTED') return CLOSED_TEXT;
  if (order.deliveryStatus === 'DELIVERED') return DELIVERED_TEXT;
  if (order.deliveryStatus === 'RETURNED') return RETURNED_TEXT;
  return order.deliveryStatus === 'SENT' ? ON_ROAD : NO_LONGER;
}

const REFUND_CONFLICT = 'ORDER_REFUND_CONFLICT';
const TRANSITION_CONFLICT = 'ORDER_TRANSITION_CONFLICT';
const STEP_REFUND = 'Tiene un par devuelto después de la entrega: no vuelve un paso.';

function stepConflict(order: Order, code: string | null): string {
  if (code === REFUND_CONFLICT) return STEP_REFUND;
  if (order.status !== 'PAID') return NO_LONGER;
  if (order.problem) return PROBLEM_OPEN;
  if (order.deliveryStatus === 'PENDING' && subjectOfOrder(order)?.missingAddress) return MISSING_ADDRESS_PAGE;
  return alreadyMessage(order.code, order.deliveryStatus);
}

// Lo que quedó guardado al cerrarlo otra persona: el motivo y cuántos de los pares que quedaban (`unitsLeft`, sin
// los apartados con otra devolución) vuelven a la venta.
function returnedSummary(order: Order): string {
  const reason = order.returnReason ? RETURN_REASON_TEXT[order.returnReason] : 'Sin motivo';
  return `Quedó con «${reason}» y ${backText(order.lines, order.returnedLines)}.`;
}

function returnConflict(order: Order): string {
  if (order.deliveryStatus !== 'RETURNED') return closedReason(order);
  return `Ya lo cerró otra persona con otro motivo u otros pares. ${returnedSummary(order)}`;
}

const payConflict = (order: Order): string =>
  order.lines.some((line) => line.salePending) ? SALE_RETRYING : NO_LONGER;

const CONFLICTS: Record<Scope, (order: Order, code: string | null) => string> = {
  page: () => NO_LONGER,
  pay: payConflict,
  step: stepConflict,
  delivery: deliveryConflict,
  note: closedReason,
  tracking: closedReason,
  problem: closedReason,
  return: returnConflict,
  refund: () => NO_LONGER,
};

// Los textos de un 409 de una devolución (D7): por la acción, el código y el estado de esa devolución releída.
interface RefundRow {
  action: RefundAction;
  code: string;
  status?: RefundStatus;
  text: string;
}

export const OPEN_VOIDED = 'Esa devolución ya se había quitado.';

const REFUND_ROWS: RefundRow[] = [
  {
    action: 'done',
    code: REFUND_CONFLICT,
    status: 'DONE',
    text: 'Esta devolución ya estaba registrada. Si tú también devolviste el dinero, ella lo recibió dos veces: avisa al Gerente.',
  },
  {
    action: 'done',
    code: REFUND_CONFLICT,
    status: 'DUE',
    text: 'Tu registro se guardó y alguien lo corrigió después. Mira cómo quedó antes de hacerlo otra vez.',
  },
  {
    action: 'void',
    code: REFUND_CONFLICT,
    status: 'DUE',
    text: 'Ya la habías quitado y alguien la corrigió después. Mira cómo quedó antes de hacerlo otra vez.',
  },
  {
    action: 'done',
    code: REFUND_CONFLICT,
    status: 'VOID',
    text: 'Esta devolución ya se quitó: no hay nada que registrar.',
  },
  {
    action: 'void',
    code: REFUND_CONFLICT,
    status: 'DONE',
    text: 'Ya está registrada como devuelta: primero toca «Corregir».',
  },
  {
    action: 'void',
    code: TRANSITION_CONFLICT,
    text: 'Ese pedido ya no puede recibir el par: hay que devolver su dinero.',
  },
  {
    action: 'open',
    code: REFUND_CONFLICT,
    text: 'Alguien anotó otra devolución en este pedido. Mira cómo quedó antes de anotar otra.',
  },
  {
    action: 'open',
    code: TRANSITION_CONFLICT,
    text: 'El pedido ya salió o se cerró: ahora no se puede apartar un par.',
  },
  { action: 'reopen', code: REFUND_CONFLICT, text: 'Otra persona ya cambió esta devolución. Mira cómo quedó.' },
];

function refundConflict(refund: RefundCall, code: string | null, order: Order): string {
  const status = order.refunds.find((item) => item.no === refund.no)?.status;
  const fits = (row: RefundRow) => row.action === refund.action && row.code === code;
  const row = REFUND_ROWS.find((item) => fits(item) && (!item.status || item.status === status));
  return row?.text ?? NO_LONGER;
}

// El texto de un 409, leído el pedido de nuevo. Una devolución elige su fila por su acción; lo demás, por su parte.
export function conflictText(scope: Scope, order: Order, code: string | null = null, refund?: RefundCall): string {
  return refund ? refundConflict(refund, code, order) : CONFLICTS[scope](order, code);
}

// ---------------------------------------------------------------------------------------------------------
// Acciones: una sola petición a la vez y cortada a los 10 s

// El corte rechaza con un `AbortError`, que se lee como falta de conexión.
export async function withCut<T>(call: (signal: AbortSignal) => Promise<T>, ms = CUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await call(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

const post = (path: string, body?: unknown) => (signal: AbortSignal) =>
  api<RawOrder>('POST', path, body, undefined, signal);
const put = (path: string, body: unknown) => (signal: AbortSignal) =>
  api<RawOrder>('PUT', path, body, undefined, signal);

interface Call {
  scope: Scope;
  request: (signal: AbortSignal) => Promise<RawOrder>;
  // Dónde se dice un 409, si no es donde empezó (el cierre con devolución lo dice en la página).
  conflictScope?: Scope;
  // La acción completa, para «Reintentar» tras un fallo de red; los formularios no la llevan.
  repeat?: () => void;
  // Una acción sobre una devolución: con un 409, su texto sale de la tabla de D7.
  refund?: RefundCall;
  // Una respuesta 200 que no se da por buena: devuelve el texto que se dice en la página, o null si vale.
  check?: (order: Order) => string | null;
}

type Run = (call: Call) => Promise<Order | null>;

interface Runner {
  id: string;
  latest: RefObject<Order | null>;
  guard: RefObject<Guard>;
  show: (order: Order) => void;
  refreshHistory: () => Promise<void>;
}

// Con 409 lee el pedido de nuevo, sin pasar por el filtro de lecturas: es la respuesta de la acción.
function freshReader({ id, guard, show, refreshHistory }: Runner) {
  return async (): Promise<Order> => {
    const order = await readOrder(id);
    guard.current.settled += 1;
    show(order);
    void refreshHistory();
    return order;
  };
}

// Sin respuesta, dice que revise la conexión; con 409, el motivo en palabras; con 422, los motivos por campo.
async function explain(thrown: unknown, call: Call, fresh: () => Promise<Order>): Promise<Failure> {
  const network: Failure = { scope: call.scope, text: NETWORK, issues: [], retry: call.repeat };
  if (!(thrown instanceof ApiError)) return network;
  if (thrown.status !== 409) return { scope: call.scope, text: thrown.message, issues: thrown.issues };
  try {
    const scope = call.conflictScope ?? call.scope;
    const order = await fresh();
    const text = conflictText(call.scope, order, thrown.code, call.refund);
    return { scope, text, issues: [], key: stateKey(scope, order), conflict: true };
  } catch {
    return network;
  }
}

interface Outcome {
  order: Order | null;
  failure: Failure | null;
}

// Una respuesta que `check` no da por buena se dice en la página, como un conflicto.
function checked(call: Call, order: Order): Outcome {
  const text = call.check?.(order) ?? null;
  if (!text) return { order, failure: null };
  return { order: null, failure: { scope: 'page', text, issues: [], conflict: true } };
}

async function perform(call: Call, runner: Runner): Promise<Outcome> {
  try {
    const order = normalizeOrder(await withCut(call.request));
    runner.guard.current.settled += 1;
    runner.show(order);
    return checked(call, order);
  } catch (thrown) {
    return { order: null, failure: await explain(thrown, call, freshReader(runner)) };
  }
}

// Como `run`, pero devuelve también el fallo: las hojas de devolución deciden por él si cerrarse. Nulo si ya había
// una acción en vuelo.
type Attempt = (call: Call) => Promise<Outcome | null>;

function useRunner({ id, latest, guard, show, refreshHistory }: Runner) {
  const [pending, setPending] = useState<Scope | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const attempt = useCallback<Attempt>(
    async (call) => {
      if (guard.current.flight) return null;
      guard.current.flight = true;
      setPending(call.scope);
      setFailure(null);
      try {
        const outcome = await perform(call, { id, latest, guard, show, refreshHistory });
        const lost = outcome.failure;
        setFailure(lost && { ...lost, key: lost.key ?? stateKey(lost.scope, latest.current) });
        return outcome;
      } finally {
        guard.current.flight = false;
        setPending(null);
      }
    },
    [id, latest, guard, show, refreshHistory]
  );
  const run = useCallback<Run>(async (call) => (await attempt(call))?.order ?? null, [attempt]);
  // Al abrir o descartar un formulario, el fallo de la vez anterior ya no se dice.
  const dismiss = useCallback(() => setFailure(null), []);
  return { run, attempt, pending, failure, dismiss };
}

// ---------------------------------------------------------------------------------------------------------
// Pagar y cancelar: con 202 la API deja el pedido en tránsito y se lee cada 2 s hasta 30 s

export type PayKind = 'confirm-payment' | 'cancel';

function useConfirmationPolling(phase: Phase, setPhase: (phase: Phase) => void, read: () => Promise<Order | null>) {
  useEffect(() => {
    if (phase !== 'confirming') return;
    let ticks = 0;
    const timer = window.setInterval(async () => {
      ticks += 1;
      const order = await read();
      const settled = !!order && !inTransit(order);
      if (settled || ticks >= CONFIRM_TICKS) setPhase(settled ? 'idle' : 'slow');
    }, CONFIRM_POLL_MS);
    return () => window.clearInterval(timer);
  }, [phase, setPhase, read]);
}

function usePayment(id: string, run: Run, read: () => Promise<Order | null>) {
  const [phase, setPhase] = useState<Phase>('idle');
  useConfirmationPolling(phase, setPhase, read);
  const settle: (kind: PayKind) => Promise<void> = useCallback<(kind: PayKind) => Promise<void>>(
    async (kind) => {
      setPhase('sending');
      const repeat = () => void settle(kind);
      const order = await run({ scope: 'pay', repeat, request: post(`orders/${id}/${kind}`) });
      setPhase(order && inTransit(order) ? 'confirming' : 'idle');
    },
    [id, run]
  );
  return { phase, settle };
}

// ---------------------------------------------------------------------------------------------------------
// Los pasos de la entrega

// Tras una respuesta, 500 ms sin aceptar el paso siguiente: el foco ya está en él.
function useCooling() {
  const active = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const [cooling, setCooling] = useState(false);
  const start = useCallback(() => {
    active.current = true;
    setCooling(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      active.current = false;
      setCooling(false);
    }, COOL_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return { cooling, active, start };
}

// Lo que se anuncia a los lectores de pantalla; `tick` sube con cada paso hecho y lleva el foco a la acción siguiente.
interface Said {
  text: string;
  tick: number;
}

function useFinish(refreshHistory: () => Promise<void>) {
  const { cooling, active, start } = useCooling();
  const [said, setSaid] = useState<Said>({ text: '', tick: 0 });
  const finish = useCallback(
    (text: string) => {
      start();
      void refreshHistory();
      setSaid((last) => ({ text, tick: last.tick + 1 }));
    },
    [start, refreshHistory]
  );
  return { finish, said, cooling, active };
}

interface StepsDeps {
  id: string;
  run: Run;
  refreshHistory: () => Promise<void>;
}

type Finish = (text: string) => void;
type StepBack = (back: BackAction) => Promise<void>;

function useStepBack({ id, run }: StepsDeps, finish: Finish): StepBack {
  const toast = useToast();
  const stepBack: StepBack = useCallback<StepBack>(
    async (back) => {
      const repeat = () => void stepBack(back);
      const request = post(`orders/${id}/step-back`, stepBackBody(back));
      const order = await run({ scope: 'step', repeat, request });
      if (!order) return;
      // El mensaje breve ya es una región `role="status"`: el texto oculto de la página queda vacío para que un
      // lector de pantalla no lo lea dos veces. `finish` igual lleva el foco a la acción siguiente.
      toast(backMessage(order.code, order.deliveryStatus));
      finish('');
    },
    [id, run, toast, finish]
  );
  return stepBack;
}

// «Deshacer» devuelve el paso con la hora del paso que trajo la respuesta (D10).
function undoOf(order: Order, stepBack: StepBack) {
  const subject = subjectOfOrder(order);
  const back = subject ? backAction(subject) : null;
  return back ? { label: 'Deshacer', onAction: () => void stepBack(back) } : undefined;
}

function useAdvance({ id, run }: StepsDeps, finish: Finish, stepBack: StepBack, active: RefObject<boolean>) {
  const toast = useToast();
  const advance: (route: AdvanceRoute) => Promise<void> = useCallback<(route: AdvanceRoute) => Promise<void>>(
    async (route) => {
      if (active.current) return;
      const repeat = () => void advance(route);
      const order = await run({ scope: 'step', repeat, request: post(`orders/${id}/${route}`) });
      if (!order) return;
      toast(doneMessage(order.code, route), undoOf(order, stepBack));
      finish(announcement(order.code, route));
    },
    [id, run, toast, finish, stepBack, active]
  );
  return advance;
}

function useSolve({ id, run }: StepsDeps, finish: Finish, active: RefObject<boolean>) {
  const toast = useToast();
  const solve: () => Promise<void> = useCallback<() => Promise<void>>(async () => {
    if (active.current) return;
    const repeat = () => void solve();
    const order = await run({ scope: 'step', repeat, request: post(`orders/${id}/problem/solved`) });
    if (!order) return;
    toast('Problema resuelto');
    finish(`Pedido ${order.code}: problema resuelto`);
  }, [id, run, toast, finish, active]);
  return solve;
}

function useSteps(deps: StepsDeps) {
  const { finish, said, cooling, active } = useFinish(deps.refreshHistory);
  const stepBack = useStepBack(deps, finish);
  const advance = useAdvance(deps, finish, stepBack, active);
  const solve = useSolve(deps, finish, active);
  return { advance, stepBack, solve, said, cooling };
}

// ---------------------------------------------------------------------------------------------------------
// Entrega, notas, problema y cierre: devuelven si se guardó, para que el formulario sepa si cerrarse

function useSaved({ run, refreshHistory }: StepsDeps) {
  const toast = useToast();
  return useCallback(
    async (call: Call, text: string): Promise<boolean> => {
      const order = await run(call);
      if (order) {
        toast(text);
        void refreshHistory();
      }
      return order !== null;
    },
    [run, toast, refreshHistory]
  );
}

function useEdits(deps: StepsDeps) {
  const { id } = deps;
  const saved = useSaved(deps);
  const saveDelivery = (body: DeliveryBody) =>
    saved({ scope: 'delivery', request: put(`orders/${id}/delivery`, body) }, 'Entrega guardada');
  const saveText = (field: TextField, value: string | null) => {
    const text = field === 'note' ? 'Nota guardada' : 'Seguimiento guardado';
    const request = put(`orders/${id}/${field}`, { [field]: value });
    return saved({ scope: field, conflictScope: 'page', request }, text);
  };
  const reportProblem = (body: ProblemBody) =>
    saved({ scope: 'problem', conflictScope: 'page', request: post(`orders/${id}/problem`, body) }, 'Problema anotado');
  const returnOrder = (body: ReturnBody) => {
    const call: Call = { scope: 'return', conflictScope: 'page', request: post(`orders/${id}/return`, body) };
    return saved(call, 'Pedido cerrado con devolución');
  };
  return { saveDelivery, saveText, reportProblem, returnOrder };
}

// ---------------------------------------------------------------------------------------------------------
// Devoluciones (D7): abrir, registrar, corregir y quitar. Registrar, quitar y anotar dicen un 409 en la página y
// cierran su hoja; un fallo de «Corregir» o del «Deshacer» se dice dentro del bloque.

interface RefundDeps {
  id: string;
  attempt: Attempt;
  refreshHistory: () => Promise<void>;
}

const resultOf = (outcome: Outcome | null): RefundResult => {
  if (outcome?.order) return 'saved';
  return outcome?.failure?.conflict ? 'conflict' : 'failed';
};

function refundCall(id: string, refund: RefundCall, body: unknown): Call {
  const path = refund.action === 'open' ? `orders/${id}/refunds` : `orders/${id}/refunds/${refund.no}/${refund.action}`;
  const conflictScope: Scope | undefined = refund.action === 'reopen' ? undefined : 'page';
  return { scope: 'refund', conflictScope, refund, request: post(path, body) };
}

// La hora que «Deshacer» manda al corregir: la del registro o la de la quita que trajo la respuesta.
export function reopenAt(order: Order, no: number): string | null {
  const refund = order.refunds.find((item) => item.no === no);
  if (refund?.status === 'DONE') return refund.doneAt;
  // Una de pares quitada no vuelve: sus pares ya están otra vez en el pedido (D1).
  if (refund?.status !== 'VOID' || refund.kind === 'PAIRS') return null;
  return refund.voidedAt;
}

// En «Anotar», un 200 cuya devolución llega quitada no se da por bueno (D7).
export const openCheck =
  (no: number) =>
  (order: Order): string | null =>
    order.refunds.find((item) => item.no === no)?.status === 'VOID' ? OPEN_VOIDED : null;

type Reopen = (no: number, at: string) => Promise<RefundResult>;

function useReopen({ id, attempt, refreshHistory }: RefundDeps): Reopen {
  const toast = useToast();
  return useCallback<Reopen>(
    async (no, at) => {
      const outcome = await attempt(refundCall(id, { action: 'reopen', no }, { at }));
      if (outcome?.order) {
        toast('Devolución corregida: vuelve a «Por devolver»');
        void refreshHistory();
      }
      return resultOf(outcome);
    },
    [id, attempt, toast, refreshHistory]
  );
}

function useRefundDone(deps: RefundDeps, reopen: Reopen) {
  const toast = useToast();
  const { attempt, refreshHistory } = deps;
  return useCallback(
    async (call: Call, text: string): Promise<RefundResult> => {
      const outcome = await attempt(call);
      const order = outcome?.order;
      const no = call.refund?.no ?? 0;
      const at = order ? reopenAt(order, no) : null;
      if (order) {
        toast(text, at ? { label: 'Deshacer', onAction: () => void reopen(no, at) } : undefined);
        void refreshHistory();
      }
      return resultOf(outcome);
    },
    [attempt, refreshHistory, toast, reopen]
  );
}

function useRefunds(deps: RefundDeps) {
  const { id } = deps;
  const reopenRefund = useReopen(deps);
  const saved = useRefundDone(deps, reopenRefund);
  const registerRefund = (no: number, body: SettleRefundBody) =>
    saved(refundCall(id, { action: 'done', no }, body), 'Devolución registrada');
  const voidRefund = (no: number, body: VoidRefundBody) =>
    saved(refundCall(id, { action: 'void', no }, body), 'Devolución quitada: no había nada que devolver');
  const openRefund = (body: OpenRefundBody) => {
    const call = { ...refundCall(id, { action: 'open', no: body.no }, body), check: openCheck(body.no) };
    return saved(call, 'Dinero por devolver anotado');
  };
  return { openRefund, registerRefund, reopenRefund, voidRefund };
}

// ---------------------------------------------------------------------------------------------------------

// Un fallo de un paso o del pago deja de decirse cuando una lectura muestra que el pedido cambió (D10).
function visible(failure: Failure | null, order: Order | null): Failure | null {
  if (!failure || !['step', 'pay'].includes(failure.scope)) return failure;
  return failure.key === stateKey(failure.scope, order) ? failure : null;
}

// «Sigue confirmando…» solo mientras el pedido siga en tránsito.
const phaseOf = (phase: Phase, order: Order | null): Phase =>
  phase === 'slow' && order && !inTransit(order) ? 'idle' : phase;

export function useOrderActions(id: string) {
  const guard = useRef<Guard>(newGuard());
  const { reading, show, read, refreshHistory, retry } = useReading(id, guard);
  const latest = useRef<Order | null>(null);
  latest.current = reading.order;
  const { run, attempt, pending, failure, dismiss } = useRunner({ id, latest, guard, show, refreshHistory });
  const payment = usePayment(id, run, read);
  const steps = useSteps({ id, run, refreshHistory });
  const edits = useEdits({ id, run, refreshHistory });
  const refunds = useRefunds({ id, attempt, refreshHistory });
  useEffect(() => {
    void read();
  }, [read]);
  usePolling(() => void read(), POLL_MS);
  const phase = phaseOf(payment.phase, reading.order);
  const shown = visible(failure, reading.order);
  return { ...reading, retry, pending, failure: shown, dismiss, ...payment, phase, ...steps, ...edits, ...refunds };
}

export type OrderActions = ReturnType<typeof useOrderActions>;
