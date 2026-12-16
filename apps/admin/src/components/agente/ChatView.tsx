import { useState } from 'react';
import { CLOSE_QUESTION, SIMULATOR_NOTE, stateText, type Chat, type ChatMessage } from '../../lib/chats';
import { api } from '../../lib/client-api';
import { formatPhone } from '../../lib/phone';
import { errorMessage } from '../../lib/types';
import { CustomerForm, StaffForm } from './ChatForms';
import ChatMessages from '../casos/ChatMessages';
import ConfirmPrompt from '../comunes/ConfirmPrompt';
import { useChatFeed } from '../casos/useChatFeed';
import { Button } from '../ui/button';
import { ErrorBanner } from '../ui/alert';

interface ActionsProps {
  chat: Chat;
  onChat: (chat: Chat) => void;
}

function useChatActions({ chat, onChat }: ActionsProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: 'return' | 'close'): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      onChat({ ...chat, ...(await api<Chat>('POST', `conversations/${chat.id}/${action}`)) });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

interface StateActionsProps {
  chat: Chat;
  busy: boolean;
  onReturn: () => void;
  onClose: () => void;
}

function StateActions({ chat, busy, onReturn, onClose }: StateActionsProps) {
  const canReturn = chat.state === 'WAITING_PERSON' || chat.state === 'PERSON';
  return (
    <div className="flex flex-wrap gap-4">
      {canReturn && (
        <Button variant="secondary" disabled={busy} onClick={onReturn}>
          Devolver al agente
        </Button>
      )}
      {chat.state !== 'CLOSED' && (
        <Button variant="secondary" disabled={busy} onClick={onClose}>
          Cerrar chat
        </Button>
      )}
    </div>
  );
}

function StateBar({ chat, onChat }: ActionsProps) {
  const { busy, error, run } = useChatActions({ chat, onChat });
  const [closing, setClosing] = useState(false);
  const confirmClose = async () => {
    await run('close');
    setClosing(false);
  };
  return (
    <div className="flex flex-col gap-3">
      <p className="text-lg font-semibold">{stateText(chat)}</p>
      <StateActions chat={chat} busy={busy} onReturn={() => void run('return')} onClose={() => setClosing(true)} />
      {error && <ErrorBanner>{error}</ErrorBanner>}
      {closing && (
        <ConfirmPrompt
          question={CLOSE_QUESTION}
          confirmLabel="Cerrar chat"
          busy={busy}
          onConfirm={() => void confirmClose()}
          onClose={() => setClosing(false)}
        />
      )}
    </div>
  );
}

interface Props extends ActionsProps {
  onActivity: () => void;
}

function Conversation({ chat, messages }: { chat: Chat; messages: ReturnType<typeof useChatFeed> }) {
  if (messages.error) {
    return (
      <>
        <ErrorBanner>{messages.error}</ErrorBanner>
        <Button variant="secondary" onClick={() => void messages.load()}>
          Reintentar
        </Button>
      </>
    );
  }
  if (chat.id && !messages.loaded) return <p className="text-muted">Cargando…</p>;
  return <ChatMessages chatId={chat.id} messages={messages.messages} />;
}

const chatTitle = (chat: Chat): string => {
  const phone = formatPhone(chat.contactPhone);
  return chat.contactName ? `${chat.contactName} · ${phone}` : phone;
};

// Un chat: aviso fijo, estado con sus acciones, mensajes y, al final, los formularios.
export default function ChatView({ chat, onChat, onActivity }: Props) {
  const messages = useChatFeed(chat.id);
  const sent = () => {
    void messages.load();
    onActivity();
  };
  const staffSent = (message: ChatMessage) => {
    messages.add(message);
    onActivity();
  };
  const title = chatTitle(chat);
  return (
    <section aria-label={`Chat con ${title}`} className="flex flex-col gap-4">
      <p className="bg-tint rounded-xl p-3 font-semibold">{SIMULATOR_NOTE}</p>
      <h2 className="text-xl font-bold break-words">{title}</h2>
      {chat.id && <StateBar chat={chat} onChat={onChat} />}
      <p role="status" aria-live="polite" className="sr-only">
        {messages.announce}
      </p>
      <Conversation chat={chat} messages={messages} />
      <CustomerForm chat={chat} onSent={sent} />
      {chat.id && <StaffForm chatId={chat.id} onSent={staffSent} />}
    </section>
  );
}
