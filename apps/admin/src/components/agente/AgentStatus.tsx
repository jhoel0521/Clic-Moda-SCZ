import { useCallback, useEffect, useState } from 'react';
import { budgetNotice, modeText, modelText, spendText, STATUS_ERROR, type AgentStatusData } from '../../lib/agent';
import { api } from '../../lib/client-api';
import { usePolling } from '../../lib/polling';
import Icon from '../comunes/Icon';
import { Button } from '../ui/button';
import { Card } from '../ui/card';

const REFRESH_MS = 30_000;

// Lee el estado al montar y cada 30 s; un fallo al refrescar deja lo último y solo el de la primera lectura se muestra.
function useAgentStatus() {
  const [status, setStatus] = useState<AgentStatusData | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      setStatus(await api<AgentStatusData>('GET', 'agent/status'));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  usePolling(() => void load(), REFRESH_MS);
  return { status, failed, load };
}

function Notice({ text }: { text: string }) {
  return (
    <p role="status" className="text-warning flex items-start gap-2 font-semibold">
      <Icon name="alert" className="mt-0.5 size-5 shrink-0" />
      {text}
    </p>
  );
}

function Lines({ status }: { status: AgentStatusData }) {
  const notice = budgetNotice(status);
  return (
    <>
      <ul className="flex flex-col gap-1">
        <li>{modelText(status)}</li>
        <li>{modeText(status)}</li>
        <li>{spendText(status)}</li>
      </ul>
      {notice && <Notice text={notice} />}
    </>
  );
}

// Estado del agente: modelo, modo y gasto del mes, con avisos de texto e icono al pasar el 80 % y al llegar al tope.
export default function AgentStatus() {
  const { status, failed, load } = useAgentStatus();
  return (
    <Card className="flex flex-col gap-3 p-4">
      <h2 className="text-lg font-bold">Estado del agente</h2>
      {status && <Lines status={status} />}
      {!status && !failed && <p className="text-muted">Cargando…</p>}
      {!status && failed && (
        <>
          <p role="alert" className="text-danger flex items-start gap-2 font-medium">
            <Icon name="alert" className="mt-0.5 size-5 shrink-0" />
            {STATUS_ERROR}
          </p>
          <Button variant="secondary" onClick={() => void load()}>
            Reintentar
          </Button>
        </>
      )}
    </Card>
  );
}
