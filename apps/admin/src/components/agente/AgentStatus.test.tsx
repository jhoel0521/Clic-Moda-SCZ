import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { fakeApi } from '../../test/fake-api';
import { advance } from '../../test/clock';
import AgentStatus from './AgentStatus';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const status = (over: Record<string, unknown> = {}) => ({
  model: 'deepseek',
  mode: 'autonomous',
  monthSpentUsd: 3.2,
  monthBudgetUsd: 10,
  alert: false,
  cut: false,
  ...over,
});

it('SA Status in the simulator — modelo, modo y gasto en texto', async () => {
  fakeApi({ 'GET agent/status': status() });
  render(<AgentStatus />);

  expect(await screen.findByText('Modelo: DeepSeek Flash')).toBeInTheDocument();
  expect(screen.getByText('Modo: Autónomo')).toBeInTheDocument();
  expect(screen.getByText('Gasto del mes: US$ 3,20 de 10')).toBeInTheDocument();
  expect(screen.queryByText(/pasó el 80/)).not.toBeInTheDocument();
});

it('SA Status in the simulator — con el 80 % pasado dice «El gasto del mes pasó el 80 % del tope»', async () => {
  fakeApi({ 'GET agent/status': status({ monthSpentUsd: 8.5, alert: true, mode: 'copilot', model: 'scripted' }) });
  render(<AgentStatus />);

  expect(await screen.findByText('Gasto del mes: US$ 8,50 de 10')).toBeInTheDocument();
  expect(screen.getByText('El gasto del mes pasó el 80 % del tope')).toBeInTheDocument();
  expect(screen.getByText('Modo: Copiloto')).toBeInTheDocument();
  expect(screen.getByText('Modelo: Guionado')).toBeInTheDocument();
});

it('SA Spend cap — con `cut` dice que todos los chats pasan a personas', async () => {
  fakeApi({ 'GET agent/status': status({ monthSpentUsd: 10, alert: true, cut: true }) });
  render(<AgentStatus />);

  expect(await screen.findByText('Se llegó al tope de gasto: todos los chats pasan a personas')).toBeInTheDocument();
});

it('sin respuesta de la API — «No se pudo leer el estado del agente» y «Reintentar» vuelve a pedirlo', async () => {
  let failing = true;
  const calls = fakeApi({
    'GET agent/status': () => (failing ? { status: 500, body: { message: 'Error interno' } } : status()),
  });
  render(<AgentStatus />);
  expect(await screen.findByText('No se pudo leer el estado del agente')).toBeInTheDocument();

  failing = false;
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

  expect(await screen.findByText('Modelo: DeepSeek Flash')).toBeInTheDocument();
  expect(calls).toHaveLength(2);
});

it('un fallo al refrescar deja el último estado a la vista', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  let failing = false;
  fakeApi({ 'GET agent/status': () => (failing ? { status: 500, body: {} } : status()) });
  render(<AgentStatus />);
  await screen.findByText('Modelo: DeepSeek Flash');

  failing = true;
  await advance(30_000);

  expect(screen.getByText('Modelo: DeepSeek Flash')).toBeInTheDocument();
});
