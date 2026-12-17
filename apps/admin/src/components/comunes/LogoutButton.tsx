import { useState } from 'react';
import { Button } from '../ui/button';
import { IconButton } from '../ui/icon-button';
import SignOutDialog from './SignOutDialog';

// `compact`: solo el ícono (barra superior del móvil); si no, botón completo (barra lateral).
// «Salir» abre el diálogo; el diálogo solo existe mientras está abierto, así los dos botones del diseño no repiten ids.
export default function LogoutButton({ compact }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const show = () => setOpen(true);
  return (
    <>
      {compact ? (
        <IconButton icon="logout" label="Salir" aria-haspopup="dialog" onClick={show} />
      ) : (
        <Button variant="secondary" icon="logout" block aria-haspopup="dialog" onClick={show}>
          Salir
        </Button>
      )}
      {open && <SignOutDialog onClose={() => setOpen(false)} />}
    </>
  );
}
