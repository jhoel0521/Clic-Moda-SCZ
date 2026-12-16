import { useCallback, useEffect, useRef, useState } from 'react';
import { EMPTY_FEED, mergeMessages, pullMessages, type ChatMessage, type Feed } from '../../lib/chats';
import { api } from '../../lib/client-api';
import { usePolling } from '../../lib/polling';
import { errorMessage } from '../../lib/types';

const POLL_MS = 2000;

interface MessagesState {
  messages: ChatMessage[];
  loaded: boolean;
  error: string | null;
  announce: string;
}

const FRESH: MessagesState = { messages: [], loaded: false, error: null, announce: '' };

// El chat al que pertenece lo que hay guardado: al cambiar de chat, lo anterior se descarta.
interface Held {
  chatId: string;
  feed: Feed;
  busy: boolean;
}

const page = (chatId: string) => (after: number) =>
  api<unknown>('GET', `conversations/${chatId}/messages?after=${after}`);

// Carga los mensajes del chat hasta el final y los refresca: suma por id, no vacía la lista, no repite una
// llamada que sigue en curso y no toca los formularios.
function useFeed(chatId: string) {
  const [state, setState] = useState<MessagesState>(FRESH);
  const held = useRef<Held>({ chatId, feed: EMPTY_FEED, busy: false });
  const load = useCallback(async () => {
    const mine = held.current;
    if (!chatId || mine.chatId !== chatId || mine.busy) return;
    mine.busy = true;
    try {
      const next = await pullMessages(mine.feed, page(chatId));
      if (held.current !== mine) return;
      mine.feed = next.feed;
      setState({ messages: next.feed.messages, loaded: true, error: null, announce: next.announce });
    } catch (failure) {
      if (held.current === mine && !mine.feed.loaded) setState((old) => ({ ...old, error: errorMessage(failure) }));
    } finally {
      mine.busy = false;
    }
  }, [chatId]);
  useEffect(() => {
    held.current = { chatId, feed: EMPTY_FEED, busy: false };
    setState(FRESH);
    void load();
  }, [chatId, load]);
  return { state, setState, held, load };
}

// Los mensajes de un chat. `add` suma uno que escribió quien mira, sin mover el cursor del sondeo.
export function useChatFeed(chatId: string) {
  const { state, setState, held, load } = useFeed(chatId);
  usePolling(() => void load(), POLL_MS);
  const add = (message: ChatMessage) => {
    const mine = held.current;
    mine.feed = { ...mine.feed, messages: mergeMessages(mine.feed.messages, [message]) };
    setState((old) => ({ ...old, messages: mine.feed.messages, announce: '' }));
  };
  return { ...state, load, add };
}
