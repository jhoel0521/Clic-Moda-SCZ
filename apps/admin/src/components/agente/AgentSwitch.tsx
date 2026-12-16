import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/client-api';
import { SWITCH_OFF_QUESTION } from '../../lib/chats';
import { errorMessage } from '../../lib/types';
import ConfirmPrompt from '../comunes/ConfirmPrompt';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { ErrorBanner } from '../ui/alert';
import { Switch } from '../ui/switch';

interface SwitchState {
  enabled: boolean;
}

interface Props {
  // Avisa que el interruptor cambió (al apagar, los chats que esperaban pasan a personas).
  onChanged?: () => void;
}

const stateLabel = (enabled: boolean | null): string => {
  if (enabled === null) return 'Cargando…';
  return enabled ? 'Encendido' : 'Apagado';
};

const readSwitch = async (): Promise<boolean> => (await api<SwitchState>('GET', 'channel/agent-switch')).enabled;
const writeSwitch = async (enabled: boolean): Promise<boolean> =>
  (await api<SwitchState>('PUT', 'channel/agent-switch', { enabled })).enabled;

function useAgentSwitch(onChanged?: () => void) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Lee o guarda; un fallo queda en pantalla y el interruptor conserva su valor.
  const run = useCallback(async (action: () => Promise<boolean>): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      setEnabled(await action());
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }, []);
  const load = useCallback(() => run(readSwitch), [run]);
  useEffect(() => {
    void load();
  }, [load]);
  const save = async (next: boolean) => {
    await run(() => writeSwitch(next));
    onChanged?.();
  };
  return { enabled, error, busy, load, save };
}

function SwitchRow({
  enabled,
  busy,
  onToggle,
}: {
  enabled: boolean | null;
  busy: boolean;
  onToggle: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="font-semibold">Agente automático</p>
        <p className="text-muted text-sm">{stateLabel(enabled)}</p>
      </div>
      <Switch
        label="Agente automático"
        checked={enabled ?? false}
        disabled={enabled === null || busy}
        onChange={onToggle}
      />
    </div>
  );
}

function SwitchProblem({ error, retry }: { error: string | null; retry: (() => void) | null }) {
  if (!error) return null;
  return (
    <>
      <ErrorBanner>{error}</ErrorBanner>
      {retry && (
        <Button variant="secondary" onClick={retry}>
          Reintentar
        </Button>
      )}
    </>
  );
}

// Interruptor «Agente automático»: apagar pide confirmación; encender no.
export default function AgentSwitch({ onChanged }: Props) {
  const { enabled, error, busy, load, save } = useAgentSwitch(onChanged);
  const [asking, setAsking] = useState(false);
  const confirmOff = async () => {
    await save(false);
    setAsking(false); // un fallo se ve en la pantalla, no detrás del diálogo
  };
  return (
    <Card className="flex flex-col gap-3 p-4">
      <SwitchRow enabled={enabled} busy={busy} onToggle={(next) => (next ? void save(true) : setAsking(true))} />
      <SwitchProblem error={error} retry={enabled === null ? () => void load() : null} />
      {asking && (
        <ConfirmPrompt
          question={SWITCH_OFF_QUESTION}
          confirmLabel="Apagar el agente"
          tone="danger"
          busy={busy}
          onConfirm={() => void confirmOff()}
          onClose={() => setAsking(false)}
        />
      )}
    </Card>
  );
}
