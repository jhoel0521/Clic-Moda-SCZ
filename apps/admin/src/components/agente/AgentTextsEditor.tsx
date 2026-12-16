import { useCallback, useEffect, useRef, useState, type RefObject, type SyntheticEvent } from 'react';
import {
  counterText,
  kindText,
  RESET_DONE,
  RESET_QUESTION,
  SAVED_TEXT,
  TEXT_LABEL,
  TEXT_MAX,
  TEXTS_ERROR,
  type AgentText,
} from '../../lib/agent';
import { issueOf } from '../../lib/cases';
import { api } from '../../lib/client-api';
import { errorMessage } from '../../lib/types';
import { useFocusRequest } from '../comunes/useFocusRequest';
import ConfirmPrompt from '../comunes/ConfirmPrompt';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { ErrorBanner } from '../ui/alert';
import { TextAreaField } from '../ui/textarea';

interface FormProps {
  text: AgentText;
  onChanged: (text: AgentText) => void;
}

// Una llamada que cambia el texto: desactiva el botón mientras espera y guarda el fallo para mostrarlo.
function useTextCall(onChanged: (text: AgentText) => void) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const call = async (action: () => Promise<AgentText>, after: (next: AgentText) => void): Promise<void> => {
    setBusy(true);
    try {
      const next = await action();
      setFailure(null);
      after(next);
      onChanged(next);
    } catch (problem) {
      setFailure(problem);
    } finally {
      setBusy(false);
    }
  };
  return { busy, failure, call };
}

// Guardar y volver al genérico: un error de campo va bajo el campo y lo escrito se conserva.
function useTextForm({ text, onChanged }: FormProps) {
  const [body, setBody] = useState(text.body);
  const [saved, setSaved] = useState('');
  const { busy, failure, call } = useTextCall(onChanged);
  const save = () => {
    setSaved('');
    return call(
      () => api<AgentText>('PUT', `agent/texts/${text.key}`, { body }),
      () => setSaved(SAVED_TEXT)
    );
  };
  const reset = () =>
    call(
      () => api<AgentText>('DELETE', `agent/texts/${text.key}`),
      (next) => {
        setBody(next.body);
        setSaved(RESET_DONE);
      }
    );
  // Escribir de nuevo borra el «Guardado» anterior: ya no es cierto.
  const edit = (next: string) => {
    setBody(next);
    setSaved('');
  };
  return { body, edit, busy, saved, failure, save, reset };
}

type Form = ReturnType<typeof useTextForm>;

function Fields({ text, form, area }: { text: AgentText; form: Form; area: RefObject<HTMLTextAreaElement | null> }) {
  const fieldError = issueOf(form.failure, 'body');
  return (
    <>
      <TextAreaField
        ref={area}
        label={TEXT_LABEL[text.key]}
        rows={6}
        maxLength={TEXT_MAX}
        value={form.body}
        error={fieldError}
        hint={`${kindText(text)} · ${counterText(form.body.length)}`}
        onChange={(e) => form.edit(e.target.value)}
      />
      {form.failure && !fieldError && <ErrorBanner>{errorMessage(form.failure)}</ErrorBanner>}
    </>
  );
}

interface ButtonsProps {
  text: AgentText;
  form: Form;
  onReset: () => void;
}

function Buttons({ text, form, onReset }: ButtonsProps) {
  const dirty = form.body !== text.body;
  return (
    <div className="flex flex-wrap gap-4">
      <Button type="submit" variant={dirty ? 'primary' : 'secondary'} disabled={form.busy || !dirty}>
        {form.busy ? 'Guardando…' : 'Guardar'}
      </Button>
      {!text.isDefault && (
        <Button variant="secondary" disabled={form.busy} onClick={onReset}>
          Volver al genérico
        </Button>
      )}
    </div>
  );
}

function ResetPrompt({ form, onDone }: { form: Form; onDone: () => void }) {
  return (
    <ConfirmPrompt
      question={RESET_QUESTION}
      confirmLabel="Volver al genérico"
      busy={form.busy}
      onConfirm={() => void form.reset().then(onDone)}
      onClose={onDone}
    />
  );
}

// «Volver al genérico» desaparece al terminar: el foco pasa al campo para no perderse.
function useResetPrompt(area: RefObject<HTMLTextAreaElement | null>) {
  const [asking, setAsking] = useState(false);
  const focusArea = useFocusRequest(area);
  const done = () => {
    setAsking(false);
    focusArea();
  };
  return { asking, setAsking, done };
}

function TextForm(props: FormProps) {
  const form = useTextForm(props);
  const area = useRef<HTMLTextAreaElement>(null);
  const { asking, setAsking, done } = useResetPrompt(area);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    void form.save();
  };
  return (
    <Card className="p-4">
      <form onSubmit={submit} noValidate className="flex flex-col gap-3">
        <Fields text={props.text} form={form} area={area} />
        <Buttons text={props.text} form={form} onReset={() => setAsking(true)} />
        <p role="status" className="font-semibold empty:sr-only">
          {form.saved}
        </p>
      </form>
      {asking && <ResetPrompt form={form} onDone={done} />}
    </Card>
  );
}

function useTexts() {
  const [texts, setTexts] = useState<AgentText[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      setTexts((await api<{ items: AgentText[] }>('GET', 'agent/texts')).items);
    } catch (failure) {
      setError(errorMessage(failure) || TEXTS_ERROR);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const replace = (next: AgentText) => setTexts((list) => list && list.map((t) => (t.key === next.key ? next : t)));
  return { texts, error, load, replace };
}

// Pantalla «Agente»: un formulario por texto del negocio, solo para el Gerente.
export default function AgentTextsEditor() {
  const { texts, error, load, replace } = useTexts();
  if (error) {
    return (
      <>
        <ErrorBanner>{error}</ErrorBanner>
        <Button variant="secondary" onClick={() => void load()}>
          Reintentar
        </Button>
      </>
    );
  }
  if (!texts) return <p className="text-muted">Cargando…</p>;
  return (
    <div className="flex flex-col gap-4">
      {texts.map((text) => (
        <TextForm key={text.key} text={text} onChanged={replace} />
      ))}
    </div>
  );
}
