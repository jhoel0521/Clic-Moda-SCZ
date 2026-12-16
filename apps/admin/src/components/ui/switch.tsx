interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string; // nombre accesible, p. ej. "Producto activo"
  disabled?: boolean;
}

// Interruptor de encendido/apagado: el cambio se aplica al tocarlo. El área táctil es de 48×64 px.
export function Switch({ checked, onChange, label, disabled }: SwitchProps) {
  const track = checked ? 'bg-success' : 'bg-border';
  const knob = checked ? 'translate-x-7' : 'translate-x-1';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex h-12 w-16 shrink-0 items-center justify-center disabled:opacity-50"
    >
      <span className={`relative inline-flex h-8 w-14 items-center rounded-full transition-colors ${track}`}>
        <span className={`inline-block size-6 rounded-full bg-white shadow transition-transform ${knob}`} />
      </span>
    </button>
  );
}
