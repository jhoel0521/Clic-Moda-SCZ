// Lo que el panel lee del agente de ventas: su estado (`GET agent/status`) y sus textos (`GET agent/texts`).
export interface AgentStatusData {
  model: string;
  mode: string;
  monthSpentUsd: number;
  monthBudgetUsd: number;
  alert: boolean;
  cut: boolean;
}

export const MODEL_TEXT: Record<string, string> = {
  deepseek: 'DeepSeek Flash',
  scripted: 'Guionado',
  off: 'Apagado',
};

export const MODE_TEXT: Record<string, string> = {
  autonomous: 'Autónomo',
  copilot: 'Copiloto',
};

export const STATUS_ERROR = 'No se pudo leer el estado del agente';
export const ALERT_TEXT = 'El gasto del mes pasó el 80 % del tope';
export const CUT_TEXT = 'Se llegó al tope de gasto: todos los chats pasan a personas';

const comma = (amount: number, decimals: number): string => amount.toFixed(decimals).replace('.', ',');

// El gasto siempre con centavos y el tope sin ellos cuando es redondo: «US$ 3,20 de 10».
export function spendText(status: Pick<AgentStatusData, 'monthSpentUsd' | 'monthBudgetUsd'>): string {
  const budget = status.monthBudgetUsd;
  const limit = comma(budget, Number.isInteger(budget) ? 0 : 2);
  return `Gasto del mes: US$ ${comma(status.monthSpentUsd, 2)} de ${limit}`;
}

export const modelText = (status: Pick<AgentStatusData, 'model'>): string =>
  `Modelo: ${MODEL_TEXT[status.model] ?? status.model}`;

export const modeText = (status: Pick<AgentStatusData, 'mode'>): string =>
  `Modo: ${MODE_TEXT[status.mode] ?? status.mode}`;

// El aviso que corresponde: al llegar al tope solo el del tope; antes, el del 80 %.
export function budgetNotice(status: Pick<AgentStatusData, 'alert' | 'cut'>): string | null {
  if (status.cut) return CUT_TEXT;
  return status.alert ? ALERT_TEXT : null;
}

// Los seis textos del negocio que el agente lleva en sus instrucciones (`GET agent/texts`).
export type AgentTextKey = 'ENVIOS' | 'PAGOS' | 'CAMBIOS' | 'TALLAS' | 'HORARIOS' | 'DIRECCION';

export interface AgentText {
  key: AgentTextKey;
  body: string;
  isDefault: boolean;
  updatedAt: string | null;
}

export const TEXT_LABEL: Record<AgentTextKey, string> = {
  ENVIOS: 'Envíos',
  PAGOS: 'Pagos',
  CAMBIOS: 'Cambios',
  TALLAS: 'Guía de tallas',
  HORARIOS: 'Horarios',
  DIRECCION: 'Dirección',
};

export const TEXT_MAX = 4000;
export const RESET_QUESTION = '¿Volver al texto genérico? Se borra el texto del negocio y el agente usa el genérico';
export const SAVED_TEXT = 'Guardado';
export const RESET_DONE = 'Vuelto al texto genérico';
export const TEXTS_ERROR = 'No se pudieron leer los textos del agente';

export const kindText = (text: Pick<AgentText, 'isDefault'>): string =>
  text.isDefault ? 'Texto genérico' : 'Texto del negocio';

export const counterText = (length: number): string => `${length} de ${TEXT_MAX} caracteres`;
