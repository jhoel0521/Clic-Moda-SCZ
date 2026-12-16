import { attachmentUrl, AUTHOR_TEXT, outboundHintText, outboundStatusText, type ChatMessage } from '../../lib/chats';
import { laPazTime } from '../../lib/customer-accounts';

// El texto de un mensaje se pinta siempre como texto (React lo escapa); nunca como HTML.
function Attachment({ chatId, message }: { chatId: string; message: ChatMessage }) {
  if (!message.attachment) return null;
  return (
    <a
      href={attachmentUrl(chatId, message.attachment)}
      target="_blank"
      rel="noopener noreferrer"
      className="text-link inline-flex min-h-11 items-center font-semibold underline"
    >
      Ver adjunto
    </a>
  );
}

function Delivery({ message }: { message: ChatMessage }) {
  const status = outboundStatusText(message);
  if (!status) return null;
  const hint = outboundHintText(message);
  return (
    <p className="text-warning text-sm font-semibold">
      {status}
      {hint && <span className="block font-normal">{hint}</span>}
    </p>
  );
}

function Bubble({ chatId, message }: { chatId: string; message: ChatMessage }) {
  const mine = message.author === 'CUSTOMER';
  const tone = mine ? 'bg-surface border-line' : 'bg-tint border-transparent';
  return (
    <li className={`flex flex-col gap-1 rounded-2xl border p-3 ${tone} ${mine ? 'mr-6' : 'ml-6'}`}>
      <p className="text-muted text-sm">
        <strong className="text-text">{AUTHOR_TEXT[message.author]}</strong>
        {` · ${laPazTime(message.createdAt)}`}
      </p>
      {message.body && <p className="break-words whitespace-pre-wrap">{message.body}</p>}
      <Attachment chatId={chatId} message={message} />
      <Delivery message={message} />
    </li>
  );
}

export default function ChatMessages({ chatId, messages }: { chatId: string; messages: ChatMessage[] }) {
  if (messages.length === 0) return <p className="text-muted">Este chat todavía no tiene mensajes</p>;
  return (
    <ol aria-label="Mensajes del chat" className="flex flex-col gap-2">
      {messages.map((message) => (
        <Bubble key={message.id} chatId={chatId} message={message} />
      ))}
    </ol>
  );
}
