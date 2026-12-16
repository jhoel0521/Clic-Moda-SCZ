import { useRef, useState, type ChangeEvent, type RefObject } from 'react';
import type { ChatMessage } from '../../lib/chats';
import { issueOf, replyProblem, REVIEWED_TEXT } from '../../lib/cases';
import { api } from '../../lib/client-api';
import { errorMessage } from '../../lib/types';
import { useFocusRequest } from '../comunes/useFocusRequest';
import RejectDraftDialog from './RejectDraftDialog';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { ErrorBanner } from '../ui/alert';
import { TextAreaField } from '../ui/textarea';

interface Props {
  chatId: string;
  draft: ChatMessage;
  // Se revisó (o ya lo había revisado otra persona): el texto es lo que se anuncia al quitar el borrador.
  onReviewed: (notice: string) => void;
}

const BODY_MAX = 4096;

// Aprobar manda el borrador tal cual; corregir manda el texto nuevo. Un borrador ya revisado se quita de la vista.
function useApprove({ chatId, draft, onReviewed }: Props) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const approve = async (body?: string): Promise<void> => {
    setBusy(true);
    setFailure(null);
    try {
      await api('POST', `conversations/${chatId}/drafts/${draft.id}/approve`, body === undefined ? {} : { body });
      onReviewed(body === undefined ? 'Borrador enviado' : 'Borrador corregido y enviado');
    } catch (problem) {
      setFailure(problem);
      if (replyProblem(problem, '') === REVIEWED_TEXT) onReviewed(REVIEWED_TEXT);
    } finally {
      setBusy(false);
    }
  };
  return { busy, failure, approve };
}

interface EditingProps {
  draft: ChatMessage;
  flow: ReturnType<typeof useApprove>;
  onCancel: () => void;
}

function Editing({ draft, flow, onCancel }: EditingProps) {
  const [text, setText] = useState(draft.body ?? '');
  const error = issueOf(flow.failure, 'body');
  const change = (e: ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value);
  return (
    <>
      <TextAreaField
        autoFocus
        label="Texto corregido"
        maxLength={BODY_MAX}
        value={text}
        error={error}
        onChange={change}
      />
      <div className="flex flex-wrap gap-4">
        <SendButton busy={flow.busy} onSend={() => void flow.approve(text.trim())} />
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </>
  );
}

function SendButton({ busy, onSend }: { busy: boolean; onSend: () => void }) {
  return (
    <Button disabled={busy} onClick={onSend}>
      {busy ? 'Enviando…' : 'Enviar corregido'}
    </Button>
  );
}

function Choices({
  flow,
  editRef,
  onEdit,
  onReject,
}: {
  flow: ReturnType<typeof useApprove>;
  editRef: RefObject<HTMLButtonElement | null>;
  onEdit: () => void;
  onReject: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-4">
      <Button disabled={flow.busy} onClick={() => void flow.approve()}>
        {flow.busy ? 'Enviando…' : 'Aprobar y enviar'}
      </Button>
      <Button ref={editRef} variant="secondary" disabled={flow.busy} onClick={onEdit}>
        Corregir
      </Button>
      <Button variant="secondary" disabled={flow.busy} onClick={onReject}>
        Rechazar
      </Button>
    </div>
  );
}

// Qué se ve del borrador. Al cancelar la corrección el foco vuelve a «Corregir», que se había quitado de la pantalla.
function useMode() {
  const [mode, setMode] = useState<'view' | 'edit' | 'reject'>('view');
  const editRef = useRef<HTMLButtonElement>(null);
  const focusEdit = useFocusRequest(editRef);
  const cancelEdit = () => {
    setMode('view');
    focusEdit();
  };
  return { mode, setMode, editRef, cancelEdit };
}

// El borrador que el agente dejó por aprobar: se ve como texto, nunca como HTML.
export default function DraftReview(props: Props) {
  const flow = useApprove(props);
  const { mode, setMode, editRef, cancelEdit } = useMode();
  const general = flow.failure !== null && !issueOf(flow.failure, 'body');
  return (
    <Card className="flex flex-col gap-3 p-4">
      <h2 className="text-lg font-bold">Borrador por aprobar</h2>
      <p className="break-words whitespace-pre-wrap">{props.draft.body}</p>
      {mode !== 'edit' && (
        <Choices flow={flow} editRef={editRef} onEdit={() => setMode('edit')} onReject={() => setMode('reject')} />
      )}
      {mode === 'edit' && <Editing draft={props.draft} flow={flow} onCancel={cancelEdit} />}
      {general && <ErrorBanner>{replyProblem(flow.failure, errorMessage(flow.failure))}</ErrorBanner>}
      {mode === 'reject' && (
        <RejectDraftDialog
          chatId={props.chatId}
          draftId={props.draft.id}
          onDone={props.onReviewed}
          onClose={() => setMode('view')}
        />
      )}
    </Card>
  );
}
