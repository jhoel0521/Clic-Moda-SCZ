import { useState } from 'react';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Group, Section } from './Section';

function Confirm({ onClose }: { onClose: () => void }) {
  return (
    <Dialog label="Confirmar pago" onClose={onClose}>
      <div className="flex flex-col gap-4 p-5">
        <h1 className="text-xl font-bold">¿Confirmar el pago?</h1>
        <p>
          Pedido <strong>VS-1042</strong>
        </p>
        <p>
          Total <strong>Bs 580</strong>
        </p>
        <Button block onClick={onClose}>
          Confirmar pago
        </Button>
        <Button variant="secondary" block data-safe onClick={onClose}>
          Volver
        </Button>
      </div>
    </Dialog>
  );
}

export default function ConfirmSection() {
  const [open, setOpen] = useState(false);
  return (
    <Section
      id="dialogos"
      title="Diálogo"
      description="El elemento <dialog> nativo: foco contenido, Escape, y el foco vuelve al botón. En una pregunta que cambia algo, el foco empieza en «Volver»."
    >
      <Group title="Confirmación">
        <div>
          <Button variant="secondary" onClick={() => setOpen(true)}>
            Abrir confirmación
          </Button>
        </div>
        {open && <Confirm onClose={() => setOpen(false)} />}
      </Group>
    </Section>
  );
}
