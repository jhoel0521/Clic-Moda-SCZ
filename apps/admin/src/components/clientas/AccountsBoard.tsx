import { useEffect, useRef, useState, type RefObject, type SyntheticEvent } from 'react';
import { api } from '../../lib/client-api';
import {
  laPazTime,
  resetMessage,
  searchQuery,
  waLink,
  type AccountSearch,
  type ResetLink,
  type StaffAccount,
  type WhatsAppValidation,
} from '../../lib/customer-accounts';
import { errorMessage } from '../../lib/types';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty';
import { ErrorBanner } from '../ui/alert';
import { Field } from '../ui/field';

const COPY_FLASH_MS = 3000;
const INVALID_QUERY = 'Escribe un correo o un WhatsApp de 8 dígitos';
const NOT_COPIED = 'No se pudo copiar. Selecciona la dirección y cópiala a mano';
const VALIDATE_HINT = 'Valídalo solo si esta persona te escribió desde ese número';
const LINK_HINT = 'Mándalo solo al WhatsApp de la cuenta. Quien tenga el enlace puede entrar';

const linkedText = (count: number): string => {
  if (count === 0) return 'Ningún pedido pasó a su historial';
  return count === 1 ? '1 pedido pasó a su historial' : `${count} pedidos pasaron a su historial`;
};

interface BoardState {
  data: AccountSearch | null;
  links: Record<string, ResetLink>;
  problems: Record<string, string>;
  notice: string;
  busy: string | null;
}

const EMPTY: BoardState = { data: null, links: {}, problems: {}, notice: '', busy: null };

// Cambios puros del estado: cada uno recibe el estado anterior y devuelve el siguiente.
const withItems = (state: BoardState, change: (items: StaffAccount[]) => StaffAccount[]): BoardState => ({
  ...state,
  data: state.data && { ...state.data, items: change(state.data.items) },
});

const withProblem = (state: BoardState, id: string, problem: string): BoardState => ({
  ...state,
  problems: { ...state.problems, [id]: problem },
});

type SetState = (change: (state: BoardState) => BoardState) => void;

// Una acción por cuenta a la vez (esas rutas no leen Idempotency-Key); un fallo queda junto a su cuenta.
function useAct(set: SetState) {
  const running = useRef(false);
  return async (id: string, run: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    set((state) => ({ ...withProblem(state, id, ''), busy: id }));
    try {
      await run();
    } catch (failure) {
      set((state) => withProblem(state, id, errorMessage(failure)));
    } finally {
      running.current = false;
      set((state) => ({ ...state, busy: null }));
    }
  };
}

function useAccounts() {
  const [state, setState] = useState<BoardState>(EMPTY);
  const set: SetState = (change) => setState(change);
  const act = useAct(set);
  const validate = (id: string) =>
    act(id, async () => {
      const done = await api<WhatsAppValidation>('POST', `customer-accounts/${id}/whatsapp-validation`);
      const notice = `WhatsApp validado. ${linkedText(done.linkedOrders)}`;
      set((s) => ({ ...withItems(s, (items) => items.map((i) => (i.id === id ? done.account : i))), notice }));
    });
  const createLink = (id: string) =>
    act(id, async () => {
      const link = await api<ResetLink>('POST', `customer-accounts/${id}/reset-links`);
      const notice = `Enlace creado. Vence a las ${laPazTime(link.expiresAt)}`;
      set((s) => ({ ...s, links: { ...s.links, [id]: link }, notice }));
    });
  const remove = (id: string) =>
    act(id, async () => {
      await api('DELETE', `customer-accounts/${id}`);
      set((s) => ({ ...withItems(s, (items) => items.filter((i) => i.id !== id)), notice: 'Cuenta borrada' }));
    });
  return { state, set, validate, createLink, remove };
}

type Accounts = ReturnType<typeof useAccounts>;

function useSearch(set: SetState) {
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const search = async (raw: string) => {
    const q = searchQuery(raw);
    setFieldError(q ? null : INVALID_QUERY);
    if (!q) return;
    setFailure(null);
    try {
      const data = await api<AccountSearch>('GET', `customer-accounts?${new URLSearchParams({ q })}`);
      set(() => ({ ...EMPTY, data }));
    } catch (error) {
      setFailure(errorMessage(error));
    }
  };
  return { fieldError, failure, search };
}

interface SearchFormProps {
  error: string | null;
  onSearch: (raw: string) => void;
  formRef: RefObject<HTMLFormElement | null>;
}

function SearchForm({ error, onSearch, formRef }: SearchFormProps) {
  const [text, setText] = useState('');
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    onSearch(text);
  };
  return (
    <form ref={formRef} role="search" onSubmit={submit} noValidate className="flex flex-col gap-3">
      <Field
        label="Correo o WhatsApp"
        type="search"
        enterKeyHint="search"
        maxLength={254}
        autoComplete="off"
        value={text}
        error={error}
        onChange={(e) => setText(e.target.value)}
      />
      <Button type="submit" icon="search" block>
        Buscar
      </Button>
    </form>
  );
}

function Announcement({ text }: { text: string }) {
  return (
    <p role="status" aria-live="polite" className="text-action font-semibold empty:sr-only">
      {text}
    </p>
  );
}

function Volume({ data }: { data: AccountSearch }) {
  const { today, last7Days } = data.newAccounts;
  return (
    <p className="bg-tint rounded-xl p-3 font-medium">{`Cuentas nuevas: ${today} hoy, ${last7Days} en los últimos 7 días`}</p>
  );
}

function PhoneLine({ account }: { account: StaffAccount }) {
  if (!account.phone) return <p className="text-muted">Sin WhatsApp</p>;
  return (
    <p className="flex flex-wrap items-center gap-2">
      <span className="font-medium">{account.phone}</span>
      <Badge tone={account.phoneValidated ? 'success' : 'warning'}>
        {account.phoneValidated ? 'Validado' : 'Sin validar'}
      </Badge>
    </p>
  );
}

// El botón dice «Copiado» unos segundos: el resultado se ve junto al botón, además de la región viva.
function CopyButton({ url, onCopy }: { url: string; onCopy: (url: string) => Promise<boolean> }) {
  const [result, setResult] = useState<boolean | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const click = async () => {
    setResult(await onCopy(url));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setResult(null), COPY_FLASH_MS);
  };
  const label = result === null ? 'Copiar' : result ? 'Copiado' : 'No se copió';
  return (
    <Button variant="secondary" block icon={result ? 'check' : undefined} onClick={() => void click()}>
      {label}
    </Button>
  );
}

interface LinkPanelProps {
  link: ResetLink;
  onCopy: (url: string) => Promise<boolean>;
}

// El enlace creado: vencimiento en hora de Bolivia, la dirección y las dos formas de mandarlo.
function LinkPanel({ link, onCopy }: LinkPanelProps) {
  const message = resetMessage(link);
  const style =
    'border-border bg-surface inline-flex min-h-12 items-center justify-center rounded-xl border px-5 font-semibold';
  return (
    <div className="bg-tint flex flex-col gap-3 rounded-xl p-3">
      <p className="font-semibold">{`Vence a las ${laPazTime(link.expiresAt)}`}</p>
      <p className="text-sm font-medium break-all select-all">{link.url}</p>
      <div className="flex flex-col gap-3">
        <CopyButton url={link.url} onCopy={onCopy} />
        <a href={waLink(link.phone, message)} target="_blank" rel="noreferrer" className={style}>
          Enviar por WhatsApp
        </a>
      </div>
      <p className="text-muted text-sm">{LINK_HINT}</p>
    </div>
  );
}

interface CardProps {
  account: StaffAccount;
  link: ResetLink | undefined;
  problem: string | undefined;
  busy: boolean;
  canDelete: boolean;
  actions: Pick<Accounts, 'validate' | 'createLink'> & {
    copy: (url: string) => Promise<boolean>;
    ask: (id: string) => void;
  };
}

function ValidateAction({ account, busy, actions }: Omit<CardProps, 'link' | 'problem' | 'canDelete'>) {
  return (
    <div className="flex flex-col gap-1">
      <Button block disabled={busy} onClick={() => void actions.validate(account.id)}>
        Validar WhatsApp
      </Button>
      <p className="text-muted text-sm">{VALIDATE_HINT}</p>
    </div>
  );
}

// «Borrar cuenta» es secundario (borde de peligro): el relleno rojo queda para el diálogo de confirmación.
function DeleteAction({ account, busy, actions }: Omit<CardProps, 'link' | 'problem' | 'canDelete'>) {
  return (
    <Button
      variant="secondary"
      block
      className="border-danger text-danger"
      disabled={busy}
      onClick={() => actions.ask(account.id)}
    >
      Borrar cuenta
    </Button>
  );
}

function AccountActions(props: Omit<CardProps, 'link' | 'problem'>) {
  const { account, busy, canDelete, actions } = props;
  return (
    <div className="flex flex-col gap-4">
      {!!account.phone && !account.phoneValidated && <ValidateAction {...props} />}
      {account.phone && (
        <Button variant="secondary" block disabled={busy} onClick={() => void actions.createLink(account.id)}>
          Crear enlace
        </Button>
      )}
      {canDelete && <DeleteAction {...props} />}
    </div>
  );
}

function AccountCard(props: CardProps) {
  const { account, link, problem, actions } = props;
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="min-w-0">
        <h2 className="text-lg font-bold break-words">{account.email}</h2>
        <p className={account.name ? '' : 'text-muted'}>{account.name ?? 'Sin nombre'}</p>
      </div>
      <PhoneLine account={account} />
      {problem && <ErrorBanner>{problem}</ErrorBanner>}
      {link && <LinkPanel link={link} onCopy={actions.copy} />}
      <AccountActions {...props} />
    </Card>
  );
}

interface DeleteDialogProps {
  account: StaffAccount;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

// Pregunta antes de borrar: nombra el correo y avisa qué pasa con los pedidos. <dialog> modal nativo.
function DeleteDialog({ account, busy, onConfirm, onClose }: DeleteDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const style = 'bg-surface m-auto w-[min(92vw,26rem)] rounded-3xl p-0 backdrop:bg-black/40';
  return (
    <dialog ref={ref} onClose={onClose} aria-label="Borrar cuenta" className={style}>
      <div className="flex flex-col gap-4 p-5">
        <h1 className="text-xl font-bold">Borrar cuenta</h1>
        <p className="break-words">
          Cuenta <strong>{account.email}</strong>
        </p>
        <p>Sus pedidos quedan sin cuenta, con el nombre y el WhatsApp con que se hicieron.</p>
        <Button variant="danger" block disabled={busy} onClick={onConfirm}>
          {busy ? 'Borrando…' : 'Borrar cuenta'}
        </Button>
        <Button variant="secondary" block onClick={() => ref.current?.close()}>
          Volver
        </Button>
      </div>
    </dialog>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function useCopy(set: SetState) {
  return async (url: string): Promise<boolean> => {
    const copied = await copyText(url);
    set((s) => ({ ...s, notice: copied ? 'Enlace copiado' : NOT_COPIED }));
    return copied;
  };
}

// Borrar en dos pasos (preguntar y confirmar); al cerrarse el diálogo tras borrar, el foco pasa a `onDeleted`.
function useDeleteFlow(remove: (id: string) => Promise<void>, onDeleted: () => void) {
  const [asking, setAsking] = useState<string | null>(null);
  const deleted = useRef(false);
  useEffect(() => {
    if (asking !== null || !deleted.current) return;
    deleted.current = false;
    onDeleted();
  }, [asking, onDeleted]);
  const confirm = async (id: string) => {
    await remove(id);
    deleted.current = true;
    setAsking(null);
  };
  return { asking, setAsking, confirm };
}

interface ResultsProps {
  accounts: Accounts;
  canDelete: boolean;
  onDeleted: () => void;
}

function Results({ accounts, canDelete, onDeleted }: ResultsProps) {
  const { state, set, validate, createLink, remove } = accounts;
  const { asking, setAsking, confirm } = useDeleteFlow(remove, onDeleted);
  const copy = useCopy(set);
  const target = state.data?.items.find((item) => item.id === asking);
  if (!state.data) return null;
  if (state.data.items.length === 0) return <EmptyState title="No hay cuentas con ese correo o WhatsApp" icon="key" />;
  const actions = { validate, createLink, copy, ask: setAsking };
  return (
    <>
      <AccountList state={state} canDelete={canDelete} actions={actions} />
      {target && (
        <DeleteDialog
          account={target}
          busy={state.busy === target.id}
          onConfirm={() => void confirm(target.id)}
          onClose={() => setAsking(null)}
        />
      )}
    </>
  );
}

interface ListProps {
  state: BoardState;
  canDelete: boolean;
  actions: CardProps['actions'];
}

function AccountList({ state, canDelete, actions }: ListProps) {
  return (
    <ul className="flex flex-col gap-3">
      {state.data?.items.map((account) => (
        <li key={account.id}>
          <AccountCard
            account={account}
            link={state.links[account.id]}
            problem={state.problems[account.id]}
            busy={state.busy !== null}
            canDelete={canDelete}
            actions={actions}
          />
        </li>
      ))}
    </ul>
  );
}

export default function AccountsBoard({ canDelete }: { canDelete: boolean }) {
  const accounts = useAccounts();
  const { fieldError, failure, search } = useSearch(accounts.set);
  const { data, notice } = accounts.state;
  const formRef = useRef<HTMLFormElement>(null);
  // Tras borrar, la tarjeta ya no existe: el foco va al buscador.
  const focusSearch = () => formRef.current?.querySelector('input')?.focus();
  return (
    <div className="flex flex-col gap-4">
      <SearchForm formRef={formRef} error={fieldError} onSearch={(raw) => void search(raw)} />
      <Announcement text={notice} />
      {failure && <ErrorBanner>{failure}</ErrorBanner>}
      {data && <Volume data={data} />}
      <Results accounts={accounts} canDelete={canDelete} onDeleted={focusSearch} />
    </div>
  );
}
