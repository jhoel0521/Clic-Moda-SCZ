import { useEffect, useRef, useState } from 'react';
import { openModal } from '../../lib/modal';
import { issueOf, REJECT_REASONS, replyProblem, REVIEWED_TEXT, type RejectReason } from '../../lib/cases';
import { api } from '../../lib/client-api';
import { errorMessage } from '../../lib/types';
import { Button } from '../ui/button';
import { ErrorBanner } from '../ui/alert';
import { TextAreaField } from '../ui/textarea';

interface Props {
  chatId: string;
  draftId: string;
  // Se rechazó, o ya lo había revisado otra persona: el mensaje es lo que se anuncia.
  onDone: (notice: string) => void;
  onClose: () => void;
}

function useReject({ chatId, draftId, onDone }: Pick<Props, 'chatId' | 'draftId' | 'onDone'>) {
  const [reason, setReason] = useState<RejectReason | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const send = async (): Promise<void> => {
    setBusy(true);
    try {
      const body = { reason, ...(note.trim() ? { note: note.trim() } : {}) };
      await api('POST', `conversations/${chatId}/drafts/${draftId}/reject`, body);
      onDone('Borrador rechazado: la clienta no recibió nada');
    } catch (problem) {
      setFailure(problem);
      if (replyProblem(problem, '') === REVIEWED_TEXT) onDone(REVIEWED_TEXT);
    } finally {
      setBusy(false);
    }
  };
  return { reason, setReason, note, setNote, busy, failure, send };
}

function Reasons({ form }: { form: ReturnType<typeof useReject> }) {
  const error = issueOf(form.failure, 'reason');
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="text-sm font-semibold">Motivo</legend>
      {REJECT_REASONS.map((option) => (
        <label key={option.value} className="flex min-h-12 items-center gap-3">
          <input
            type="radio"
            name="reject-reason"
            className="size-6"
            checked={form.reason === option.value}
            onChange={() => form.setReason(option.value)}
          />
          {option.label}
        </label>
      ))}
      {error && (
        <p role="alert" className="text-danger text-sm font-medium">
          {error}
        </p>
      )}
    </fieldset>
  );
}

interface FooterProps {
  busy: boolean;
  onSend: () => void;
  onBack: () => void;
}

function Footer({ busy, onSend, onBack }: FooterProps) {
  return (
    <>
      <Button variant="danger" block disabled={busy} onClick={onSend}>
        {busy ? 'Enviando…' : 'Rechazar borrador'}
      </Button>
      <Button variant="secondary" block data-safe onClick={onBack}>
        Volver
      </Button>
    </>
  );
}

function NoteField({ form }: { form: ReturnType<typeof useReject> }) {
  return (
    <TextAreaField
      label="Nota (obligatoria con «Otro»)"
      maxLength={200}
      value={form.note}
      error={issueOf(form.failure, 'note')}
      onChange={(e) => form.setNote(e.target.value)}
    />
  );
}

// Rechazar un borrador: pide el motivo y, con «Otro», una nota. Los errores de campo van bajo su campo.
export default function RejectDraftDialog(props: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    openModal(ref.current);
  }, []);
  const form = useReject(props);
  const general = form.failure !== null && !issueOf(form.failure, 'reason') && !issueOf(form.failure, 'note');
  return (
    <dialog
      ref={ref}
      onClose={props.onClose}
      aria-label="Rechazar el borrador"
      className="bg-surface m-auto w-[min(92vw,26rem)] rounded-3xl p-0 backdrop:bg-black/40"
    >
      <div className="flex flex-col gap-4 p-5">
        <h1 className="text-xl font-bold">Rechazar el borrador</h1>
        <Reasons form={form} />
        <NoteField form={form} />
        {general && <ErrorBanner>{replyProblem(form.failure, errorMessage(form.failure))}</ErrorBanner>}
        <Footer busy={form.busy} onSend={() => void form.send()} onBack={() => ref.current?.close()} />
      </div>
    </dialog>
  );
}
