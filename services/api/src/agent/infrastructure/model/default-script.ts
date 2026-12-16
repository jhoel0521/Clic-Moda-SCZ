import type { ScriptInput, ScriptResponse, ScriptStep } from './scripted-language-model.js';

// El guion por defecto del modelo `scripted` (D2): saludo, «pedido A-…» busca el pedido, «carrito …» lee el
// carrito y el resto pasa a una persona. Sin red y sin costo: sirve para ver el flujo en el simulador.

const STATUS_TEXT: Readonly<Record<string, string>> = {
  RESERVING: 'apartándose',
  RESERVED: 'apartado',
  CONFIRMING: 'en revisión',
  PAID: 'pagado',
  CANCELLED: 'cancelado',
  EXPIRED: 'vencido',
};

const GREETING = /^\s*(hola|buenas|buen d[ií]a|buenos d[ií]as|buenas tardes|buenas noches)\b/i;
const ORDER = /\bpedido\s+([a-z]-?\d{1,6})\b/i;
const CART = /\bcarrito\s+([a-z0-9]{8})\b/i;

const call = (name: string, args: Record<string, string>): ScriptResponse => ({
  toolCalls: [{ name, arguments: JSON.stringify(args) }],
});

function orderAnswer(input: ScriptInput): ScriptResponse {
  try {
    const result = JSON.parse(input.text) as { found?: boolean; code?: string; status?: string };
    if (result.found !== false && result.code && result.status) {
      const status = STATUS_TEXT[result.status] ?? 'en proceso';
      return { text: `Tu pedido ${result.code} está ${status}.` };
    }
  } catch {
    // el resultado no es JSON: se deriva como cualquier otro caso
  }
  return call('handoff', { reason: 'OUT_OF_RULES' });
}

export const DEFAULT_SCRIPT: readonly ScriptStep[] = [
  { when: GREETING, response: { text: 'Hola, ¿en qué te puedo ayudar?' } },
  { when: ORDER, response: ({ match }) => call('find_order', { code: match?.[1] ?? '' }) },
  { when: CART, response: ({ match }) => call('read_cart', { code: match?.[1] ?? '' }) },
  { on: 'tool', when: /"status"/, response: orderAnswer },
  {
    on: 'tool',
    when: /"lines"/,
    response: { text: 'Revisé tu carrito. Una persona del equipo te ayuda a confirmarlo.' },
  },
  { on: 'tool', response: call('handoff', { reason: 'OUT_OF_RULES' }), times: Infinity },
  { response: call('handoff', { reason: 'OUT_OF_RULES' }), times: Infinity },
];
