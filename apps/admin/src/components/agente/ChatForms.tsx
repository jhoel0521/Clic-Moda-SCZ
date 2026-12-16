import { useId, useRef, useState, type ChangeEvent, type SyntheticEvent } from 'react';
import { FILE_ACCEPT, fileProblem, newExternalId, type Chat, type ChatMessage } from '../../lib/chats';
import { ApiError, api, apiUpload } from '../../lib/client-api';
import { errorMessage } from '../../lib/types';
import { Button } from '../ui/button';
import { ErrorBanner } from '../ui/alert';
import { TextAreaField } from '../ui/textarea';

const BODY_MAX = 4096;
const NEEDS_CONTENT = 'Escribe un mensaje o adjunta un archivo';
const DUPLICATE_NOTE = 'Repetido: el chat no suma otro mensaje';

interface Draft {
  externalId: string;
  body: string;
  file: File | null;
}

interface Problems {
  body: string | null;
  file: string | null;
  general: string | null;
}

const NO_PROBLEMS: Problems = { body: null, file: null, general: null };

function toForm(chat: Chat, draft: Draft): FormData {
  const form = new FormData();
  form.set('externalId', draft.externalId);
  form.set('phone', chat.contactPhone);
  if (chat.contactName) form.set('name', chat.contactName);
  form.set('body', draft.body);
  if (draft.file) form.set('file', draft.file);
  return form;
}

// Qué campo señala cada error de la API; lo que no es de un campo va arriba del formulario.
function problemsOf(failure: unknown): Problems {
  const issues = failure instanceof ApiError ? failure.issues : [];
  const of = (field: string) => issues.find((issue) => issue.field === field)?.message ?? null;
  const body = of('body');
  const file = of('file');
  return { body, file, general: body || file ? null : errorMessage(failure) };
}

// Antes de enviar: un archivo que no vale o un mensaje sin texto ni archivo. Nulo si se puede enviar.
function draftProblems(draft: Draft): Problems | null {
  const file = draft.file ? fileProblem(draft.file) : null;
  const body = draft.body || draft.file ? null : NEEDS_CONTENT;
  return file || body ? { ...NO_PROBLEMS, file, body } : null;
}

export interface SentResult {
  conversationId?: string;
  duplicate?: boolean;
}

type Outcome = { sent: SentResult; problems: null } | { sent: null; problems: Problems };

async function postDraft(chat: Chat, draft: Draft): Promise<Outcome> {
  try {
    return { sent: await apiUpload<SentResult>('channel/simulator/inbound', toForm(chat, draft)), problems: null };
  } catch (failure) {
    return { sent: null, problems: problemsOf(failure) };
  }
}

function useCustomerSend(chat: Chat, onSent: (result: SentResult) => void) {
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<Problems>(NO_PROBLEMS);
  const [notice, setNotice] = useState('');
  const [last, setLast] = useState<Draft | null>(null);
  const post = async (draft: Draft): Promise<boolean> => {
    setBusy(true);
    setNotice('');
    const outcome = await postDraft(chat, draft);
    setBusy(false);
    setProblems(outcome.problems ?? NO_PROBLEMS);
    if (!outcome.sent) return false;
    setLast(draft);
    setNotice(outcome.sent.duplicate ? DUPLICATE_NOTE : '');
    onSent(outcome.sent);
    return true;
  };
  const send = async (draft: Draft): Promise<boolean> => {
    const found = draftProblems(draft);
    if (found) setProblems(found);
    return found ? false : post(draft);
  };
  const checkFile = (file: File | null) => setProblems((p) => ({ ...p, file: file ? fileProblem(file) : null }));
  return { busy, problems, notice, last, send, post, checkFile };
}

interface FileFieldProps {
  error: string | null;
  inputKey: number;
  onPick: (file: File | null) => void;
}

function FileError({ id, text }: { id: string; text: string | null }) {
  if (!text) return null;
  return (
    <p id={id} role="alert" className="text-danger text-sm font-medium">
      {text}
    </p>
  );
}

function FileField({ error, inputKey, onPick }: FileFieldProps) {
  const id = useId();
  const change = (event: ChangeEvent<HTMLInputElement>) => onPick(event.target.files?.[0] ?? null);
  const style = `min-h-12 w-full rounded-xl border bg-surface px-3 py-2 text-base ${error ? 'border-danger' : 'border-border'}`;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        Adjuntar archivo
      </label>
      <input
        key={inputKey}
        id={id}
        type="file"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        accept={FILE_ACCEPT}
        onChange={change}
        className={style}
      />
      <FileError id={`${id}-error`} text={error} />
    </div>
  );
}

function useCustomerForm(chat: Chat, onSent: (result: SentResult) => void) {
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const area = useRef<HTMLTextAreaElement>(null);
  const sender = useCustomerSend(chat, onSent);
  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    const sent = await sender.send({ externalId: newExternalId(), body: text.trim(), file });
    if (sent) {
      setText('');
      setFile(null);
      setFileKey((key) => key + 1);
    }
    area.current?.focus();
  };
  const pick = (picked: File | null) => {
    setFile(picked);
    sender.checkFile(picked);
  };
  return { text, setText, fileKey, area, sender, submit, pick };
}

function FormTitle({ id, children }: { id: string; children: string }) {
  return (
    <h3 id={id} className="text-lg font-bold">
      {children}
    </h3>
  );
}

function CustomerFields({ form }: { form: ReturnType<typeof useCustomerForm> }) {
  const { problems } = form.sender;
  return (
    <>
      <TextAreaField
        ref={form.area}
        label="Mensaje de la clienta"
        maxLength={BODY_MAX}
        value={form.text}
        error={problems.body}
        onChange={(e) => form.setText(e.target.value)}
      />
      <FileField error={problems.file} inputKey={form.fileKey} onPick={form.pick} />
      {problems.general && <ErrorBanner>{problems.general}</ErrorBanner>}
    </>
  );
}

// «Escribir como clienta»: texto y archivo opcional; «Reenviar el último» repite el mismo id para probar el duplicado.
export function CustomerForm({ chat, onSent }: { chat: Chat; onSent: (result: SentResult) => void }) {
  const form = useCustomerForm(chat, onSent);
  const { sender } = form;
  return (
    <form
      onSubmit={(e) => void form.submit(e)}
      noValidate
      aria-labelledby="form-clienta"
      className="flex flex-col gap-3"
    >
      <FormTitle id="form-clienta">Escribir como clienta</FormTitle>
      <CustomerFields form={form} />
      <Button type="submit" block disabled={sender.busy}>
        {sender.busy ? 'Enviando…' : 'Enviar como clienta'}
      </Button>
      <RepeatLast sender={sender} onDone={() => form.area.current?.focus()} />
      <p role="status" className="text-muted text-sm empty:sr-only">
        {sender.notice}
      </p>
    </form>
  );
}

function RepeatLast({ sender, onDone }: { sender: ReturnType<typeof useCustomerSend>; onDone: () => void }) {
  const repeat = async () => {
    if (sender.last) await sender.post(sender.last);
    onDone();
  };
  return (
    <Button variant="secondary" block disabled={sender.busy || !sender.last} onClick={() => void repeat()}>
      Reenviar el último
    </Button>
  );
}

function useStaffPost(chatId: string, onSent: (message: ChatMessage) => void, afterPost: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const post = async (body: string): Promise<boolean> => {
    setBusy(true);
    try {
      onSent(await api<ChatMessage>('POST', `conversations/${chatId}/staff-messages`, { body }));
      setError(null);
      return true;
    } catch (failure) {
      setError(errorMessage(failure));
      return false;
    } finally {
      setBusy(false);
      afterPost();
    }
  };
  return { busy, error, setError, post };
}

function useStaffForm(chatId: string, onSent: (message: ChatMessage) => void) {
  const [text, setText] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  const staff = useStaffPost(chatId, onSent, () => area.current?.focus());
  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (!body) staff.setError('Escribe un mensaje');
    else if (await staff.post(body)) setText('');
  };
  return { text, setText, busy: staff.busy, error: staff.error, area, submit };
}

// «Escribir como persona»: pausa al agente; un error (por ejemplo, ventana de 24 horas cerrada) va bajo el campo.
export function StaffForm({ chatId, onSent }: { chatId: string; onSent: (message: ChatMessage) => void }) {
  const form = useStaffForm(chatId, onSent);
  return (
    <form
      onSubmit={(e) => void form.submit(e)}
      noValidate
      aria-labelledby="form-persona"
      className="flex flex-col gap-3"
    >
      <FormTitle id="form-persona">Escribir como persona</FormTitle>
      <TextAreaField
        ref={form.area}
        label="Mensaje de la persona"
        maxLength={BODY_MAX}
        value={form.text}
        error={form.error}
        onChange={(e) => form.setText(e.target.value)}
      />
      <Button type="submit" variant="secondary" block disabled={form.busy}>
        {form.busy ? 'Enviando…' : 'Enviar como persona'}
      </Button>
    </form>
  );
}
