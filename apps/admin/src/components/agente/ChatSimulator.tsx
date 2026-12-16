import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import {
  chatPhone,
  lastMessageText,
  NO_CHATS,
  PHONE_ERROR,
  SIMULATOR_OFF,
  stateText,
  type Chat,
  type ChatList,
} from '../../lib/chats';
import { api } from '../../lib/client-api';
import { formatPhone } from '../../lib/phone';
import { usePolling } from '../../lib/polling';
import { errorMessage } from '../../lib/types';
import AgentStatus from './AgentStatus';
import AgentSwitch from './AgentSwitch';
import ChatView from './ChatView';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty';
import { ErrorBanner } from '../ui/alert';
import { Field } from '../ui/field';

const POLL_MS = 2000;
const CHANNEL = 'SIMULATOR';

// El chat que se mira: se identifica por su teléfono; sin chat guardado todavía es un chat nuevo (sin id).
interface Selection {
  phone: string;
  name: string | null;
}

const draftChat = ({ phone, name }: Selection): Chat => ({
  id: '',
  channel: CHANNEL,
  contactPhone: phone,
  contactName: name,
  state: 'AGENT',
  handoffReason: null,
  stateSince: '',
  lastInboundAt: null,
});

function useChats() {
  const [chats, setChats] = useState<Chat[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const first = useRef(true);
  // Un fallo al refrescar no cambia la pantalla: solo el de la primera carga se muestra.
  const load = useCallback(async () => {
    try {
      const data = await api<ChatList>('GET', 'conversations?page=1');
      setChats(data.items.filter((chat) => chat.channel === CHANNEL));
      setError(null);
      first.current = false;
    } catch (failure) {
      if (first.current) setError(errorMessage(failure));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  usePolling(() => void load(), POLL_MS);
  const patch = (chat: Chat) => setChats((list) => list && list.map((c) => (c.id === chat.id ? chat : c)));
  return { chats, error, load, patch };
}

function useNewChat(onOpen: (selection: Selection) => void) {
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const e164 = chatPhone(phone);
    setError(e164 ? null : PHONE_ERROR);
    if (e164) onOpen({ phone: e164, name: name.trim() || null });
  };
  return { phone, setPhone, name, setName, error, submit };
}

function NewChatFields({ form }: { form: ReturnType<typeof useNewChat> }) {
  return (
    <>
      <Field
        label="WhatsApp de la clienta"
        type="tel"
        inputMode="tel"
        autoComplete="off"
        value={form.phone}
        error={form.error}
        onChange={(e) => form.setPhone(e.target.value)}
      />
      <Field
        label="Nombre (opcional)"
        maxLength={80}
        autoComplete="off"
        value={form.name}
        onChange={(e) => form.setName(e.target.value)}
      />
    </>
  );
}

function NewChatForm({ onOpen }: { onOpen: (selection: Selection) => void }) {
  const form = useNewChat(onOpen);
  return (
    <form onSubmit={form.submit} noValidate aria-labelledby="nuevo-chat" className="flex flex-col gap-3">
      <h2 id="nuevo-chat" className="text-lg font-bold">
        Nuevo chat
      </h2>
      <NewChatFields form={form} />
      <Button type="submit" variant="secondary" block>
        Crear chat
      </Button>
    </form>
  );
}

interface ListProps {
  chats: Chat[];
  current: string | null;
  onOpen: (selection: Selection) => void;
}

function ChatRows({ chats, current, onOpen }: ListProps) {
  const style =
    'border-line bg-surface shadow-card flex min-h-12 w-full flex-col gap-1 rounded-2xl border p-3 text-left';
  return (
    <ul className="flex flex-col gap-2">
      {chats.map((chat) => (
        <li key={chat.id}>
          <button
            type="button"
            aria-current={chat.contactPhone === current ? 'true' : undefined}
            className={`${style} aria-[current=true]:border-action`}
            onClick={() => onOpen({ phone: chat.contactPhone, name: chat.contactName })}
          >
            <span className="font-bold break-words">{chat.contactName ?? formatPhone(chat.contactPhone)}</span>
            <span className="text-muted text-sm">{`${formatPhone(chat.contactPhone)} · ${stateText(chat)}`}</span>
            <span className="text-sm break-words">{lastMessageText(chat)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

interface BlockProps extends Omit<ListProps, 'chats'> {
  chats: Chat[] | null;
  error: string | null;
  onRetry: () => void;
}

function ListStatus({ error, onRetry }: Pick<BlockProps, 'error' | 'onRetry'>) {
  if (!error) return <p className="text-muted">Cargando…</p>;
  return (
    <>
      <ErrorBanner>{error}</ErrorBanner>
      <Button variant="secondary" onClick={onRetry}>
        Reintentar
      </Button>
    </>
  );
}

function ChatListBlock({ chats, error, current, onOpen, onRetry }: BlockProps) {
  if (chats === null) return <ListStatus error={error} onRetry={onRetry} />;
  if (chats.length === 0) return <EmptyState title={NO_CHATS} icon="chat" />;
  return <ChatRows chats={chats} current={current} onOpen={onOpen} />;
}

// El chat que se mira y el desplazamiento hasta él al abrirlo.
function useSelection(chats: Chat[] | null) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const view = useRef<HTMLDivElement>(null);
  const chat = selection && (chats?.find((c) => c.contactPhone === selection.phone) ?? draftChat(selection));
  const open = (next: Selection) => {
    setSelection(next);
    requestAnimationFrame(() => view.current?.scrollIntoView({ block: 'start' }));
  };
  return { chat, open, view, current: selection?.phone ?? null };
}

function Simulator() {
  const { chats, error, load, patch } = useChats();
  const { chat, open, view, current } = useSelection(chats);
  const reload = () => void load();
  return (
    <div className="flex flex-col gap-5">
      <AgentSwitch onChanged={reload} />
      <AgentStatus />
      <Card className="p-4">
        <NewChatForm onOpen={open} />
      </Card>
      <ChatListBlock chats={chats} error={error} current={current} onOpen={open} onRetry={reload} />
      <div ref={view} className="scroll-mt-4">
        {chat && <ChatView key={chat.contactPhone} chat={chat} onChat={patch} onActivity={reload} />}
      </div>
    </div>
  );
}

function useAdapter() {
  const [adapter, setAdapter] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      setAdapter((await api<{ adapter: string }>('GET', 'channel/info')).adapter);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return { adapter, error, load };
}

// Pantalla «Simulador»: si la API no usa el simulador, solo lo dice y no muestra formularios.
export default function ChatSimulator() {
  const { adapter, error, load } = useAdapter();
  if (error) return <ListStatus error={error} onRetry={() => void load()} />;
  if (adapter === null) return <ListStatus error={null} onRetry={() => void load()} />;
  return adapter === 'simulator' ? <Simulator /> : <EmptyState title={SIMULATOR_OFF} icon="chat" />;
}
