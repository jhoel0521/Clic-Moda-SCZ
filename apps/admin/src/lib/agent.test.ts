import { expect, it } from 'vitest';
import {
  ALERT_TEXT,
  budgetNotice,
  counterText,
  CUT_TEXT,
  kindText,
  modeText,
  modelText,
  spendText,
  TEXT_LABEL,
} from './agent';

it('SA Status in the simulator — el gasto con centavos y el tope redondo sin ellos', () => {
  expect(spendText({ monthSpentUsd: 3.2, monthBudgetUsd: 10 })).toBe('Gasto del mes: US$ 3,20 de 10');
  expect(spendText({ monthSpentUsd: 8.5, monthBudgetUsd: 10 })).toBe('Gasto del mes: US$ 8,50 de 10');
  expect(spendText({ monthSpentUsd: 0, monthBudgetUsd: 7.5 })).toBe('Gasto del mes: US$ 0,00 de 7,50');
});

it('SA Status in the simulator — modelo y modo en palabras; uno desconocido sale tal cual', () => {
  expect(modelText({ model: 'deepseek' })).toBe('Modelo: DeepSeek Flash');
  expect(modelText({ model: 'scripted' })).toBe('Modelo: Guionado');
  expect(modelText({ model: 'off' })).toBe('Modelo: Apagado');
  expect(modelText({ model: 'otro' })).toBe('Modelo: otro');
  expect(modeText({ mode: 'autonomous' })).toBe('Modo: Autónomo');
  expect(modeText({ mode: 'copilot' })).toBe('Modo: Copiloto');
});

it('SA Spend cap — el aviso del 80 %, el del tope y ninguno', () => {
  expect(budgetNotice({ alert: false, cut: false })).toBeNull();
  expect(budgetNotice({ alert: true, cut: false })).toBe(ALERT_TEXT);
  expect(budgetNotice({ alert: true, cut: true })).toBe(CUT_TEXT);
});

it('AT Edit from the screen — «Texto genérico» o «Texto del negocio», el contador y las seis etiquetas', () => {
  expect(kindText({ isDefault: true })).toBe('Texto genérico');
  expect(kindText({ isDefault: false })).toBe('Texto del negocio');
  expect(counterText(0)).toBe('0 de 4000 caracteres');
  expect(Object.values(TEXT_LABEL)).toEqual(['Envíos', 'Pagos', 'Cambios', 'Guía de tallas', 'Horarios', 'Dirección']);
});
