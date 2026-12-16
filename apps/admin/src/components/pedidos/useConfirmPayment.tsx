import { useState, useLayoutEffect } from 'react';
import {
  confirmConflictText,
  confirmQuestion,
  readAtLabel,
  type CaseCard as Card,
  type HeldOrder,
} from '../../lib/cases';
import { ApiError, api } from '../../lib/client-api';
import { errorMessage } from '../../lib/types';
import ConfirmDialog from './ConfirmDialog';

interface Asking {
  card: Card;
  order: HeldOrder;
  // La hora del servidor del sondeo que trajo la tarjeta.
  readAt: string;
}

interface Problem {
  text: string;
  locked: boolean;
}

// Con un 409 o un 404 no se confirmó nada: el diálogo lo dice y ya no ofrece confirmar.
function problemOf(failure: unknown, code: string): Problem {
  if (!(failure instanceof ApiError)) return { text: errorMessage(failure), locked: false };
  const status = failure.details?.status;
  const text = confirmConflictText(code, failure.status, typeof status === 'string' ? status : null);
  return { text: text ?? failure.message, locked: text !== null };
}

// Una sola llamada por toque, con el estado que mostraba la tarjeta.
const sendConfirmation = (order: HeldOrder) =>
  api('POST', `orders/${order.id}/confirm-payment`, { expectedStatus: 'RESERVED' });

// Pide el foco para la tarjeta con ese id; se concede en `useLayoutEffect`, con la tarjeta ya pintada.
function useCardFocus() {
  const [target, setTarget] = useState<{ id: string; n: number } | null>(null);
  useLayoutEffect(() => {
    if (target) document.querySelector<HTMLElement>(`[data-case="${target.id}"]`)?.focus();
  }, [target]);
  return (id: string) => setTarget((last) => ({ id, n: (last?.n ?? 0) + 1 }));
}

interface Options {
  // La hora del servidor de la última lectura.
  readAt: () => string;
  // Vuelve a pedir los casos (al confirmar y al cerrar un diálogo que no confirmó).
  refresh: () => Promise<void>;
  say: (text: string) => void;
}

// Lo que se pregunta (tarjeta, pedido y hora de lectura) y el problema que dejó el último intento.
function useAsking(readAt: () => string) {
  const [asking, setAsking] = useState<Asking | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const open = (card: Card, order: HeldOrder) => {
    setProblem(null);
    setAsking({ card, order, readAt: readAt() });
  };
  return { asking, setAsking, problem, setProblem, open };
}

// Confirmar el pago de una tarjeta: la llamada lleva el id del pedido que mostraba y `expectedStatus`, una sola vez
// por toque; ante un 409 o un 404 no se reintenta ni se pasa a otro pedido.
export function useConfirmPayment({ readAt, refresh, say }: Options) {
  const { asking, setAsking, problem, setProblem, open } = useAsking(readAt);
  const [busy, setBusy] = useState(false);
  const focusCard = useCardFocus();
  const accept = async (): Promise<void> => {
    if (!asking) return;
    setBusy(true);
    try {
      await sendConfirmation(asking.order);
      say(`Pago confirmado: ${asking.order.code}`);
      setAsking(null);
      await refresh();
      focusCard(asking.card.conversationId);
    } catch (failure) {
      setProblem(problemOf(failure, asking.order.code));
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    if (problem) void refresh();
    setAsking(null);
  };
  return { asking, busy, problem, open, accept, close };
}

// El diálogo de «Confirmar pago»: 2 toques desde la tarjeta, con el código, el total y la hora de lectura.
export function PaymentDialog({ confirm }: { confirm: ReturnType<typeof useConfirmPayment> }) {
  const { asking, problem } = confirm;
  if (!asking) return null;
  return (
    <ConfirmDialog
      title={confirmQuestion(asking.order)}
      code={asking.order.code}
      totalCents={asking.order.totalCents}
      message={readAtLabel(asking.readAt)}
      confirmLabel="Confirmar pago"
      busy={confirm.busy}
      error={problem?.text}
      locked={problem?.locked}
      onConfirm={() => void confirm.accept()}
      onClose={confirm.close}
    />
  );
}
