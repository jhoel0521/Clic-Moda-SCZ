import { redactContact } from '../../domain/redact-contact.js';
import type { ConversationHistory, HistoryMessage } from '../ports/conversation-history.port.js';
import type { ModelMessage } from '../ports/language-model.port.js';

const STAFF_PREFIX = '(Persona del equipo) ';
const ATTACHMENT_MARK = '[adjunto]';

function plainText(message: HistoryMessage): string {
  const text = message.text ?? '';
  if (!message.hasAttachment) return text;
  return text === '' ? ATTACHMENT_MARK : `${text} ${ATTACHMENT_MARK}`;
}

// Los mensajes de la historia como los ve el modelo (D4): la clienta es `user`; el agente y las personas, `assistant`
// (las personas con su prefijo). Antes de salir, el teléfono y el nombre del contacto se reemplazan por una máscara.
export function toModelMessages(history: ConversationHistory): ModelMessage[] {
  return history.messages.map((message) => {
    const text = redactContact(plainText(message), history.contact);
    if (message.author === 'CUSTOMER') return { role: 'user', content: text };
    const content = message.author === 'STAFF' ? `${STAFF_PREFIX}${text}` : text;
    return { role: 'assistant', content };
  });
}

// El último mensaje de la clienta, sin redactar: sirve para saber si pide una persona.
export function lastCustomerText(history: ConversationHistory): string {
  const last = [...history.messages].reverse().find((message) => message.author === 'CUSTOMER');
  return last?.text ?? '';
}
