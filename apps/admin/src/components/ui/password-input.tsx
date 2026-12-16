import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import Icon from '../comunes/Icon';
import { CONTROL, FieldFrame, useFieldIds } from './field';

interface PasswordInputProps extends Omit<ComponentProps<'input'>, 'type'> {
  label: string;
  error?: string | null;
  hint?: string;
}

// Vuelve a ocultar la contraseña cuando el formulario se envía.
function useHideOnSubmit(input: React.RefObject<HTMLInputElement | null>, hide: () => void) {
  useEffect(() => {
    const form = input.current?.form;
    form?.addEventListener('submit', hide);
    return () => form?.removeEventListener('submit', hide);
  }, [input, hide]);
}

function usePasswordToggle() {
  const input = useRef<HTMLInputElement>(null);
  const [visible, setVisible] = useState(false);
  useHideOnSubmit(input, () => setVisible(false));
  const toggle = () => {
    const el = input.current;
    const range = el && document.activeElement === el ? [el.selectionStart, el.selectionEnd] : null;
    setVisible((current) => !current);
    // El tipo cambia en el mismo elemento (no se recrea): solo se devuelve la selección si el campo la tenía.
    if (el && range) requestAnimationFrame(() => el.setSelectionRange(range[0], range[1]));
  };
  return { input, visible, toggle };
}

const EYE =
  'text-muted hover:text-text absolute top-0 right-0 inline-flex size-12 items-center justify-center rounded-xl';

interface EyeProps {
  id: string;
  visible: boolean;
  onToggle: () => void;
}

function EyeButton({ id, visible, onToggle }: EyeProps) {
  return (
    <button
      type="button"
      aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
      aria-controls={id}
      // Con el ratón o el dedo, el foco se queda en el campo (el botón no lo roba).
      onMouseDown={(event) => event.preventDefault()}
      onClick={onToggle}
      className={EYE}
    >
      <Icon name={visible ? 'eye-off' : 'eye'} />
    </button>
  );
}

// Campo de contraseña con botón de ojo. Empieza oculta; al pulsar el ojo no se pierde lo escrito, el foco ni la
// posición del cursor, y no se envía el formulario. Toda contraseña del panel lleva este botón.
export function PasswordInput({ label, error, hint, className, ...props }: PasswordInputProps) {
  const ids = useFieldIds(hint, error);
  const { input, visible, toggle } = usePasswordToggle();
  return (
    <FieldFrame ids={ids} label={label} hint={hint} error={error}>
      <div className="relative">
        <input
          ref={input}
          id={ids.id}
          type={visible ? 'text' : 'password'}
          aria-invalid={error ? true : undefined}
          aria-describedby={ids.describedBy}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          {...props}
          className={cn(CONTROL, 'pr-14', className)}
        />
        <EyeButton id={ids.id} visible={visible} onToggle={toggle} />
      </div>
    </FieldFrame>
  );
}
